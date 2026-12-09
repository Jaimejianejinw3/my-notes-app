/* desktop icons, menu, clock */
const apps = [['Browser', '◎', () => openBrowser()], ['Terminal', '>_', openTerminal], ['Files', '▤', openFiles], ['Editor', '✎', () => openEditor()],
  ['Calculator', '±', openCalculator], ['To-do', '☑', openTodo], ['Paint', '✐', openPaint], ['Clock', '◷', openClock],
  ['Cop Chase', '▲', openRacer], ['Snake', '§', openSnake], ['Mines', '✹', openMines], ['Tic-tac-toe', '#', openTicTacToe], ['Settings', '⚙', openSettings]];
apps.forEach(([name, glyph, open]) => {
  const icon = make('button', 'icon');
  icon.append(make('b', '', glyph), make('span', '', name));
  icon.onclick = open;
  $('#icons').append(icon);
  const item = make('button', '', glyph + '  ' + name);
  item.onclick = () => { $('#menu').style.display = 'none'; open(); };
  $('#menu').append(item);
});
$('#start').onclick = () => $('#menu').style.display = $('#menu').style.display === 'block' ? 'none' : 'block';
document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#start')) $('#menu').style.display = 'none'; });
const tick = () => $('#clock').textContent = new Date().toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
tick();
setInterval(tick, 5000);

/* right-click the desktop to open the menu */
document.addEventListener('contextmenu', e => {
  if (e.target !== document.body && e.target.id !== 'icons') return;
  e.preventDefault();
  const menu = $('#menu');
  menu.style.display = 'block';
  menu.style.left = Math.min(e.clientX, innerWidth - 205) + 'px';
  menu.style.top = Math.max(36, Math.min(e.clientY, innerHeight - menu.offsetHeight - 5)) + 'px';
});
$('#start').addEventListener('click', () => Object.assign($('#menu').style, { left: '6px', top: '36px' }));
