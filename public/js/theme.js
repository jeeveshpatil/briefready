// Runs before the page paints, so there is no flash of the wrong theme.
// Follows the device setting until the person picks; their choice is remembered on this device.
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem("briefready-theme"); } catch (e) { /* private mode */ }
  // No saved choice: follow the device (dark unless it asks for light).
  var prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  apply(saved === "light" || saved === "dark" ? saved : prefersLight ? "light" : "dark");

  function apply(theme) {
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0f1530" : "#f3f5fa");
    var btn = document.getElementById("theme-toggle");
    if (btn) btn.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  }

  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("theme-toggle");
    if (!btn) return;
    apply(root.dataset.theme);
    btn.addEventListener("click", function () {
      var next = root.dataset.theme === "dark" ? "light" : "dark";
      root.classList.add("theme-swap");
      apply(next);
      try { localStorage.setItem("briefready-theme", next); } catch (e) { /* ignore */ }
      setTimeout(function () { root.classList.remove("theme-swap"); }, 400);
    });
  });
})();
