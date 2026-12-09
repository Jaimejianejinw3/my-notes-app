'use strict';
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { uvPath } = require('@titaniumnetwork-dev/ultraviolet');
const { epoxyPath } = require('@mercuryworkshop/epoxy-transport');
const { baremuxPath } = require('@mercuryworkshop/bare-mux/node');
const { server: wisp } = require('@mercuryworkshop/wisp-js/server');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PASSWORD = process.env.PROXY_PASSWORD || '';

if (!PASSWORD && !['127.0.0.1', 'localhost', '::1'].includes(HOST)) {
  console.error('Refusing to run a public proxy without a password. Set PROXY_PASSWORD.');
  process.exit(1);
}

const digest = s => crypto.createHash('sha256').update(s).digest();
function passwordOk(req) {
  const [type, value] = (req.headers.authorization || '').split(' ');
  if (type !== 'Basic' || !value) return false;
  const text = Buffer.from(value, 'base64').toString();
  return crypto.timingSafeEqual(digest(text.slice(text.indexOf(':') + 1)), digest(PASSWORD));
}

const app = express();

// Keep optional PROXY_PASSWORD protection
app.use((req, res, next) => {
  if (PASSWORD && !passwordOk(req)) {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="proxy"' });
    return res.end('Password required.');
  }
  next();
});

app.get('/proxy-ping', (req, res) => res.end('arch-proxy'));
app.get('/sw.js', (req, res) => res.sendFile(path.join(__dirname, 'sw.js')));

// Universal override so Ultraviolet always uses /uv/service/ and finds its bundle/client scripts
app.get('/uv/uv.config.js', (req, res) => {
  res.type('application/javascript').send(`self.__uv$config = {
    prefix: '/uv/service/',
    encodeUrl: Ultraviolet.codec.xor.encode,
    decodeUrl: Ultraviolet.codec.xor.decode,
    handler: '/uv/uv.handler.js',
    client: '/uv/uv.client.js',
    bundle: '/uv/uv.bundle.js',
    config: '/uv/uv.config.js',
    sw: '/uv/uv.sw.js',
  };`);
});

// Serve Ultraviolet, EpoxyTransport, and Bare-Mux assets
app.use('/uv/', express.static(uvPath));
app.use('/epoxy/', express.static(epoxyPath));
app.use('/baremux/', express.static(baremuxPath));

// Serve your custom desktop
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);

// Route /wisp/ WebSocket traffic to Wisp
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  if (req.url && req.url.endsWith('/wisp/')) {
    wisp.routeRequest(req, socket, head);
  } else {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`Proxy running at http://localhost:${PORT}`));
}

module.exports = { server };
