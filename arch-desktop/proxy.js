/* Turns on proxy browsing when this desktop is served by server.js and the
   network switch in Settings is on. */
let PROXY_ON = false;
(async () => {
  if (!ONLINE || !/^https?:$/.test(location.protocol)) return;
  try {
    const res = await fetch('/proxy-ping', { cache: 'no-store' });
    if (!res.ok || await res.text() !== 'arch-proxy') return;
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    PROXY_ON = true;
  } catch {}
})();
