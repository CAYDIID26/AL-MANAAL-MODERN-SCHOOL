/* Theme picker: Light, Dark or Green. Runs in <head> so the page never flashes the
   wrong theme. The choice is kept per browser; with no choice the system setting
   decides between light and dark. */
(function () {
  var KEY = "sh-theme", root = document.documentElement;
  var MODES = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "green", label: "Green" }
  ];
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function systemDark() { return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); }
  function current() { return root.getAttribute("data-theme") || (systemDark() ? "dark" : "light"); }
  function valid(t) { return MODES.some(function (m) { return m.id === t; }); }
  function apply(t) { if (valid(t)) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme"); paint(); }

  var ICON = {
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    green: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.2-6.1 2.3-.5 4.4-1.6 5.8-3.4"/></svg>'
  };
  var CHECK = '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>';

  function paint() {
    var t = current(), m = MODES.filter(function (x) { return x.id === t; })[0] || MODES[0];
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      b.innerHTML = ICON[t] || ICON.light;
      b.setAttribute("aria-label", "Theme: " + m.label + ". Change theme");
      b.setAttribute("aria-haspopup", "menu");
      b.title = "Theme: " + m.label;
    });
  }

  var openMenu = null;
  function close() {
    if (!openMenu) return;
    var btn = openMenu.btn;
    openMenu.el.remove(); btn.setAttribute("aria-expanded", "false"); openMenu = null;
  }
  function open(btn) {
    close();
    var t = current(), el = document.createElement("div");
    el.className = "theme-menu"; el.setAttribute("role", "menu");
    el.innerHTML = '<div class="tm-h">Theme</div>' + MODES.map(function (m) {
      return '<button type="button" role="menuitemradio" aria-checked="' + (m.id === t) + '" data-mode="' + m.id + '"><span class="sw ' + m.id + '"></span>' + m.label + (m.id === t ? CHECK : "") + '</button>';
    }).join("");
    document.body.appendChild(el); btn.setAttribute("aria-expanded", "true");
    var r = btn.getBoundingClientRect(), w = el.offsetWidth;
    el.style.top = (r.bottom + 8) + "px";
    el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + "px";
    openMenu = { el: el, btn: btn };
    var first = el.querySelector('[aria-checked="true"]') || el.querySelector("button");
    if (first) first.focus();
  }
  window.setTheme = function (t) {
    try { localStorage.setItem(KEY, t); } catch (e) {}
    apply(t);
  };
  window.toggleTheme = function () {   // kept for older callers: steps through the three
    var i = MODES.findIndex(function (m) { return m.id === current(); });
    window.setTheme(MODES[(i + 1) % MODES.length].id);
  };
  window.paintThemeButtons = paint;

  document.addEventListener("click", function (e) {
    var pick = e.target.closest && e.target.closest(".theme-menu [data-mode]");
    if (pick) { e.preventDefault(); var btn = openMenu && openMenu.btn; window.setTheme(pick.dataset.mode); close(); if (btn) btn.focus(); return; }
    var b = e.target.closest && e.target.closest("[data-theme-toggle]");
    if (b) { e.preventDefault(); e.stopPropagation(); if (openMenu && openMenu.btn === b) close(); else open(b); return; }
    if (openMenu && !e.target.closest(".theme-menu")) close();
  }, true);
  window.addEventListener("resize", close);
  window.addEventListener("scroll", close, true);
  document.addEventListener("keydown", function (e) {
    if (!openMenu) return;
    if (e.key === "Escape") { var btn = openMenu.btn; close(); btn.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var items = Array.prototype.slice.call(openMenu.el.querySelectorAll("button"));
      var i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  });

  apply(saved());
  document.addEventListener("DOMContentLoaded", function () {
    paint();
    // Buttons are drawn and redrawn by the app: keep their icon in step.
    new MutationObserver(function () {
      if (document.querySelector("[data-theme-toggle]:empty")) paint();
    }).observe(document.body, { childList: true, subtree: true });
  });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { if (!saved()) paint(); });
})();
