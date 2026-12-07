// Runs before the page paints, so there is no flash of the wrong theme.
// A saved choice wins; otherwise the theme follows the computer's light or dark setting.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('wmg-theme'); } catch (error) { /* Private mode: follow the system. */ }
  var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : (dark ? 'dark' : 'light');
}());
