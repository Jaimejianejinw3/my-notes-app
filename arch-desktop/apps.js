/* virtual filesystem, editor, file list, terminal */
const HOME = '/home/user';
let fs = new Map();   // path -> text, or null for a folder
try { fs = new Map(JSON.parse(localStorage.getItem('arch-fs')) || []); } catch {}
const save = () => { try { localStorage.setItem('arch-fs', JSON.stringify([...fs])); } catch {} };
if (!fs.size) {
  ['/', '/home', HOME, HOME + '/documents', '/etc', '/tmp'].forEach(d => fs.set(d, null));
  fs.set(HOME + '/readme.txt', 'Welcome to your Arch desktop.\nOpen the terminal and type help.\n');
  fs.set(HOME + '/notes.txt', 'sudo pacman -Syu\ntell everyone I use Arch\n');
  fs.set(HOME + '/.bashrc', "# nothing here yet\n");
  fs.set('/etc/os-release', 'NAME="Arch Linux (web edition)"\n');
  try { Object.entries(JSON.parse(localStorage.getItem('arch-files')) || {}).forEach(([n, t]) => fs.set(HOME + '/' + n, t)); } catch {}
}
const isDir = p => fs.get(p) === null;
const parent = p => p.slice(0, p.lastIndexOf('/')) || '/';
const baseName = p => p.slice(p.lastIndexOf('/') + 1);
const children = d => [...fs.keys()].filter(p => p !== '/' && parent(p) === d).sort();
function resolve(cwd, path = '') {
  if (path === '~' || path.startsWith('~/')) path = HOME + path.slice(1);
  const out = [];
  (path.startsWith('/') ? path : cwd + '/' + path).split('/').forEach(s => {
    if (s === '..') out.pop(); else if (s && s !== '.') out.push(s);
  });
  return '/' + out.join('/');
}
function write(path, text, append) {
  if (isDir(path)) throw new Error(path + ': is a directory');
  if (!isDir(parent(path))) throw new Error(path + ': no such directory');
  fs.set(path, (append ? fs.get(path) || '' : '') + text);
  save();
}

function openEditor(path = HOME + '/notes.txt') {
  openWindow(baseName(path), 460, 320, body => {
    const area = make('textarea');
    area.value = fs.get(path) || '';
    area.spellcheck = false;
    area.oninput = () => { try { write(path, area.value); } catch {} };
    body.append(area);
  });
}

function openFiles() {
  openWindow('Files', 400, 340, body => {
    const list = make('div', 'files');
    body.append(list);
    function show(dir) {
      list.innerHTML = '';
      list.append(make('div', 'note', dir));
      const add = (label, act) => { const b = make('button', '', label); b.onclick = act; list.append(b); };
      if (dir !== '/') add('↰ ..', () => show(parent(dir)));
      add('⟳ refresh', () => show(isDir(dir) ? dir : HOME));
      children(dir).forEach(p => add((isDir(p) ? '▣ ' : '▤ ') + baseName(p), () => isDir(p) ? show(p) : openEditor(p)));
    }
    show(HOME);
  });
}

/* ---------- terminal ---------- */
const PACKAGES = {
  cowsay: (args, input) => { const t = args.join(' ') || input.trim() || 'moo'; const line = '-'.repeat(Math.min(t.length, 50) + 2); return ` ${line}\n< ${t} >\n ${line}\n        \\   ^__^\n         \\  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||`; },
  fortune: () => ['Read the wiki.', 'It compiled on the first try.', 'Back up before you partition.', 'Today is a good day to update.'][Math.floor(Math.random() * 4)],
  sl: () => '      ====        ________\n  _D _|  |_______/        \\__\n   |(_)---  |   H\\________/ |\n  /     |   |   H  |  |     |\n   oo      oo   oo     oo'
};
const installed = () => store.get('arch-packages');

/* plain arithmetic, no eval */
function calc(text) {
  const t = text.match(/\d+\.?\d*|\S/g) || [];
  let i = 0;
  const atom = () => {
    const x = t[i++];
    if (x === '-') return -atom();
    if (x === '(') { const v = sum(); if (t[i++] !== ')') throw new Error('calc: missing )'); return v; }
    if (isNaN(x)) throw new Error('calc: syntax error');
    return Number(x);
  };
  const product = () => { let v = atom(); while ('*/%'.includes(t[i] || ' ')) { const o = t[i++], b = atom(); v = o === '*' ? v * b : o === '/' ? v / b : v % b; } return v; };
  const sum = () => { let v = product(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + product() : v - product(); return v; };
  const result = sum();
  if (i < t.length) throw new Error('calc: syntax error');
  return String(result);
}

function openTerminal() {
  openWindow('Terminal', 640, 400, body => {
    const term = make('div', 'term'), out = make('div'), row = make('label'), prompt = make('span', 'ps'), input = make('input');
    row.append(prompt, input);
    term.append(out, row);
    body.append(term);
    const born = Date.now();
    let cwd = HOME;
    const past = store.get('arch-shell');
    let at = past.length;
    const ps = () => '[user@archlinux ' + (cwd === HOME ? '~' : cwd === '/' ? '/' : baseName(cwd)) + ']$ ';
    const say = text => { out.append(make('div', '', text)); term.scrollTop = term.scrollHeight; };
    const path = p => resolve(cwd, p);
    const read = p => {
      const full = path(p);
      if (!fs.has(full)) throw new Error(p + ': no such file or directory');
      if (isDir(full)) throw new Error(p + ': is a directory');
      return fs.get(full);
    };
    const flags = args => [args.filter(a => a[0] === '-').join(''), args.filter(a => a[0] !== '-')];
    const text = (files, input) => files.length ? files.map(read).join('') : input;
    const lines = s => s.replace(/\n$/, '').split('\n');
    const tree = (dir, pad) => children(dir).map((p, i, all) => pad + (i === all.length - 1 ? '└── ' : '├── ') + baseName(p) + (isDir(p) ? '\n' + tree(p, pad + (i === all.length - 1 ? '    ' : '│   ')) : '\n')).join('');
    const inside = p => [...fs.keys()].filter(k => k === p || k.startsWith(p + '/'));
    function copy(args, move) {
      const [f, names] = flags(args);
      if (names.length !== 2) throw new Error('usage: ' + (move ? 'mv' : 'cp') + ' source destination');
      const from = path(names[0]);
      let to = path(names[1]);
      if (!fs.has(from)) throw new Error(names[0] + ': no such file or directory');
      if (isDir(from) && !move && !f.includes('r')) throw new Error('cp: use -r for folders');
      if (isDir(to)) to = resolve(to, baseName(from));
      if (to === from || to.startsWith(from + '/') || [HOME, '/home', '/'].includes(from) && move) throw new Error('cannot do that');
      if (!isDir(parent(to)) || fs.has(to) && isDir(to) !== isDir(from)) throw new Error(names[1] + ': bad destination');
      inside(from).forEach(k => { fs.set(to + k.slice(from.length), fs.get(k)); if (move) fs.delete(k); });
      save();
    }

    const commands = {
      help: ['list commands', () => Object.entries(commands).map(([n, c]) => n.padEnd(10) + c[0]).join('\n') + '\n\nAlso: pipes |, redirect > and >>, chain ; and &&, Tab completes, arrows recall.'],
      ls: ['list files  (-a -l)', args => {
        const [f, names] = flags(args), target = path(names[0]);
        if (!fs.has(target)) throw new Error('ls: no such file or directory');
        const items = (isDir(target) ? children(target) : [target]).filter(p => f.includes('a') || baseName(p)[0] !== '.');
        return items.map(p => (f.includes('l') ? (isDir(p) ? 'dir ' : 'file') + String(isDir(p) ? '-' : fs.get(p).length).padStart(7) + '  ' : '') + baseName(p) + (isDir(p) ? '/' : '')).join('\n');
      }],
      cd: ['change folder', a => { const to = path(a[0] || '~'); if (!isDir(to)) throw new Error('cd: ' + a[0] + ': not a directory'); cwd = to; }],
      pwd: ['show current folder', () => cwd],
      tree: ['show folder tree', a => path(a[0] || '.') + '\n' + tree(path(a[0] || '.'), '')],
      mkdir: ['make folder  (-p)', args => {
        const [f, names] = flags(args);
        names.forEach(n => {
          const full = path(n);
          if (f.includes('p')) full.split('/').slice(1).reduce((p, s) => { const next = p + '/' + s; if (!fs.has(next)) fs.set(next, null); else if (!isDir(next)) throw new Error('mkdir: ' + n + ': file exists'); return next; }, '');
          else if (fs.has(full) || !isDir(parent(full))) throw new Error('mkdir: cannot create ' + n);
          else fs.set(full, null);
        });
        save();
      }],
      touch: ['make empty file', a => a.forEach(n => { if (!fs.has(path(n))) write(path(n), ''); })],
      rm: ['delete  (-r for folders)', args => {
        const [f, names] = flags(args);
        names.forEach(n => {
          const full = path(n);
          if (!fs.has(full)) { if (!f.includes('f')) throw new Error('rm: ' + n + ': no such file'); return; }
          if (['/', '/home', HOME].includes(full)) throw new Error('rm: nice try');
          if (isDir(full) && !f.includes('r')) throw new Error('rm: ' + n + ': is a directory');
          inside(full).forEach(k => fs.delete(k));
        });
        save();
      }],
      cp: ['copy  (-r for folders)', a => copy(a, false)],
      mv: ['move or rename', a => copy(a, true)],
      cat: ['print files', (a, i) => text(a, i)],
      echo: ['print text', a => a.join(' ') + '\n'],
      head: ['first 10 lines', (a, i) => lines(text(a, i)).slice(0, 10).join('\n')],
      tail: ['last 10 lines', (a, i) => lines(text(a, i)).slice(-10).join('\n')],
      grep: ['find matching lines  (-i)', (args, i) => {
        const [f, [word, ...files]] = flags(args);
        if (word === undefined) throw new Error('usage: grep word [file]');
        const low = s => f.includes('i') ? s.toLowerCase() : s;
        return lines(text(files, i)).filter(l => low(l).includes(low(word))).join('\n');
      }],
      wc: ['count lines, words, characters', (a, i) => { const s = text(a, i); return [s ? lines(s).length : 0, s.split(/\s+/).filter(Boolean).length, s.length].join(' '); }],
      sort: ['sort lines', (a, i) => lines(text(a, i)).sort().join('\n')],
      find: ['search file names', a => inside(cwd).filter(p => baseName(p).includes(a[0] || '')).join('\n')],
      nano: ['edit a file', a => { const full = path(a[0] || 'new.txt'); if (!fs.has(full)) write(full, ''); if (isDir(full)) throw new Error('nano: is a directory'); openEditor(full); }],
      calc: ['maths, e.g. calc "2*(3+4)"', a => calc(a.join(''))],
      curl: ['fetch a URL (if the site allows it)', async a => {
        if (!a[0]) throw new Error('usage: curl url');
        if (!ONLINE) throw new Error('curl: network is off (see Settings)');
        try { return (await (await fetch(/^https?:/.test(a[0]) ? a[0] : 'https://' + a[0])).text()).slice(0, 5000); }
        catch { throw new Error('curl: the site refused or could not be reached'); }
      }],
      open: ['open an app, e.g. open snake', a => {
        const found = apps.find(x => x[0].toLowerCase() === (a[0] || '').toLowerCase());
        if (!found) throw new Error('apps: ' + apps.map(x => x[0].toLowerCase()).join(' '));
        found[2]();
      }],
      browser: ['open the browser', a => { openBrowser(a[0] || 'home'); }],
      pacman: ['-S, -R, -Q, -Ss, -Syu (simulated)', ([op, ...names]) => {
        const have = installed();
        if (op === '-Syu') return ':: Synchronizing package databases...\n there is nothing to do';
        if (op === '-Ss') return Object.keys(PACKAGES).filter(n => n.includes(names[0] || '')).map(n => 'extra/' + n + (have.includes(n) ? ' [installed]' : '')).join('\n');
        if (op === '-Q') return have.join('\n');
        if (op === '-S' || op === '-R' || op === '-Rs') return names.map(n => {
          if (!Object.hasOwn(PACKAGES, n)) throw new Error('error: target not found: ' + n);
          const list = installed().filter(x => x !== n);
          store.set('arch-packages', op === '-S' ? [...list, n] : list);
          return (op === '-S' ? 'installed ' : 'removed ') + n;
        }).join('\n');
        return 'usage: pacman -S name | -R name | -Q | -Ss | -Syu';
      }],
      sudo: ['run a command', (a, i) => a.length ? exec(a, i) : ''],
      neofetch: ['system info', () => ` .--------.   user@archlinux\n |  >_    |   OS: Arch Linux (web edition)\n |        |   Shell: web bash\n '--------'   Packages: ${installed().length}\n              Uptime: ${Math.floor((Date.now() - born) / 60000)} min`],
      history: ['past commands', () => past.join('\n')],
      date: ['date and time', () => new Date().toString()],
      whoami: ['user name', () => 'user'],
      uname: ['system name', () => 'Linux archlinux (simulated)'],
      clear: ['clear the screen', () => { out.innerHTML = ''; }]
    };

    async function exec([name, ...args], stdin) {
      if (Object.hasOwn(commands, name)) return await commands[name][1](args, stdin) || '';
      if (installed().includes(name)) return PACKAGES[name](args, stdin);
      throw new Error('bash: ' + name + ': command not found' + (Object.hasOwn(PACKAGES, name) ? ' (try: sudo pacman -S ' + name + ')' : ''));
    }
    async function run(line) {
      const tokens = (line.match(/"[^"]*"|'[^']*'|>>|&&|[|;>]|[^\s|;>&"']+|\S/g) || []);
      let words = [], piped = '', target = null, ok = true;
      const OPS = ['|', ';', '&&', '>', '>>'];
      for (let i = 0; i <= tokens.length; i++) {
        const t = tokens[i];
        if (t === '>' || t === '>>') {
          const file = tokens[++i];
          if (!file || OPS.includes(file)) return say('bash: syntax error');
          target = [file.replace(/^(["'])(.*)\1$/, '$2'), t === '>>'];
        } else if (t === undefined || OPS.includes(t)) {
          if (words.length) {
            try {
              let result = await exec(words, piped);
              if (target) { write(path(target[0]), result && !result.endsWith('\n') ? result + '\n' : result, target[1]); result = ''; }
              if (t === '|') piped = result;
              else { if (result) say(result.replace(/\n$/, '')); piped = ''; }
              ok = true;
            } catch (e) { say(e.message); ok = false; piped = ''; }
          }
          words = []; target = null;
          if (t === '&&' && !ok) return;
        } else words.push(t.replace(/^(["'])(.*)\1$/, '$2'));
      }
    }

    function complete() {
      const word = input.value.split(' ').pop(), first = !input.value.includes(' ');
      const slash = word.lastIndexOf('/') + 1, start = word.slice(slash);
      const names = first ? [...Object.keys(commands), ...installed()] : children(path(word.slice(0, slash) || '.')).map(p => baseName(p) + (isDir(p) ? '/' : ''));
      const hits = names.filter(n => n.startsWith(start));
      if (!hits.length) return;
      let common = hits[0];
      hits.forEach(h => { while (!h.startsWith(common)) common = common.slice(0, -1); });
      input.value += common.slice(start.length) + (hits.length === 1 && !common.endsWith('/') ? ' ' : '');
      if (hits.length > 1 && common === start) say(hits.join('  '));
    }

    input.autocapitalize = 'off';
    input.spellcheck = false;
    input.onkeydown = async e => {
      if (e.key === 'Enter') {
        const line = input.value;
        input.value = '';
        say(ps() + line);
        if (line.trim()) { past.push(line); store.set('arch-shell', past.slice(-100)); }
        at = past.length;
        await run(line);
        prompt.textContent = ps();
        term.scrollTop = term.scrollHeight;
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        at = Math.max(0, Math.min(past.length, at + (e.key === 'ArrowUp' ? -1 : 1)));
        input.value = past[at] || '';
      } else if (e.key === 'Tab') {
        e.preventDefault();
        complete();
      } else if (e.ctrlKey && e.key === 'l') {
        e.preventDefault();
        out.innerHTML = '';
      } else if (e.ctrlKey && e.key === 'c' && input.selectionStart === input.selectionEnd) {
        say(ps() + input.value + '^C');
        input.value = '';
      }
    };
    term.onclick = () => { if (!String(getSelection())) input.focus(); };
    prompt.textContent = ps();
    say('Type "help" to see commands.');
    setTimeout(() => input.focus(), 0);
  });
}
