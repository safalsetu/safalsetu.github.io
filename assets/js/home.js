/* Home page: question of the day and the visitor's own progress. */
(function () {
  "use strict";
  var esc = SS.esc;

  // ---- progress strip (only when this browser has history) ----
  var hist = SS.load("ss_history") || {}, prac = SS.load("ss_practice") || {};
  // best = highest percentage (score / max): mocks of different exams have different totals (150, 200)
  var tests = 0, best = null, bestMax = 0, bestPct = -Infinity, bestId = "";
  Object.keys(hist).forEach(function (id) {
    (hist[id] || []).forEach(function (h) {
      tests++;
      var sc = +h.score, mx = +h.max;
      if (!isFinite(sc) || !(mx > 0)) return;
      if (sc / mx > bestPct) { bestPct = sc / mx; best = sc; bestMax = mx; bestId = id; }
    });
  });
  var bestName = "";
  if (bestId) {
    var row = (window.CATALOG || []).filter(function (m) { return m.id === bestId; })[0];
    bestName = row ? row.title : bestId;
  }
  var pq = 0, pc = 0;
  Object.keys(prac).forEach(function (k) { pq += prac[k].q || 0; pc += prac[k].c || 0; });
  if (tests || pq) {
    var box = document.getElementById("mine");
    box.innerHTML = "<div><span class=\"num\">" + tests + "</span><small>મોક ટેસ્ટ આપ્યા</small></div>" +
      (best !== null ? "<div><span class=\"num\">" + esc(Math.round(best * 100) / 100) + "<span style=\"font-size:18px\">/" + esc(bestMax) + "</span></span><small>શ્રેષ્ઠ સ્કોર (" + Math.round(bestPct * 100) + "%) • " + esc(bestName) + "</small></div>" : "") +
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
  // data/daily.json: ~60 short questions without figures, taken only from the free mocks (data/<exam>-01.js),
  // so the card stays about one screen tall on a phone and the page does not load a whole 200 KB paper
  var el = document.getElementById("daily");
  var day = Math.floor((Date.now() + 5.5 * 36e5) / 864e5); // IST calendar day
  var key = "ss_daily_" + day;
  // the answer of each day is kept for a week, older keys are removed
  try {
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i), m = /^ss_daily_(\d+)$/.exec(k || "");
      if (m && +m[1] < day - 7) localStorage.removeItem(k);
    }
  } catch (e) { /* storage blocked */ }
  fetch("data/daily.json").then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }).then(function (data) {
    var all = (data.items || []).map(function (x) {
      var q = x.q;
      // Gujarati-only papers (LRD/PSI/GPSSB): no language switch (SS.question shows it only when q.gu is set)
      if (q.gu && !q.en) { q = JSON.parse(JSON.stringify(q)); q.en = q.gu; delete q.gu; }
      return { id: x.id, q: q, sec: { name: x.s }, mock: x.m };
    });
    var N = all.length;
    if (!N) throw new Error("no questions");
    // Step through the list with a stride coprime to N, so every question comes once before any repeats
    var stride = 37; while (gcd(stride, N) !== 1) stride++;
    var offset = 0;
    function idx() { return ((day + offset) * stride) % N; }

    function show() {
      var item = all[idx()];
      var saved = offset ? null : SS.load(key);
      if (saved && (saved.id !== item.id || saved.k == null)) saved = null;
      var lang = (saved && saved.lang) || SS.load("ss_lang") || "gu";
      var wrap = document.createElement("div");
      el.innerHTML = "";
      el.appendChild(wrap);
      var foot = document.createElement("div");
      foot.className = "qfoot";
      var restoring = false;
      var widget = SS.question(wrap, {
        item: item, lang: lang, label: offset ? "વધારાનો પ્રશ્ન" : "આજનો પ્રશ્ન",
        onAnswer: function (ok, picked) {
          foot.classList.remove("hidden");
          if (restoring) return;
          if (!offset) SS.store(key, { ok: ok, k: picked, id: item.id, lang: SS.load("ss_lang") || lang });
          if (window.ssTrack) ssTrack("daily-answer", "આજનો પ્રશ્ન: જવાબ");
          setTimeout(function () { foot.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 60);
        }
      });
      var text = "આજનો પ્રશ્ન (સફળ સેતુ): " + (item.q.gu || item.q.en).t.slice(0, 140) + "… જવાબ આપો: " + location.origin + location.pathname + "#today";
      foot.innerHTML = '<button type="button" class="btn teal sm" id="next-q">બીજો પ્રશ્ન →</button>' +
        '<a class="btn line sm" href="practice.html">10 પ્રશ્નની પ્રેક્ટિસ</a><span class="sp"></span>' +
        '<a class="btn line sm" target="_blank" rel="noopener" href="' + esc(SS.waLink(text)) + '">WhatsApp પર મોકલો</a>';
      foot.classList.add("hidden");
      el.appendChild(foot);
      // answered earlier today (this browser): show the same answer, verdict and explanation again
      if (saved) { restoring = true; widget.pick(saved.k); restoring = false; }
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
