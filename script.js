// Theme: follow the system, remember a manual choice
const root = document.documentElement;
const saved = localStorage.getItem('theme');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const applyTheme = t => {
  root.setAttribute('data-theme', t);
  const btn = document.getElementById('theme');
  if (btn) btn.textContent = t === 'dark' ? '☀︎' : '☾';
};
applyTheme(saved || (systemDark.matches ? 'dark' : 'light'));
systemDark.addEventListener('change', e => { if (!localStorage.getItem('theme')) applyTheme(e.matches ? 'dark' : 'light'); });

document.addEventListener('DOMContentLoaded', () => {
  applyTheme(root.getAttribute('data-theme'));
  document.getElementById('theme').onclick = () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', next);
    applyTheme(next);
  };

  // Menu bar clock
  const clock = document.getElementById('clock');
  const tick = () => {
    clock.textContent = new Date().toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  };
  tick(); setInterval(tick, 10000);
  document.getElementById('year').textContent = new Date().getFullYear();

  // Window buttons: red closes, yellow minimizes, green expands back
  document.querySelectorAll('.window').forEach(win => {
    const [red, yellow, green] = win.querySelectorAll('.lights i');
    red.onclick = () => {
      win.classList.add('closing');
      win.addEventListener('animationend', () => { win.style.display = 'none'; restoreLater(win); }, { once: true });
    };
    yellow.onclick = () => win.classList.add('collapsed');
    green.onclick = () => win.classList.remove('collapsed');
  });

  // Reopen a closed window when its dock or menu link is used
  const closed = new Set();
  function restoreLater(win) { closed.add(win); }
  document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', () => {
    const target = document.querySelector(a.getAttribute('href'));
    closed.forEach(win => {
      if (win === target || win.contains(target) || target.id === 'top') {
        win.style.display = ''; win.classList.remove('closing', 'collapsed'); closed.delete(win);
      }
    });
  }));
});
