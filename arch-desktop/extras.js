/* small offline apps */
const button = (label, act, cls = 'key') => { const b = make('button', cls, label); b.onclick = act; return b; };
const appBox = body => { const box = make('div', 'app'); body.append(box); return box; };

function openCalculator() {
  openWindow('Calculator', 300, 390, body => {
    const box = appBox(body), screen = make('input'), pad = make('div', 'grid');
    pad.style.gridTemplateColumns = 'repeat(4,1fr)';
    const solve = () => { try { screen.value = calc(screen.value); } catch { screen.value = 'error'; } };
    screen.onkeydown = e => { if (e.key === 'Enter') solve(); };
    ['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '⌫', '='].forEach(k => pad.append(button(k, () => {
      if (screen.value === 'error') screen.value = '';
      if (k === 'C') screen.value = '';
      else if (k === '⌫') screen.value = screen.value.slice(0, -1);
      else if (k === '=') solve();
      else screen.value += k;
    })));
    box.append(screen, pad);
  });
}

function openTodo() {
  openWindow('To-do', 340, 380, body => {
    const box = appBox(body), input = make('input'), list = make('div');
    input.placeholder = 'New task, then Enter';
    let items = store.get('arch-todo');
    function draw() {
      store.set('arch-todo', items);
      list.innerHTML = '';
      items.forEach((item, i) => {
        const line = make('div', 'todo' + (item.done ? ' done' : ''));
        line.append(button(item.done ? '☑' : '☐', () => { item.done = !item.done; draw(); }), make('span', '', item.text), button('×', () => { items.splice(i, 1); draw(); }));
        list.append(line);
      });
    }
    input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim()) { items.push({ text: input.value.trim() }); input.value = ''; draw(); } };
    box.append(input, list);
    draw();
  });
}

function openPaint() {
  openWindow('Paint', 560, 450, body => {
    const box = appBox(body), bar = make('div', 'bar'), canvas = make('canvas', 'draw'), color = make('input'), size = make('input');
    color.type = 'color'; color.value = '#1793d1';
    size.type = 'range'; size.min = 1; size.max = 30; size.value = 5;
    canvas.width = 800; canvas.height = 500;
    const g = canvas.getContext('2d');
    const wipe = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 500); };
    wipe();
    let last = null;
    const point = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * 800 / r.width, (e.clientY - r.top) * 500 / r.height]; };
    const line = e => {
      const p = point(e);
      g.strokeStyle = color.value; g.lineWidth = size.value; g.lineCap = 'round';
      g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke();
      last = p;
    };
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); last = point(e); line(e); };
    canvas.onpointermove = e => { if (last) line(e); };
    canvas.onpointerup = canvas.onpointercancel = () => last = null;
    bar.append(color, size, button('Eraser', () => color.value = '#ffffff'), button('Clear', wipe));
    box.append(bar, canvas);
  });
}

function openClock() {
  openWindow('Clock', 320, 290, body => {
    const box = appBox(body), now = make('div', 'big'), watch = make('div', 'big', '0.0'), bar = make('div', 'bar');
    let total = 0, since = null;
    bar.append(button('Start / stop', () => { if (since) { total += Date.now() - since; since = null; } else since = Date.now(); }), button('Reset', () => { total = 0; since = since && Date.now(); }));
    box.append(now, make('div', 'note', 'Stopwatch'), watch, bar);
    const timer = setInterval(() => {
      if (!body.isConnected) return clearInterval(timer);
      now.textContent = new Date().toLocaleTimeString();
      watch.textContent = ((total + (since ? Date.now() - since : 0)) / 1000).toFixed(1);
    }, 100);
  });
}

function openSnake() {
  openWindow('Snake', 380, 500, body => {
    const box = appBox(body), score = make('div'), canvas = make('canvas', 'game'), pad = make('div', 'bar');
    canvas.width = canvas.height = 300;
    canvas.tabIndex = 0;
    const g = canvas.getContext('2d');
    let snake, dir, next, food, over, started;
    const place = () => { do food = [Math.random() * 15 | 0, Math.random() * 15 | 0]; while (snake.some(s => s[0] === food[0] && s[1] === food[1])); };
    const reset = () => { snake = [[7, 7], [6, 7]]; dir = next = [1, 0]; over = started = false; place(); draw(); canvas.focus(); };
    function draw() {
      g.fillStyle = '#0b0d10'; g.fillRect(0, 0, 300, 300);
      g.fillStyle = '#bf4b55'; g.fillRect(food[0] * 20 + 3, food[1] * 20 + 3, 14, 14);
      g.fillStyle = '#1793d1'; snake.forEach(s => g.fillRect(s[0] * 20 + 1, s[1] * 20 + 1, 18, 18));
      score.textContent = 'Score: ' + (snake.length - 2) + (over ? '  (game over)' : started ? '' : '  (press an arrow to start)');
    }
    const turn = d => { if (d[0] !== -dir[0] || d[1] !== -dir[1]) { next = d; started = true; } };
    const keys = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    canvas.onkeydown = e => { if (keys[e.key]) { e.preventDefault(); turn(keys[e.key]); } };
    Object.entries({ '←': 'ArrowLeft', '↑': 'ArrowUp', '↓': 'ArrowDown', '→': 'ArrowRight' }).forEach(([label, k]) => pad.append(button(label, () => turn(keys[k]))));
    pad.append(button('New game', reset));
    box.append(score, canvas, pad);
    reset();
    const timer = setInterval(() => {
      if (!body.isConnected) return clearInterval(timer);
      if (over || !started || !body.offsetParent && !canvas.offsetWidth) return;
      dir = next;
      const head = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
      const eating = head[0] === food[0] && head[1] === food[1];
      if (head.some(v => v < 0 || v > 14) || snake.slice(0, eating ? undefined : -1).some(s => s[0] === head[0] && s[1] === head[1])) over = true;
      else { snake.unshift(head); if (eating) place(); else snake.pop(); }
      draw();
    }, 140);
  });
}

function openMines() {
  openWindow('Mines', 360, 440, body => {
    const box = appBox(body), status = make('div'), grid = make('div', 'grid');
    grid.style.gridTemplateColumns = 'repeat(9,1fr)';
    let cells, mined, over, flagging = false;
    const near = i => [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [i % 9 + dx, (i / 9 | 0) + dy])).filter(([x, y]) => x >= 0 && x < 9 && y >= 0 && y < 9).map(([x, y]) => y * 9 + x);
    function open(i) {
      const c = cells[i];
      if (c.disabled || c.textContent === '⚑') return;
      c.disabled = true;
      const n = near(i).filter(j => mined.has(j)).length;
      c.textContent = n || '';
      if (!n) near(i).forEach(open);
    }
    const flag = c => { if (!over && !c.disabled) c.textContent = c.textContent ? '' : '⚑'; };
    function reset() {
      grid.innerHTML = '';
      mined = null; over = false;
      status.textContent = '10 mines. Right-click or flag mode to mark.';
      cells = Array.from({ length: 81 }, (_, i) => {
        const c = button('', () => {
          if (over) return;
          if (flagging) return flag(c);
          if (c.textContent === '⚑') return;
          if (!mined) { mined = new Set(); while (mined.size < 10) { const m = Math.random() * 81 | 0; if (m !== i) mined.add(m); } }
          if (mined.has(i)) { over = true; mined.forEach(m => cells[m].textContent = '✹'); status.textContent = 'Boom. Try again.'; return; }
          open(i);
          if (cells.filter(x => x.disabled).length === 71) { over = true; status.textContent = 'You win!'; }
        }, 'key cell');
        c.oncontextmenu = e => { e.preventDefault(); flag(c); };
        grid.append(c);
        return c;
      });
    }
    const mode = button('Flag mode: off', () => { flagging = !flagging; mode.textContent = 'Flag mode: ' + (flagging ? 'on' : 'off'); });
    const bar = make('div', 'bar');
    bar.append(button('New game', reset), mode);
    box.append(status, grid, bar);
    reset();
  });
}

function openTicTacToe() {
  openWindow('Tic-tac-toe', 300, 390, body => {
    const box = appBox(body), status = make('div'), grid = make('div', 'grid');
    grid.style.gridTemplateColumns = 'repeat(3,1fr)';
    const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    let over;
    const cells = Array.from({ length: 9 }, () => button('', e => {
      const c = e.currentTarget;
      if (over || c.textContent) return;
      c.textContent = 'X';
      if (check('X')) return;
      const free = cells.filter(x => !x.textContent);
      const finish = mark => lines.map(l => l.map(i => cells[i])).find(l => l.filter(x => x.textContent === mark).length === 2 && l.some(x => !x.textContent))?.find(x => !x.textContent);
      (finish('O') || finish('X') || (!cells[4].textContent && cells[4]) || free[Math.random() * free.length | 0]).textContent = 'O';
      check('O');
    }, 'key tic'));
    function check(mark) {
      if (lines.some(l => l.every(i => cells[i].textContent === mark))) status.textContent = mark === 'X' ? 'You win!' : 'Computer wins.';
      else if (cells.every(c => c.textContent)) status.textContent = 'Draw.';
      else return false;
      return over = true;
    }
    const reset = () => { over = false; status.textContent = 'You are X.'; cells.forEach(c => c.textContent = ''); };
    grid.append(...cells);
    box.append(status, grid, button('New game', reset));
    reset();
  });
}

/* ---------- settings ---------- */
const THEMES = { Blue: '#1793d1', Green: '#3fb37f', Purple: '#9d7cd8', Orange: '#e08a3c' };
const applyTheme = () => { const c = THEMES[store.get('arch-theme')[0]]; if (c) document.documentElement.style.setProperty('--blue', c); };
applyTheme();

function openSettings() {
  openWindow('Settings', 400, 360, body => {
    const box = appBox(body), colors = make('div', 'bar');
    Object.keys(THEMES).forEach(name => colors.append(button(name, () => { store.set('arch-theme', [name]); applyTheme(); })));
    const net = button('Network: ' + (ONLINE ? 'ON (click to turn off)' : 'OFF (click to turn on)'), () => {
      if (!ONLINE && !confirm('Turn the network on? The browser app will be able to contact outside websites. The desktop will reload.')) return;
      try { localStorage.setItem('arch-online', ONLINE ? 'no' : 'yes'); } catch { return alert('This browser is not allowing settings to be saved.'); }
      location.reload();
    });
    const wipe = button('Reset desktop', () => {
      if (!confirm('Delete all files, notes and settings saved by this desktop?')) return;
      try { Object.keys(localStorage).filter(k => k.startsWith('arch-')).forEach(k => localStorage.removeItem(k)); } catch {}
      location.reload();
    });
    box.append(make('b', '', 'Accent color'), colors, make('b', '', 'Isolation'), net,
      make('p', 'note', 'Files here are pretend files saved in this browser. The desktop cannot open or change files on the computer.'), wipe);
  });
}

/* The game runs in a sandboxed frame with no allow-same-origin: it gets its own
   origin and cannot reach the desktop or its saved data. Desktop Chrome and
   Edge also give such frames a separate process. */
function openRacer() {
  openWindow('Cop Chase', 720, 500, body => {
    const frame = make('iframe', 'racer');
    frame.sandbox = 'allow-scripts';
    frame.src = 'racer.html';
    frame.title = 'Cop Chase';
    body.append(frame);
    const onBlur = () => {          // clicks inside the frame should raise its window
      if (!frame.isConnected) return removeEventListener('blur', onBlur);
      if (document.activeElement === frame) body.parentElement.dispatchEvent(new Event('pointerdown'));
    };
    addEventListener('blur', onBlur);
  });
}
