/* ============================================================================
   CloudDrive — Dark Mode Toggle & PWA Service Worker Registration
   Loaded on every page via /assets/js/vfx.js
   ============================================================================ */
(function () {
  // 1. Apply saved theme immediately to prevent flash
  const saved = localStorage.getItem('cd_theme');
  if (saved === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.classList.add('dark');
  }

  // 2. Inject manifest link if missing
  if (!document.querySelector('link[rel="manifest"]')) {
    const ml = document.createElement('link');
    ml.rel = 'manifest';
    ml.href = '/manifest.json';
    document.head.appendChild(ml);
  }
  if (!document.querySelector('meta[name="theme-color"]')) {
    const tc = document.createElement('meta');
    tc.name = 'theme-color';
    tc.content = '#2563EB';
    document.head.appendChild(tc);
  }

  // 3. Register PWA Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }

  // 4. Floating Dark Mode & Install App controls
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstall = e;
    const btn = document.getElementById('nm-install-btn');
    if (btn) btn.style.display = 'inline-flex';
  });

  function mountControls() {
    if (!document.body || document.getElementById('nm-floating-controls')) return;
    const wrap = document.createElement('div');
    wrap.id = 'nm-floating-controls';

    const themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.id = 'nm-theme-btn';
    themeBtn.className = 'nm-pill-btn';
    const syncIcon = () => {
      const dark = document.documentElement.classList.contains('dark');
      themeBtn.innerHTML = dark
        ? '<i class="fa-solid fa-sun"></i><span>Light</span>'
        : '<i class="fa-solid fa-moon"></i><span>Dark</span>';
    };
    syncIcon();
    themeBtn.addEventListener('click', function () {
      const isDark = document.documentElement.classList.toggle('dark');
      localStorage.setItem('cd_theme', isDark ? 'dark' : 'light');
      syncIcon();
    });
    wrap.appendChild(themeBtn);

    const installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.id = 'nm-install-btn';
    installBtn.className = 'nm-pill-btn';
    installBtn.style.display = deferredInstall ? 'inline-flex' : 'none';
    installBtn.innerHTML = '<i class="fa-solid fa-download"></i><span>Install App</span>';
    installBtn.addEventListener('click', async function () {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      await deferredInstall.userChoice.catch(function () {});
      deferredInstall = null;
      installBtn.style.display = 'none';
    });
    wrap.appendChild(installBtn);

    document.body.appendChild(wrap);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountControls);
  } else {
    mountControls();
  }
})();
