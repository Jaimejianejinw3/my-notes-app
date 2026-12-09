/* in-page browser */
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

/* returns [host, path] if the address is one of the local sites */
function local(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    return Object.hasOwn(SITES, host) ? [host, u.pathname.replace(/(.)\/$/, '$1')] : null;
  } catch { return null; }
}

/* returns the YouTube player address for a video link, or null */
function video(u) {
  const host = u.hostname.replace(/^(www|m)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1);
  if (host === 'youtube.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/shorts\/([\w-]+)/) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? 'https://youtube-nocookie.com' + id : null;
}

function openBrowser(start) {
  openWindow('Browser', 860, 560, body => {
    body.innerHTML = '<div class="tabs"></div><div class="nav"><button title="Back">←</button><button title="Forward">→</button><button title="Reload">⟳</button><button title="Home">⌂</button><input placeholder="Search the web or type an address" spellcheck="false"><button title="Bookmark this page">☆</button><button title="Bookmarks">▤</button><button title="History">◷</button><button title="Zoom out">−</button><button title="Zoom in">+</button></div><div class="views"></div>';
    const strip = $('.tabs', body), views = $('.views', body), address = $('input', body);
    const [back, fwd, reload, home, star, marks, hist, zoomOut, zoomIn] = body.querySelectorAll('.nav button');
    let tabs = [], current, zoom = 1;
    const plus = make('button', '', '+');
    plus.style.padding = '0 10px';
    strip.append(plus);

    function newTab(url = 'home') {
      const t = { history: [], pos: -1, el: make('div', 'tab'), label: make('em'), view: make('div', 'view') };
      const x = make('button', '', '×');
      t.el.append(t.label, x);
      t.el.onclick = () => select(t);
      x.onclick = e => {
        e.stopPropagation();
        const i = tabs.indexOf(t);
        tabs.splice(i, 1);
        t.el.remove(); t.view.remove();
        if (!tabs.length) newTab();
        else if (t === current) select(tabs[Math.max(0, i - 1)]);
      };
      tabs.push(t);
      strip.insertBefore(t.el, plus);
      views.append(t.view);
      select(t);
      go(url);
    }
    function select(t) {
      current = t;
      tabs.forEach(o => { o.el.classList.toggle('on', o === t); o.view.classList.toggle('on', o === t); });
      address.value = shown(t.history[t.pos]);
      mark(t.history[t.pos]);
    }
    function mark(url) { $('[title="Bookmark this page"]', body).textContent = store.get('arch-bookmarks').includes(url) ? '★' : '☆'; }
    const shown = u => !u || u === 'home' ? '' : u.replace(/^search:/, '');

    function parse(text) {
      text = text.trim();
      if (!text || text === 'home') return 'home';
      if (/^(search|browser):/.test(text)) return text;
      if (/^https?:\/\//i.test(text)) return text;
      if (/^[^\s]+\.[a-z]{2,}([\/?#:]\S*)?$/i.test(text)) return 'https://' + text;
      return 'search:' + text;
    }
    function go(text) {
      const url = parse(text);
      current.history = current.history.slice(0, current.pos + 1);
      current.history.push(url);
      current.pos++;
      if (url !== 'home' && !url.startsWith('browser:'))
        store.set('arch-history', [url, ...store.get('arch-history').filter(u => u !== url)].slice(0, 50));
      render(current);
    }
    function render(t) {
      const url = t.history[t.pos];
      t.view.innerHTML = '';
      if (t === current) { address.value = shown(url); mark(url); }
      if (url === 'home') { t.label.textContent = 'Home'; return homePage(t.view); }
      if (!ONLINE && url !== 'home' && !url.startsWith('browser:') && !local(url)) {
        t.label.textContent = 'Offline';
        const page = make('div', 'page');
        page.append(make('h1', '', 'Network is off'), make('p', 'note', 'Only local sites work. You can turn the network on in Settings.'), make('br'), button('Open Settings', openSettings));
        t.view.append(page);
        return;
      }
      if (url.startsWith('search:')) return search(t, url.slice(7));
      if (url === 'browser:bookmarks') return listPage(t, 'Bookmarks', 'arch-bookmarks');
      if (url === 'browser:history') return listPage(t, 'History', 'arch-history');
      // real websites go through Ultraviolet + Wisp/Epoxy; .local sites do not
      const here = local(url);
      if (PROXY_ON && !(here && here[0].endsWith('.local')))
        return proxyPage(t, url);
      const draw = viewer(url);
      if (draw) {
        const page = make('div', 'page site');
        t.view.append(page);
        return draw(page, go, name => t.label.textContent = name);
      }
      const site = local(url);
      if (site) return localPage(t, ...site);
      let host, parsed;
      try { parsed = new URL(url); host = parsed.hostname; }
      catch { t.label.textContent = 'Error'; t.view.append(make('div', 'page', 'That address is not valid.')); return; }
      t.label.textContent = host.replace(/^www\./, '');
      const player = video(parsed);
      const name = host.replace(/^(www|m)\./, '');
      if (!player && !parsed.pathname.startsWith('/embed') && BLOCKED.some(d => name === d || name.endsWith('.' + d))) return blockedPage(t, name);
      const frame = make('iframe');
      frame.allow = 'fullscreen; encrypted-media; autoplay';
      frame.sandbox = 'allow-scripts allow-same-origin allow-forms';
      frame.src = player || url;
      t.view.append(make('div', 'hint', 'Blank or refused? This site does not allow being shown inside another page.'), frame);
    }
    function proxyPage(t, url) {
      let host;
      try { host = new URL(url).hostname; }
      catch { t.label.textContent = 'Error'; t.view.append(make('div', 'page', 'That address is not valid.')); return; }
      t.label.textContent = host.replace(/^www\./, '');
      const frame = make('iframe');
      frame.allow = 'fullscreen; autoplay; encrypted-media; clipboard-read; clipboard-write; microphone; camera; picture-in-picture';
      frame.referrerPolicy = 'no-referrer';
      frame.src = __uv$config.prefix + __uv$config.encodeUrl(url);
      let first = true;
      frame.onload = () => {
        let real;
        try {
          const at = frame.contentWindow.location;
          if (!at.pathname.startsWith(__uv$config.prefix)) return;
          const decoded = __uv$config.decodeUrl(at.pathname.slice(__uv$config.prefix.length));
          real = new URL(decoded);
        } catch { return; }
        t.label.textContent = frame.contentDocument.title || real.hostname;
        if (real.href !== t.history[t.pos]) {
          if (!first) { t.history = t.history.slice(0, t.pos + 1); t.pos++; }
          t.history[t.pos] = real.href;
          store.set('arch-history', [real.href, ...store.get('arch-history').filter(u => u !== real.href)].slice(0, 50));
        }
        first = false;
        if (t === current) { address.value = real.href; mark(real.href); }
      };
      t.view.append(frame);
    }
    function blockedPage(t, name) {
      const page = make('div', 'page');
      const find = make('button', 'result', 'Search the web for "' + name.split('.')[0] + '"');
      find.onclick = () => go('search:' + name.split('.')[0]);
      page.append(make('h1', '', name + " can't be shown here"),
        make('p', 'note', 'This site does not allow itself to be displayed inside another page.' + (name === 'youtube.com' ? ' Single videos do work: paste a video link into the address bar.' : '')),
        make('br'), find);
      t.view.append(page);
    }
    function localPage(t, host, path) {
      const found = Object.hasOwn(SITES[host], path) ? SITES[host][path] : ['Not found', '<h1>404</h1><p><a data-go="start.local">See local sites</a></p>'];
      t.label.textContent = found[0];
      const page = make('div', 'page site');
      page.innerHTML = found[1];
      page.onclick = e => {
        const link = e.target.closest('[data-go]');
        if (link) go(link.dataset.go);
        if (e.target.matches('.install')) $('.score', page).textContent++;
      };
      t.view.append(page);
    }
    function listPage(t, title, key) {
      t.label.textContent = title;
      const page = make('div', 'page'), items = store.get(key);
      page.append(make('h1', '', title));
      if (!items.length) page.append(make('p', 'note', 'Nothing here yet.'));
      items.forEach(url => {
        const b = make('button', 'result', url.replace(/^search:/, 'Search: '));
        b.onclick = () => go(url);
        page.append(b);
      });
      if (items.length) {
        const clear = make('button', 'result', 'Clear ' + title.toLowerCase());
        clear.onclick = () => { store.set(key, []); render(t); };
        page.append(clear);
      }
      t.view.append(page);
    }
    function homePage(view) {
      const page = make('div', 'page');
      page.innerHTML = '<h1>&gt;_ arch browser</h1><input placeholder="Search the web…"><div class="links"></div><p class="note">Powered by Ultraviolet + Wisp/EpoxyTransport.</p>';
      $('input', page).onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) go('search:' + e.target.value.trim()); };
      [['Arch (local)', 'https://archlinux.org'],
       ['Wiki (local)', 'https://archlinux.org'],
       ['Local sites', 'https://start.local'],
       ['YouTube', 'https://youtube.com'],
       ['TikTok', 'https://tiktok.com'],
       ['GitHub', 'https://github.com'],
       ['Hacker News', 'https://ycombinator.com'],
       ['Wikipedia', 'https://wikipedia.org'],
       ['About Arch', 'https://wikipedia.org'],
       ['Map', 'https://openstreetmap.org'],
