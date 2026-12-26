/* Home page: question of the day and the visitor's own progress. */
(function () {
  "use strict";
  var esc = SS.esc;

  // ---- progress strip (only when this browser has history) ----
  var hist = SS.load("ss_history") || {}, prac = SS.load("ss_practice") || {};
  var tests = 0, best = null, bestMax = 0;
  Object.keys(hist).forEach(function (id) {
    (hist[id] || []).forEach(function (h) {
      tests++;
      if (best === null || +h.score > best) { best = +h.score; bestMax = h.max; }
    });
  });
  var pq = 0, pc = 0;
  Object.keys(prac).forEach(function (k) { pq += prac[k].q || 0; pc += prac[k].c || 0; });
  if (tests || pq) {
    var box = document.getElementById("mine");
    box.innerHTML = "<div><span class=\"num\">" + tests + "</span><small>મોક ટેસ્ટ આપ્યા</small></div>" +
      (best !== null ? "<div><span class=\"num\">" + esc(best) + "<span style=\"font-size:18px\">/" + esc(bestMax) + "</span></span><small>શ્રેષ્ઠ સ્કોર</small></div>" : "") +
      (pq ? "<div><span class=\"num\">" + Math.round(pc / pq * 100) + "%</span><small>પ્રેક્ટિસમાં ચોકસાઈ (" + pq + " પ્રશ્નો)</small></div>" : "") +
      "<a class=\"btn line sm\" href=\"mock-tests.html#history\">મારી પ્રગતિ</a>";
    box.classList.remove("hidden");
  }

  // ---- packs: prices from catalog.js; a pack this browser owns links back to its tests ----
  var PK = window.PACKS || {}, owned = SS.load("ss_packs") || [];
  Array.prototype.forEach.call(document.querySelectorAll("[data-pack]"), function (el) {
    var id = el.getAttribute("data-pack"), p = PK[id];
    if (!p || !p.sale) { if (el.classList.contains("packmini")) el.classList.add("hidden"); var b0 = el.querySelector(".packbtn"); if (b0) b0.remove(); return; }
    var mine = owned.indexOf(id) >= 0;
    var price = el.querySelector(".price"), btn = el.querySelector(".packbtn");
    if (price) price.textContent = mine ? "ખરીદેલું ✓" : "₹" + p.price;
    if (btn) btn.textContent = mine ? "મારા પેકના ટેસ્ટ →" : "₹" + p.price + " પેક • " + p.mocks + " મોક";
    if (mine) {
      if (btn) btn.href = "mock-tests.html";
      if (el.classList.contains("packmini")) { el.href = "mock-tests.html"; var go = el.querySelector(".go"); if (go) go.textContent = "મારા ટેસ્ટ જુઓ →"; }
    } else el.addEventListener("click", function (e) {
      if (window.ssTrack && e.target.closest("a[href$='pack.html']")) ssTrack("click-pack-home-" + id, "હોમ પરથી પેક ક્લિક: " + id);
    });
  });

  // ---- question of the day ----
  var el = document.getElementById("daily");
  var live = (window.CATALOG || []).filter(function (m) { return m.live && !m.pack; });
  var mockId = live.length ? live[0].id : "cce-01";
  SS.loadMock(mockId).then(function (mock) {
    // Home shows only short questions without figures, so the card stays about one screen tall on a phone
    var every = SS.flatten(mock);
    var all = every.filter(function (it) {
      var v = it.q.gu || it.q.en, len = (v.t || "").length;
      (v.o || []).forEach(function (o) { len += (o.t || "").length; });
      return len <= 260 && !(v.i && v.i.length) && !(v.o || []).some(function (o) { return o.i && o.i.length; });
    });
    if (all.length < 30) all = every;
    var N = all.length;
    var now = new Date();
    var day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);
    // Step through the paper with a stride coprime to N, so every question comes once before any repeats
    var stride = 37; while (gcd(stride, N) !== 1) stride++;
    var offset = 0;
    var key = "ss_daily_" + day;
    function idx() { return ((day + offset) * stride) % N; }

    function show() {
      var item = all[idx()];
      var lang = SS.load("ss_lang") || "gu";
      var wrap = document.createElement("div");
      el.innerHTML = "";
      el.appendChild(wrap);
      var foot = document.createElement("div");
      foot.className = "qfoot";
      SS.question(wrap, {
        item: item, lang: lang, label: offset ? "વધારાનો પ્રશ્ન" : "આજનો પ્રશ્ન",
        onAnswer: function (ok) {
          if (!offset) SS.store(key, { ok: ok });
          if (window.ssTrack) ssTrack("daily-answer", "આજનો પ્રશ્ન: જવાબ");
          foot.classList.remove("hidden");
          setTimeout(function () { foot.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 60);
        }
      });
      var text = "આજનો પ્રશ્ન (સફળ સેતુ): " + (item.q.gu || item.q.en).t.slice(0, 140) + "… જવાબ આપો: " + location.origin + location.pathname + "#today";
      foot.innerHTML = '<button type="button" class="btn teal sm" id="next-q">બીજો પ્રશ્ન →</button>' +
        '<a class="btn line sm" href="practice.html">10 પ્રશ્નની પ્રેક્ટિસ</a><span class="sp"></span>' +
        '<a class="btn line sm" target="_blank" rel="noopener" href="' + esc(SS.waLink(text)) + '">WhatsApp પર મોકલો</a>';
      foot.classList.add("hidden");
      el.appendChild(foot);
      document.getElementById("next-q").addEventListener("click", function () {
        offset++; show();
        el.scrollIntoView({ block: "start", behavior: "smooth" });
      });
    }
    show();
  }).catch(function () {
    el.innerHTML = "<p>પ્રશ્ન લોડ ન થયો. ઇન્ટરનેટ ચાલુ છે કે નહીં તે તપાસી પેજ ફરી ખોલો.</p>";
  });

  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
})();
