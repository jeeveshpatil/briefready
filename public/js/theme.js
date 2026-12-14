// Runs before the page paints, so there is no flash of the wrong theme.
// Follows the device's light or dark setting until the person picks one, which
// is then remembered on this device.
(function () {
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem("briefready-theme"); } catch (e) { /* private mode */ }
  var prefersDark = false;
  try { prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { /* old browser */ }
  apply(saved === "light" || saved === "dark" ? saved : prefersDark ? "dark" : "light");

  function apply(theme) {
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#15171c" : "#f3f4f3");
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
