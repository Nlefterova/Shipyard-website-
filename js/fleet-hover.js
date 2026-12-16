/* Landing fleet cards — on hover, swipe left through the family's boat photos.
   Each card's <div class="fleet-card__media" data-family data-cover> is filled with
   a slide per photo: the cover first, then every boat in that family (its main photo).
   A cloned cover at the end makes the loop seamless (snap back invisibly). */
(function () {
  // light WebP copy of a photo (made by tools/build-images.py): "sm" = max 900 px, "md" = max 1920 px.
  // Floor plans and non-photos keep their original file.
  function wimg(f, s) {
    if (!f) return f;
    var q = String(f).split("?"), b = q[0];
    if (/-plan/.test(b) || !/\.(jpe?g|png)$/i.test(b)) return "assets/img/" + f;
    return "assets/img/" + s + "/" + b.replace(/\.(jpe?g|png)$/i, ".webp") + (q[1] ? "?" + q[1] : "");
  }

  if (typeof BOATS === 'undefined') return;
  var STEP = 1100; // ms between photos while hovered
  var EXCLUDE = { specialist: 1, egoist: 1 }; // no good photos yet — keep out of the gallery
  var ORDER = { trex: ['trex-44cr', 'trex-44fly', 'trex-40', 'trex-37'] }; // gallery order per family

  document.querySelectorAll('.fleet-card__media[data-family]').forEach(function (media) {
    var fam = media.dataset.family;
    var track = media.querySelector('.fleet-card__track');
    if (!track) return;

    // one photo per family boat, in the configured order, de-duplicated (no separate
    // cover — it duplicated a boat; the first boat is the resting frame)
    var famBoats = BOATS.filter(function (b) { return b.family === fam && !EXCLUDE[b.id]; });
    var ord = ORDER[fam];
    if (ord) famBoats.sort(function (a, b) {
      var ia = ord.indexOf(a.id); if (ia < 0) ia = 999;
      var ib = ord.indexOf(b.id); if (ib < 0) ib = 999;
      return ia - ib;
    });
    var photos = famBoats.map(function (b) { return wimg(b.img || b.cardImg, 'sm'); })
      .filter(function (p, i, a) { return p && p.indexOf('boat-ph') < 0 && a.indexOf(p) === i; });

    var base = photos.length;
    var seq = base > 1 ? photos.concat([photos[0]]) : photos; // clone cover for seamless loop
    // only the cover (first + its loop clone) loads with the page; the other boats'
    // photos load the first time someone hovers the card (speed)
    track.innerHTML = seq.map(function (p, k) {
      var now = (k === 0 || k === seq.length - 1);
      return now
        ? '<div class="fleet-card__slide" style="background-image:url(\'' + p + '\')"></div>'
        : '<div class="fleet-card__slide" data-slide-bg="' + p + '"></div>';
    }).join('');
    function loadSlides() {
      track.querySelectorAll('[data-slide-bg]').forEach(function (s) {
        s.style.backgroundImage = "url('" + s.getAttribute('data-slide-bg') + "')";
        s.removeAttribute('data-slide-bg');
      });
    }
    if (base < 2) return; // only the cover — nothing to cycle

    var i = 0, timer = null;
    function to(n, animate) {
      track.style.transition = animate ? '' : 'none';
      track.style.transform = 'translateX(-' + (n * 100) + '%)';
      if (!animate) { void track.offsetWidth; track.style.transition = ''; } // flush, restore
    }
    function next() { i++; to(i, true); }

    track.addEventListener('transitionend', function () {
      if (i === base) { i = 0; to(0, false); } // reached the cloned cover → snap back
    });
    media.addEventListener('mouseenter', function () {
      loadSlides();
      if (timer) return;
      next();
      timer = setInterval(next, STEP);
    });
    media.addEventListener('mouseleave', function () {
      clearInterval(timer); timer = null; i = 0; to(0, false);
    });
  });
})();
