'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const proxied = href => '/~/' + encodeURIComponent(href);

/* the original URL behind a proxied page address, or null */
function targetOf(address) {
  try {
    const url = new URL(address);
    if (url.origin !== self.location.origin || !url.pathname.startsWith('/~/')) return null;
    return new URL(decodeURIComponent(url.pathname.slice(3))).href;
  } catch { return null; }
}

/* Browsers hide redirect headers from service workers on navigations, so the
   server rewrites Location too. This covers any redirect that is visible here. */
function fixRedirect(response, base) {
  const location = response.headers.get('location');
  if (response.status < 300 || response.status >= 400 || !location || location.startsWith('/~/')) return response;
  const headers = new Headers(response.headers);
  headers.set('location', proxied(new URL(location, base).href));
  return new Response(null, { status: response.status, headers });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (!/^https?:$/.test(url.protocol)) return;
  const own = url.origin === self.location.origin;

  if (own && url.pathname.startsWith('/~/')) {
    event.respondWith(fetch(request).then(r => fixRedirect(r, targetOf(request.url) || request.url)));
    return;
  }
  if (own && url.pathname === '/sw.js') return;
  event.respondWith(forward(event, url, own));
});

/* anything else: if a proxied page asked for it, send it through the backend */
async function forward(event, url, own) {
  const request = event.request;
  const client = event.clientId ? await self.clients.get(event.clientId) : null;
  const page = targetOf(client ? client.url : request.referrer);
  if (!page) return fetch(request);

  const wanted = own ? new URL(url.pathname + url.search, page).href : url.href;
  if (request.mode === 'navigate') return Response.redirect(proxied(wanted), 307);

  const headers = new Headers(request.headers);
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.blob();
  return fetch(proxied(wanted), { method: request.method, headers, body, credentials: 'same-origin' });
}
