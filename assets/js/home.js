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

  // ---- pack promo: buyers see a way back to their tests instead ----
  var promo = document.getElementById("home-pack"), pack = (window.PACKS || {}).cce5;
  if (promo && (!pack || !pack.sale)) promo.closest("section").classList.add("hidden");
  else if (promo) {
    promo.querySelector(".price b").textContent = "₹" + pack.price;
    if ((SS.load("ss_packs") || []).indexOf("cce5") >= 0) {
      promo.querySelector("h2").textContent = "તમારું પેક ખુલ્લું છે";
      promo.querySelector(".price").remove();
      var go = document.getElementById("home-pack-go");
      go.href = "mock-tests.html"; go.textContent = "મારા ટેસ્ટ જુઓ →";
      go.nextElementSibling.remove();
    } else document.getElementById("home-pack-go").onclick = function () { if (window.ssTrack) ssTrack("click-pack-home", "હોમ પરથી પેક ક્લિક"); };
  }

  // ---- question of the day ----
  var el = document.getElementById("daily");
  var live = (window.CATALOG || []).filter(function (m) { return m.live && !m.pack; });
  var mockId = live.length ? live[0].id : "cce-01";
  SS.loadMock(mockId).then(function (mock) {
    var all = SS.flatten(mock), N = all.length;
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
