/* تمرير أفقي بالماوس — أمر أحمد 2026-12-23:
   كمبيوتره لا يلمس، فصف «وصول سريع» وأمثاله كان مختفيًا بلا وسيلة تمرير.
   ١) عجلة الماوس فوق أي صف أفقي تمرّره يمينًا ويسارًا.
   ٢) السحب بالماوس يمرّر، والنقرة بعد سحب حقيقي لا تُفعّل العنصر.
   ٣) أسهم واضحة على صفوف «وصول سريع» في الشاشات ذات الماوس.
   الجوال باللمس كما هو دون أي تغيير. */
(function () {
  "use strict";
  var RAIL = ".quick-rail,.sub-plans-row,.ss-books,.ss-authors,.bp-state-row,.search-chips-scroll,.search-filter-row,.data-table-wrap,.table-wrap";

  function scrollerOf(el) {
    var node = el && el.closest ? el.closest(RAIL) : null;
    if (!node) return null;
    return node.scrollWidth > node.clientWidth + 4 ? node : null;
  }
  function isRtl(el) { return getComputedStyle(el).direction === "rtl"; }
  /* أقصى إزاحة: في RTL سالبة في كروم، موجبة في فايرفوكس — نقيسها من العنصر نفسه */
  function maxShift(el) { return el.scrollWidth - el.clientWidth; }
  function atStart(el) { return Math.abs(el.scrollLeft) < 4; }
  function atEnd(el) { return Math.abs(el.scrollLeft) > maxShift(el) - 4; }
  function step(el, dir) {
    /* dir: +1 نحو بقية العناصر، -1 عودة للبداية */
    var amount = Math.max(240, Math.round(el.clientWidth * 0.8));
    var left = (isRtl(el) ? -dir : dir) * amount;
    el.scrollBy({ left: left, behavior: "smooth" });
  }

  /* ١) عجلة الماوس */
  document.addEventListener("wheel", function (e) {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    var el = scrollerOf(e.target);
    if (!el) return;
    var forward = e.deltaY > 0;
    if ((forward && atEnd(el)) || (!forward && atStart(el))) return; /* دع الصفحة تمرّر */
    e.preventDefault();
    var delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    el.scrollBy({ left: isRtl(el) ? -delta : delta });
  }, { passive: false });

  /* ٢) السحب بالماوس */
  var drag = null;
  document.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    var el = scrollerOf(e.target);
    if (!el) return;
    drag = { el: el, x: e.clientX, left: el.scrollLeft, moved: false };
  });
  document.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    drag.moved = true;
    drag.el.classList.add("hscroll-dragging");
    drag.el.scrollLeft = drag.left - dx;
    e.preventDefault();
  });
  function endDrag() {
    if (!drag) return;
    var wasMoved = drag.moved, el = drag.el;
    drag = null;
    el.classList.remove("hscroll-dragging");
    if (wasMoved) {
      var swallow = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(function () { document.removeEventListener("click", swallow, { capture: true }); }, 350);
    }
  }
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  document.addEventListener("dragstart", function (e) {
    if (scrollerOf(e.target)) e.preventDefault();
  });

  /* ٣) أسهم «وصول سريع» */
  var CHEV = {
    prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>'
  };
  function syncArrows(wrap, rail) {
    wrap.classList.toggle("can-scroll", rail.scrollWidth > rail.clientWidth + 4);
    var prev = wrap.querySelector(".hscroll-btn.is-prev");
    var next = wrap.querySelector(".hscroll-btn.is-next");
    if (prev) prev.disabled = atStart(rail);
    if (next) next.disabled = atEnd(rail);
  }
  function enhance(rail) {
    if (rail.dataset.hscrollReady || !rail.parentNode) return;
    rail.dataset.hscrollReady = "1";
    var wrap = document.createElement("div");
    wrap.className = "hscroll-wrap";
    rail.parentNode.insertBefore(wrap, rail);
    wrap.appendChild(rail);
    [["is-prev", "السابق", -1], ["is-next", "التالي", 1]].forEach(function (cfg) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hscroll-btn " + cfg[0];
      btn.setAttribute("aria-label", cfg[1]);
      btn.title = cfg[1];
      btn.innerHTML = cfg[0] === "is-prev" ? CHEV.prev : CHEV.next;
      btn.addEventListener("click", function () { step(rail, cfg[2]); });
      wrap.appendChild(btn);
    });
    rail.addEventListener("scroll", function () { syncArrows(wrap, rail); }, { passive: true });
    requestAnimationFrame(function () { syncArrows(wrap, rail); });
    setTimeout(function () { syncArrows(wrap, rail); }, 400);
  }
  function scan() { document.querySelectorAll(".quick-rail").forEach(enhance); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", function () {
    document.querySelectorAll(".hscroll-wrap").forEach(function (w) {
      var rail = w.querySelector(".quick-rail");
      if (rail) syncArrows(w, rail);
    });
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
})();
