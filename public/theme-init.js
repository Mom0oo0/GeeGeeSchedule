// Applies the saved or system theme before first paint to avoid a light/dark flash.
// Kept as a tiny external file so the Content Security Policy needs no 'unsafe-inline'.
(function () {
  try {
    var saved = localStorage.getItem('geegee:theme');
    var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {
    // Storage unavailable: fall back to the light theme.
  }
})();
