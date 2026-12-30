// Chạy trước khi vẽ trang để không bị nháy sáng khi đang để giao diện tối. Chưa chọn thì theo cài đặt của máy
(() => {
  const root = document.documentElement, sys = matchMedia('(prefers-color-scheme:dark)');
  const get = () => { try { return localStorage.getItem('theme'); } catch { return null; } };
  const apply = () => {
    const t = get() ?? (sys.matches ? 'dark' : 'light');
    root.dataset.theme = t;
    document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#14233c' : '#0f4fa8';
    document.getElementById('theme')?.setAttribute('aria-label', t === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
  };
  apply(); sys.addEventListener('change', apply); addEventListener('DOMContentLoaded', apply);
  addEventListener('click', (e) => {
    if (!e.target.closest('#theme')) return;
    try { localStorage.setItem('theme', root.dataset.theme === 'dark' ? 'light' : 'dark'); } catch { /* chặn lưu trữ thì bỏ qua */ }
    apply();
  });
})();
