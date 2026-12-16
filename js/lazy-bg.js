/* Lazy background photos (speed).
   - data-bg="url"       → the background is set when the element comes within ~800 px of the screen
   - data-bg-late="url"  → set right after the page has finished loading (e.g. hero slides 2–4)
   Without JavaScript nothing breaks except those photos staying empty. */
(function () {
  function show(el, attr) {
    var u = el.getAttribute(attr);
    if (!u) return;
    // something (e.g. a tab click) already set a photo here: keep it
    if (el.style.backgroundImage) { el.removeAttribute(attr); return; }
    el.style.backgroundImage = "url('" + u + "')";
    el.removeAttribute(attr);
  }
  var lazy = document.querySelectorAll("[data-bg]");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { show(e.target, "data-bg"); io.unobserve(e.target); }
      });
    }, { rootMargin: "800px 0px" });
    lazy.forEach(function (el) { io.observe(el); });
  } else {
    lazy.forEach(function (el) { show(el, "data-bg"); });
  }
  window.addEventListener("load", function () {
    document.querySelectorAll("[data-bg-late]").forEach(function (el) { show(el, "data-bg-late"); });
  });
})();
