/* Runs first. With the network off (the default), the browser itself blocks
   every outside request and embed. Changing the setting reloads the page. */
let ONLINE = false;
try { ONLINE = localStorage.getItem('arch-online') === 'yes'; } catch {}
if (!ONLINE) {
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; frame-src " + (location.protocol === 'file:' ? "'self'" : new URL('racer.html', location.href).href) + "; form-action 'none'; base-uri 'none'";
  document.head.append(policy);
}
