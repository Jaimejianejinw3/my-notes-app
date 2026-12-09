/* helpers and window manager */
const $ = (s, el = document) => el.querySelector(s);
const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
let z = 10, count = 0;

/* ---------- window manager ---------- */
function openWindow(title, w, h, build) {
  const win = make('div', 'win');
  const n = count++ % 6;
  w = Math.min(w, innerWidth - 10);
  h = Math.min(h, innerHeight - 44);
  Object.assign(win.style, {
    width: w + 'px', height: h + 'px',
    left: Math.max(5, Math.min(120 + n * 28, innerWidth - w - 5)) + 'px',
    top: Math.max(38, Math.min(55 + n * 28, innerHeight - h - 5)) + 'px'
  });
  win.innerHTML = '<div class="title"><span></span><button title="Minimize">_</button><button title="Maximize">□</button><button class="x" title="Close">×</button></div><div class="body"></div>';
  $('.title span', win).textContent = title;
  const task = make('button', '', title);
  $('#tasks').append(task);
  document.body.append(win);

  const focus = () => {
    win.style.display = 'flex';
    win.style.zIndex = ++z;
    document.querySelectorAll('.win,#tasks button').forEach(e => e.classList.remove('focus', 'active'));
    win.classList.add('focus');
    task.classList.add('active');
  };
  win.addEventListener('pointerdown', focus);
  task.onclick = () => {
    if (win.style.display !== 'none' && win.classList.contains('focus')) win.style.display = 'none';
    else focus();
  };
  const [min, max, close] = win.querySelectorAll('.title button');
  min.onclick = () => win.style.display = 'none';
  max.onclick = () => win.classList.toggle('max');
  close.onclick = () => { win.remove(); task.remove(); };

  const bar = $('.title', win);
  bar.ondblclick = () => win.classList.toggle('max');
  bar.onpointerdown = e => {
    if (e.target.tagName === 'BUTTON' || win.classList.contains('max')) return;
    const dx = e.clientX - win.offsetLeft, dy = e.clientY - win.offsetTop;
    bar.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    bar.onpointermove = m => {
      win.style.left = Math.max(60 - win.offsetWidth, Math.min(m.clientX - dx, innerWidth - 60)) + 'px';
      win.style.top = Math.max(34, Math.min(m.clientY - dy, innerHeight - 30)) + 'px';
    };
    bar.onpointerup = bar.onpointercancel = () => {
      bar.onpointermove = null;
      document.body.classList.remove('dragging');
    };
  };
  build($('.body', win));
  focus();
}

