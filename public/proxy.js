/* Turns on Ultraviolet + EpoxyTransport browsing when served by server.js and Settings network switch is on. */
let PROXY_ON = false;
(async () => {
  if (!ONLINE || !/^https?:$/.test(location.protocol)) return;
  try {
    const res = await fetch('/proxy-ping', { cache: 'no-store' });
    if (!res.ok || await res.text() !== 'arch-proxy') return;

    // Initialize Bare-Mux with EpoxyTransport over /wisp/
    if (typeof BareMux !== 'undefined') {
      const connection = new BareMux.BareMuxConnection('/baremux/worker.js');
      const wispUrl = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/wisp/';
      await connection.setTransport('/epoxy/index.mjs', [{ wisp: wispUrl }]);
    }

    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    PROXY_ON = true;
  } catch (err) {
    console.error('Proxy init failed:', err);
  }
})();
