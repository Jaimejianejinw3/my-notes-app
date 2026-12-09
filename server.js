'use strict';
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const express = require('express');
const { JSDOM } = require('jsdom');
const { WebSocket, WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PASSWORD = process.env.PROXY_PASSWORD || '';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const MAX_REWRITE = 10 * 1024 * 1024;

if (!PASSWORD && !['127.0.0.1', 'localhost', '::1'].includes(HOST)) {
  console.error('Refusing to run a public proxy without a password. Set PROXY_PASSWORD.');
  process.exit(1);
}

/* ---------- keep the proxy away from this machine and its network ---------- */
const blocked = new net.BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
 ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]
  .forEach(([a, p]) => blocked.addSubnet(a, p, 'ipv4'));
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
const globalV6 = new net.BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const tunnels = new net.BlockList();
tunnels.addSubnet('2001::', 32, 'ipv6');
tunnels.addSubnet('2002::', 16, 'ipv6');

function isPublic(ip) {
  if (net.isIPv4(ip)) return !blocked.check(ip, 'ipv4');
  // beyond ::1 and fc00::/7, only ordinary global addresses are allowed
  return !blocked.check(ip, 'ipv6') && globalV6.check(ip, 'ipv6') && !tunnels.check(ip, 'ipv6');
}
// Checked at connect time, so a DNS answer cannot change between check and use.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err);
    if (list.some(a => !isPublic(a.address))) return callback(new Error('That address is on a private network.'));
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}
function checkTarget(url, protocols) {
  if (!protocols.includes(url.protocol)) throw new Error('Unsupported protocol.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublic(host)) throw new Error('That address is on a private network.');
}

/* ---------- sessions and cookie jars ----------
   One jar per visitor, scoped by exact origin (scheme + host + port).
   A WebSocket uses the jar of the matching http(s) origin, as browsers do. */
const sessions = new Map();
const DAY = 24 * 60 * 60 * 1000;
setInterval(() => sessions.forEach((s, id) => { if (Date.now() - s.seen > DAY) sessions.delete(id); }), 60 * 60 * 1000).unref();

const readCookie = (req, name) => (req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(name + '='))?.slice(name.length + 1);
function getSession(req) {
  const s = sessions.get(readCookie(req, '__proxy_sid'));
  if (s) s.seen = Date.now();
  return s;
}
const digest = s => crypto.createHash('sha256').update(s).digest();
function passwordOk(req) {
  const [type, value] = (req.headers.authorization || '').split(' ');
  if (type !== 'Basic' || !value) return false;
  const text = Buffer.from(value, 'base64').toString();
  return crypto.timingSafeEqual(digest(text.slice(text.indexOf(':') + 1)), digest(PASSWORD));
}

function storeCookies(session, url, headers) {
  const jar = session.jar.get(url.origin) || new Map();
  session.jar.set(url.origin, jar);
  for (const line of headers['set-cookie'] || []) {
    const [pair, ...attrs] = line.split(';');
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    const cookie = { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim(), path: '/', expires: Infinity, secure: false };
    let maxAge;
    for (const attr of attrs) {
      const [k, ...rest] = attr.split('=');
      const key = k.trim().toLowerCase(), v = rest.join('=').trim();
      if (key === 'path' && v.startsWith('/')) cookie.path = v;
      if (key === 'secure') cookie.secure = true;
      if (key === 'expires' && !Number.isNaN(Date.parse(v))) cookie.expires = Date.parse(v);
      if (key === 'max-age' && /^-?\d+$/.test(v)) maxAge = Number(v);
    }
    if (maxAge !== undefined) cookie.expires = Date.now() + maxAge * 1000;
    const id = cookie.name + ';' + cookie.path;
    if (cookie.expires <= Date.now()) jar.delete(id); else jar.set(id, cookie);
  }
}
function cookieHeader(session, url) {
  const origin = url.origin.replace(/^ws/, 'http');
  return [...(session.jar.get(origin)?.values() || [])]
    .filter(c => c.expires > Date.now() && (!c.secure || origin.startsWith('https')) &&
      (url.pathname === c.path || url.pathname.startsWith(c.path.endsWith('/') ? c.path : c.path + '/')))
    .map(c => c.name + '=' + c.value).join('; ');
}

/* ---------- URL rewriting ---------- */
const SKIP = /^\s*(javascript:|data:|blob:|about:|mailto:|tel:|#)/i;
function proxify(value, base) {
  if (!value || SKIP.test(value)) return value;
  try {
    const url = new URL(value.trim(), base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return value;
    const hash = url.hash;
    url.hash = '';
    return '/~/' + encodeURIComponent(url.href) + hash;
  } catch { return value; }
}
function rewriteCss(css, base) {
  return css
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*?))\s*\)/gi, (m, a, b, c) => {
      const value = a ?? b ?? c;
      return value && !SKIP.test(value) ? `url("${proxify(value, base)}")` : m;
    })
    .replace(/@import\s+(["'])([^"']+)\1/gi, (m, q, value) => `@import ${q}${proxify(value, base)}${q}`);
}

/* Runs inside every proxied page, before the page's own scripts. */
function shim(target) {
  window.__proxyTarget = target;
  const skip = /^\s*(javascript:|data:|blob:|about:|#)/i;
  const base = () => window.__proxyTarget;
  function real(value) {
    const url = new URL(value, base());
    // URLs that scripts built from location.host really mean the target site
    if (url.host === location.host) {
      if (url.pathname.startsWith('/~/') || url.pathname.startsWith('/ws/')) return null;
      const t = new URL(base());
      url.protocol = t.protocol; url.hostname = t.hostname; url.port = t.port;
    }
    return url;
  }
  function proxify(value) {
    const text = String(value);
    if (skip.test(text)) return value;
    try {
      const url = real(text);
      return url && /^https?:$/.test(url.protocol) ? '/~/' + encodeURIComponent(url.href) : value;
    } catch { return value; }
  }

  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    if (input instanceof Request) {
      const next = proxify(input.url);
      if (next !== input.url) input = new Request(next, input);
    } else input = proxify(input);
    return nativeFetch.call(this, input, init);
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    return open.call(this, method, proxify(url), ...rest);
  };

  const NativeWS = window.WebSocket;
  window.WebSocket = class extends NativeWS {
    constructor(address, protocols) {
      let next = address;
      const url = real(String(address).replace(/^ws/i, 'http'));
      if (url) {
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        next = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/' + encodeURIComponent(url.href);
      }
      super(next, protocols);
    }
  };

  // A proxied site must not replace the proxy's own service worker, or open new tabs.
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('disabled by proxy'));
  window.open = url => { if (url) location.assign(proxify(url)); return null; };
}

function rewriteDocument(document, target) {
  const baseTag = document.querySelector('base[href]');
  let base = target;
  if (baseTag) { try { base = new URL(baseTag.getAttribute('href'), target).href; } catch {} }
  document.querySelectorAll('base, meta[http-equiv="content-security-policy" i], meta[charset], meta[http-equiv="content-type" i]').forEach(e => e.remove());

  const rules = { a: 'href', area: 'href', img: 'src', script: 'src', link: 'href', form: 'action', iframe: 'src', source: 'src', video: 'src', audio: 'src' };
  for (const [tag, attr] of Object.entries(rules)) {
    document.querySelectorAll(`${tag}[${attr}]`).forEach(e => e.setAttribute(attr, proxify(e.getAttribute(attr), base)));
  }
  document.querySelectorAll('[formaction]').forEach(e => e.setAttribute('formaction', proxify(e.getAttribute('formaction'), base)));
  document.querySelectorAll('[srcset]').forEach(e => e.setAttribute('srcset',
    e.getAttribute('srcset').split(/,\s+/).map(part => {
      const [url, ...size] = part.trim().split(/\s+/);
      return [proxify(url, base), ...size].join(' ');
    }).join(', ')));
  document.querySelectorAll('[integrity]').forEach(e => e.removeAttribute('integrity'));
  document.querySelectorAll('[target="_blank" i], [target="_top" i]').forEach(e => e.setAttribute('target', '_self'));
  document.querySelectorAll('style').forEach(e => { e.textContent = rewriteCss(e.textContent, base); });
  document.querySelectorAll('[style]').forEach(e => e.setAttribute('style', rewriteCss(e.getAttribute('style'), base)));
  document.querySelectorAll('meta[http-equiv="refresh" i]').forEach(e =>
    e.setAttribute('content', (e.getAttribute('content') || '').replace(/(url\s*=\s*['"]?)([^'"]+)/i, (m, p, u) => p + proxify(u, base))));

  const script = document.createElement('script');
  script.textContent = `(${shim})(${JSON.stringify(target).replace(/</g, '\\u003c')});`;
  const charset = document.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  document.head.prepend(charset, script);
}

/* ---------- HTTP proxy ---------- */
const DROP = ['content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'set-cookie',
  'strict-transport-security', 'clear-site-data', 'alt-svc', 'link', 'service-worker-allowed', 'connection',
  'keep-alive', 'transfer-encoding', 'upgrade', 'cross-origin-opener-policy', 'cross-origin-embedder-policy',
  'cross-origin-resource-policy', 'report-to', 'nel'];

function decoded(upstream) {
  const encoding = upstream.headers['content-encoding'];
  const unzip = encoding === 'gzip' ? zlib.createGunzip() : encoding === 'br' ? zlib.createBrotliDecompress()
    : encoding === 'deflate' ? zlib.createInflate() : null;
  if (!unzip) return upstream;
  upstream.on('error', e => unzip.destroy(e));
  return upstream.pipe(unzip);
}
async function readAll(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_REWRITE) throw new Error('Page is too large to rewrite.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fail(res, status, message) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<h1>Proxy error</h1><p>${escapeHtml(message)}</p><p><a href="/">Back</a></p>`);
}

/* images, fonts, scripts, media and everything else: stream straight through */
function streamAsset(upstream, res, headers) {
  res.writeHead(upstream.statusCode, headers);
  upstream.on('error', () => res.destroy());
  upstream.pipe(res);
}

function parseRequest(req) {
  const rest = req.originalUrl.slice(3); // after "/~/"
  const q = rest.indexOf('?');
  const text = decodeURIComponent(q < 0 ? rest : rest.slice(0, q));
  return { text, query: q < 0 ? null : rest.slice(q) };
}

function handleProxy(req, res) {
  let url;
  try {
    const { text, query } = parseRequest(req);
    if (!/^https?:\/\//i.test(text)) {
      // a relative URL the page resolved against the proxy: resolve it against the original target
      const from = new URL(req.headers.referer || '').pathname;
      if (!from.startsWith('/~/')) throw new Error('Not a web address.');
      const fixed = new URL(text, decodeURIComponent(from.slice(3)));
      if (query) fixed.search = query;
      res.writeHead(307, { location: proxify(fixed.href) });
      return res.end();
    }
    url = new URL(text);
    if (query !== null) url.search = query; // a GET form submission
    checkTarget(url, ['http:', 'https:']);
  } catch (e) {
    return fail(res, 400, e.message);
  }

  const headers = {
    'user-agent': USER_AGENT,
    referer: url.origin + '/',
    'accept-encoding': 'gzip, br'
  };
  for (const name of ['accept', 'accept-language', 'content-type', 'content-length', 'range', 'x-requested-with']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  if (!['GET', 'HEAD'].includes(req.method)) headers.origin = url.origin;
  const cookies = cookieHeader(req.session, url);
  if (cookies) headers.cookie = cookies;

  const client = url.protocol === 'https:' ? https : http;
  const out = client.request(url, { method: req.method, headers, lookup: safeLookup }, async upstream => {
    try {
      storeCookies(req.session, url, upstream.headers);
      const reply = {};
      for (const [k, v] of Object.entries(upstream.headers)) if (!DROP.includes(k)) reply[k] = v;
      if (reply.location) reply.location = proxify(reply.location, url.href);
      if (reply.refresh) reply.refresh = reply.refresh.replace(/(url\s*=\s*)(.+)/i, (m, p, u) => p + proxify(u, url.href));
      reply['cache-control'] = 'private, no-cache';

      const type = (upstream.headers['content-type'] || '').toLowerCase();
      const isHtml = /text\/html|application\/xhtml\+xml/.test(type);
      const isCss = type.includes('text/css');
      const noBody = req.method === 'HEAD' || [204, 206, 304].includes(upstream.statusCode) ||
        (upstream.statusCode >= 300 && upstream.statusCode < 400);
      if (noBody || (!isHtml && !isCss)) return streamAsset(upstream, res, reply);

      const body = await readAll(decoded(upstream));
      let output;
      if (isCss) {
        output = rewriteCss(body.toString('utf8'), url.href);
        reply['content-type'] = 'text/css; charset=utf-8';
      } else {
        const dom = new JSDOM(body, { contentType: upstream.headers['content-type'].replace(/application\/xhtml\+xml/i, 'text/html') });
        rewriteDocument(dom.window.document, url.href);
        output = dom.serialize();
        dom.window.close();
        reply['content-type'] = 'text/html; charset=utf-8';
        reply['referrer-policy'] = 'same-origin';
      }
      delete reply['content-encoding'];
      delete reply.etag;
      reply['content-length'] = Buffer.byteLength(output);
      res.writeHead(upstream.statusCode, reply);
      res.end(output);
    } catch (e) {
      upstream.destroy();
      fail(res, 502, e.message);
    }
  });
  out.setTimeout(30000, () => out.destroy(new Error('The site took too long to respond.')));
  out.on('error', e => fail(res, 502, e.message));
  req.pipe(out);
}

/* ---------- app ---------- */
const app = express();
app.use((req, res, next) => {
  let session = getSession(req);
  if (!session) {
    if (PASSWORD && !passwordOk(req)) {
      res.writeHead(401, { 'www-authenticate': 'Basic realm="proxy"' });
      return res.end('Password required.');
    }
    if (sessions.size >= 1000) return fail(res, 503, 'Too many sessions.');
    const id = crypto.randomBytes(24).toString('hex');
    session = { jar: new Map(), seen: Date.now() };
    sessions.set(id, session);
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('set-cookie', `__proxy_sid=${id}; Path=/; HttpOnly; SameSite=Lax${secure}`);
  }
  req.session = session;
  next();
});
app.get('/proxy-ping', (req, res) => res.end('arch-proxy'));
app.get('/sw.js', (req, res) => res.sendFile(path.join(__dirname, 'sw.js')));
app.all('/~/:target*', handleProxy); // GET, plus POST etc. so forms and logins work
app.use(express.static(path.join(__dirname, 'public'))); // the desktop

/* ---------- WebSocket tunnel ---------- */
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, handleProtocols: (set, req) => req.chosenProtocol || false });
const closeCode = c => (c === 1000 || (c >= 1001 && c <= 1014 && ![1004, 1005, 1006].includes(c)) || (c >= 3000 && c <= 4999) ? c : 1000);

server.on('upgrade', (req, socket, head) => {
  const reject = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.on('error', () => socket.destroy());
  const session = getSession(req);
  let url;
  try {
    if (!req.url.startsWith('/ws/')) return reject('404 Not Found');
    // only pages served by this proxy may open a tunnel
    // (hosts such as Codespaces pass the public name in x-forwarded-host)
    const hosts = [req.headers.host, req.headers['x-forwarded-host']];
    if (!session || !hosts.includes(new URL(req.headers.origin).host)) return reject('403 Forbidden');
    url = new URL(decodeURIComponent(req.url.slice(4)));
    checkTarget(url, ['ws:', 'wss:']);
  } catch { return reject('400 Bad Request'); }

  const origin = url.origin.replace(/^ws/, 'http');
  const headers = { 'user-agent': USER_AGENT, referer: origin + '/' };
  const cookies = cookieHeader(session, url);
  if (cookies) headers.cookie = cookies;
  const protocols = (req.headers['sec-websocket-protocol'] || '').split(',').map(p => p.trim()).filter(Boolean);
  const upstream = new WebSocket(url, protocols, { headers, origin, lookup: safeLookup, handshakeTimeout: 15000 });
  const early = [];
  let client;
  const forward = (to, data, binary) => { if (to.readyState === WebSocket.OPEN) to.send(data, { binary }); };

  upstream.on('message', (data, binary) => client ? forward(client, data, binary) : early.push([data, binary]));
  upstream.on('open', () => {
    req.chosenProtocol = upstream.protocol;
    wss.handleUpgrade(req, socket, head, ws => {
      client = ws;
      early.forEach(([d, b]) => forward(ws, d, b));
      ws.on('message', (d, b) => forward(upstream, d, b));
      ws.on('close', (code, reason) => upstream.close(closeCode(code), reason));
      ws.on('error', () => upstream.terminate());
    });
  });
  upstream.on('close', (code, reason) => client ? client.close(closeCode(code), reason) : socket.destroy());
  upstream.on('error', () => client ? client.terminate() : reject('502 Bad Gateway'));
  socket.on('close', () => upstream.terminate());
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Proxy running at http://localhost:${PORT}`));
}
module.exports = { server, proxify, rewriteCss, rewriteDocument, isPublic };
