/* Local websites. To add one, add an entry: 'name.local': { '/': ['Tab title', `html`] }
   Links with data-go="address" open inside the browser. */
const NOTE = '<p class="banner">Unofficial local page made for this desktop. It is not the real website.</p>';
const archNav = '<nav><a data-go="archlinux.org">Home</a><a data-go="wiki.archlinux.org">Wiki</a><a data-go="archlinux.org/packages">Commands</a><a data-go="start.local">All local sites</a></nav>';

const SITES = {
  'archlinux.org': {
    '/': ['Arch (local)', NOTE + archNav + `<h1>Arch Linux</h1>
      <p>Arch is a lightweight, rolling-release Linux distribution that aims to keep things simple and leave the choices to you.</p>
      <h2>Why people use it</h2>
      <ul><li><b>Rolling release:</b> update continuously instead of reinstalling for new versions.</li>
      <li><b>pacman:</b> a fast package manager.</li>
      <li><b>AUR:</b> community-written build scripts for extra software.</li>
      <li><b>Minimal base:</b> you install only what you want.</li></ul>
      <p><a data-go="wiki.archlinux.org/install">Read the install overview</a></p>`],
    '/packages': ['pacman commands', NOTE + archNav + `<h1>pacman basics</h1>
      <table><tr><td><code>sudo pacman -Syu</code></td><td>Update the system</td></tr>
      <tr><td><code>sudo pacman -S name</code></td><td>Install a package</td></tr>
      <tr><td><code>sudo pacman -Rs name</code></td><td>Remove a package and unused dependencies</td></tr>
      <tr><td><code>pacman -Ss word</code></td><td>Search the repositories</td></tr>
      <tr><td><code>pacman -Qs word</code></td><td>Search installed packages</td></tr></table>`]
  },
  'wiki.archlinux.org': {
    '/': ['Wiki (local)', NOTE + archNav + `<h1>Mini wiki</h1>
      <ul><li><a data-go="wiki.archlinux.org/install">Install overview</a></li>
      <li><a data-go="archlinux.org/packages">pacman basics</a></li></ul>`],
    '/install': ['Install overview', NOTE + archNav + `<h1>Install overview</h1>
      <p>This is a short summary, not enough to install from. Follow the official installation guide for a real machine, since these steps can erase data.</p>
      <ol><li>Boot the install media and connect to the internet.</li>
      <li>Partition, format and mount the disk.</li>
      <li><code>pacstrap -K /mnt base linux linux-firmware</code></li>
      <li><code>genfstab -U /mnt &gt;&gt; /mnt/etc/fstab</code></li>
      <li><code>arch-chroot /mnt</code></li>
      <li>Set the time zone, locale, hostname and root password.</li>
      <li>Install a boot loader, then reboot.</li></ol>`]
  },
  'start.local': {
    '/': ['Local sites', `<h1>Local sites</h1><p>The viewers need the network turned on in Settings. Everything else works offline.</p>
      <ul><li><a data-go="archlinux.org">archlinux.org</a> (unofficial)</li>
      <li><a data-go="wiki.archlinux.org">wiki.archlinux.org</a> (unofficial)</li>
      <li><a data-go="youtube.com">YouTube viewer</a></li>
      <li><a data-go="tiktok.com">TikTok viewer</a></li>
      <li><a data-go="github.com">GitHub viewer</a></li>
      <li><a data-go="news.ycombinator.com">Hacker News viewer</a></li>
      <li><a data-go="blog.local">blog.local</a></li>
      <li><a data-go="game.local">game.local</a></li></ul>`]
  },
  'blog.local': {
    '/': ['My blog', `<h1>My blog</h1><h2>Hello world</h2><p>Edit <code>sites.js</code> to write your own posts here.</p>`]
  },
  'game.local': {
    '/': ['Clicker', `<h1>Package clicker</h1><p>Packages installed: <b class="score">0</b></p><button class="install">pacman -S more</button>`]
  }
};
