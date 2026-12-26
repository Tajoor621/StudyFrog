export function initTheme($) {
  const themeKey = 'studyfrog.appearance.v1';
  const themeOrder = ['system', 'light', 'dark'];
  function applyTheme(mode) {
    const next = themeOrder.includes(mode) ? mode : 'system';
    if (next === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', next);
    const label = next === 'system' ? 'Theme: System' : next === 'light' ? 'Theme: Light' : 'Theme: Dark';
    $('theme').textContent = label;
    $('theme').setAttribute('aria-label', `${label}. Activate to change the color theme.`);
    const dark = next === 'dark' || (next === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111c36' : '#e7eef8');
    try { localStorage.setItem(themeKey, next); } catch { /* ignore quota */ }
  }
  try { applyTheme(localStorage.getItem(themeKey) || 'system'); } catch { applyTheme('system'); }
  $('theme').onclick = () => {
    const current = document.documentElement.getAttribute('data-theme') || 'system';
    applyTheme(themeOrder[(themeOrder.indexOf(current) + 1) % themeOrder.length]);
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!document.documentElement.hasAttribute('data-theme')) applyTheme('system');
  });
}
