// The language: the one picked here before, or else the browser's. Runs before the page is drawn, so nothing changes in view.
// The rest of the code reads <html data-lang> and listens for the event «idioma».
(() => {
  const root = document.documentElement, KEY = 'idioma';
  const kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const put = (lang) => {
    root.lang = root.dataset.lang = lang;
    for (const e of document.querySelectorAll('[data-solo]')) e.hidden = e.dataset.solo !== lang;
    const title = root.getAttribute('data-title-' + lang); if (title) document.title = title;
    const b = document.getElementById('idioma'); if (b) { b.textContent = lang === 'es' ? 'EN' : 'ES'; b.lang = lang === 'es' ? 'en' : 'es'; b.setAttribute('aria-label', lang === 'es' ? 'English' : 'Español'); }
  };
  const now = kept() || (/^es/i.test(navigator.language || '') ? 'es' : 'en');
  put(now === 'es' ? 'es' : 'en');
  document.addEventListener('DOMContentLoaded', () => {
    put(root.dataset.lang);
    document.getElementById('idioma')?.addEventListener('click', () => {
      const next = root.dataset.lang === 'es' ? 'en' : 'es';
      try { localStorage.setItem(KEY, next); } catch { /* it lasts while the page is open */ }
      put(next); dispatchEvent(new Event('idioma'));
    });
  });
})();
