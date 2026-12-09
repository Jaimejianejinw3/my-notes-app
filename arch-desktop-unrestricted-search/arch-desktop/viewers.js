/* Unofficial viewers for outside services, using their public embeds and APIs.
   viewer(url) returns a draw function, or null if the address has no viewer. */
function viewer(address) {
  let u;
  try { u = new URL(address); } catch { return null; }
  const host = u.hostname.replace(/^(www|m)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'youtube.com' || host === 'youtu.be') return (page, go, title) => videos(page, go, title, {
    name: 'YouTube', key: 'arch-yt', ratio: '16/9', width: '100%',
    find: text => { const p = video(safeURL(text)); return p ? p.split('/').pop() : null; },
    id: video(u) ? video(u).split('/').pop() : null,
    src: id => 'https://www.youtube-nocookie.com/embed/' + id,
    link: id => 'https://youtube.com/watch?v=' + id
  });
  if (host === 'tiktok.com') {
    const find = text => (text.match(/\/video\/(\d{10,25})/) || [])[1] || null;
    return (page, go, title) => videos(page, go, title, {
      name: 'TikTok', key: 'arch-tt', ratio: '9/16', width: '320px', find, id: find(u.pathname),
      src: id => 'https://www.tiktok.com/player/v1/' + id,
      link: id => 'https://tiktok.com/@_/video/' + id
    });
  }
  if (host === 'github.com') return (page, go, title) => github(page, go, title, parts, u.searchParams.get('q'));
  if (host === 'news.ycombinator.com') return (page, go, title) => news(page, go, title);
  return null;
}
const safeURL = text => { try { return new URL(/^https?:/.test(text) ? text : 'https://' + text); } catch { return new URL('https://invalid.invalid'); } };

function heading(page, name) {
  page.append(make('p', 'banner', 'Unofficial ' + name + ' viewer built into this desktop. Not affiliated with ' + name + '.'), make('h1', '', name + ' viewer'));
}
function box(page, hint, submit) {
  const input = make('input');
  input.placeholder = hint;
  input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim()) submit(input.value.trim()); };
  page.append(input, make('br'), make('br'));
}
function row(page, name, detail, open) {
  const b = make('button', 'result');
  b.append(make('b', '', name), make('span', 'note', detail || ''));
  b.onclick = open;
  page.append(b);
}

function videos(page, go, title, s) {
  title(s.name);
  heading(page, s.name);
  const message = make('p', 'note', 'Paste a video link to play it here. Browsing and search are not available.');
  box(page, 'Paste a ' + s.name + ' video link', text => {
    const id = s.find(text);
    if (id) go(s.link(id)); else message.textContent = 'That does not look like a full video link.';
  });
  page.append(message);
  let seen = store.get(s.key);
  if (s.id) {
    const frame = make('iframe', 'player');
    frame.sandbox = 'allow-scripts allow-same-origin allow-presentation';
    frame.allow = 'fullscreen; encrypted-media';
    frame.style.aspectRatio = s.ratio;
    frame.style.width = s.width;
    frame.src = s.src(s.id);
    page.append(frame);
    seen = [s.id, ...seen.filter(i => i !== s.id)].slice(0, 12);
    store.set(s.key, seen);
  }
  if (seen.length) page.append(make('h2', '', 'Recently played'));
  seen.forEach(id => row(page, 'Video ' + id, '', () => go(s.link(id))));
}

async function api(url, raw) {
  const res = await fetch(url, raw ? { headers: { Accept: 'application/vnd.github.raw+json' } } : {});
  if (!res.ok) throw new Error(res.status === 404 ? 'Not found.' : res.status === 403 || res.status === 429 ? 'Rate limit reached. Try again later.' : 'Request failed (' + res.status + ').');
  return raw ? res.text() : res.json();
}

async function github(page, go, title, parts, query) {
  title('GitHub');
  heading(page, 'GitHub');
  box(page, 'Search repositories, or type user/repo', text =>
    go(/^[\w-]+\/[\w.-]+$/.test(text) ? 'https://github.com/' + text : 'https://github.com/search?q=' + encodeURIComponent(text)));
  const status = make('p', 'note', 'Loading…');
  page.append(status);
  const base = 'https://api.github.com/';
  const repo = r => row(page, r.full_name, '★ ' + r.stargazers_count + '  ' + (r.description || ''), () => go('https://github.com/' + r.full_name));
  try {
    if (parts[0] === 'search' && query) {
      (await api(base + 'search/repositories?per_page=20&q=' + encodeURIComponent(query))).items.forEach(repo);
    } else if (parts.length >= 2) {
      const path = encodeURIComponent(parts[0]) + '/' + encodeURIComponent(parts[1]);
      const info = await api(base + 'repos/' + path);
      title(info.name);
      page.append(make('h2', '', info.full_name), make('p', 'note', (info.description || '') + '  ★ ' + info.stargazers_count));
      page.append(make('pre', '', await api(base + 'repos/' + path + '/readme', true).catch(() => 'No README.')));
    } else if (parts.length === 1) {
      (await api(base + 'users/' + encodeURIComponent(parts[0]) + '/repos?sort=updated&per_page=30')).forEach(repo);
    } else {
      page.append(make('h2', '', 'Popular repositories'));
      (await api(base + 'search/repositories?per_page=10&sort=stars&q=stars:>50000')).items.forEach(repo);
    }
    status.remove();
  } catch (e) { status.textContent = e.message; }
}

async function news(page, go, title) {
  title('Hacker News');
  heading(page, 'Hacker News');
  const status = make('p', 'note', 'Loading…');
  page.append(status);
  const base = 'https://hacker-news.firebaseio.com/v0/';
  try {
    const ids = (await api(base + 'topstories.json')).slice(0, 20);
    const stories = await Promise.all(ids.map(id => api(base + 'item/' + id + '.json')));
    stories.filter(Boolean).forEach(s => row(page, s.title, s.score + ' points by ' + s.by, () => { if (/^https?:/.test(s.url || '')) go(s.url); }));
    status.remove();
  } catch { status.textContent = 'Could not load stories.'; }
}
