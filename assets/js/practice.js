/* Practice page: short sets of real CCE questions with instant feedback. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = SS.esc, L = SS.LETTERS;
  var MOCK_ID = "cce-01";
  var all = [], secs = [], pickSec = "all", count = 10;
  var set = [], pos = 0, answers = [], widget = null;

  function show(id) {
    ["setup", "run", "done"].forEach(function (s) { $(s).classList.toggle("hidden", s !== id); });
    window.scrollTo({ top: 0 });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  SS.loadMock(MOCK_ID).then(function (mock) {
    all = SS.flatten(mock);
    secs = mock.sections.map(function (s) { return { key: s.key, name: s.name, n: s.questions.length }; });
    var fromUrl = new URLSearchParams(location.search).get("sec");
    if (fromUrl && secs.some(function (s) { return s.key === fromUrl; })) pickSec = fromUrl;
    renderSetup();
    $("loading").classList.add("hidden");
    $("setup-body").classList.remove("hidden");
  }).catch(function () {
    $("loading").textContent = "પ્રશ્નો લોડ ન થયા. ઇન્ટરનેટ તપાસી પેજ ફરી ખોલો.";
  });

  function renderSetup() {
    var opts = [{ key: "all", name: "બધા વિભાગ (મિશ્ર)", n: all.length }].concat(secs);
    // Reasoning first after "all": it carries 40% of the marks
    $("secs").innerHTML = opts.map(function (s) {
      return '<button type="button" class="chip" data-k="' + esc(s.key) + '" aria-pressed="' + (s.key === pickSec) + '">' +
        esc(s.name) + " <small>" + s.n + " પ્રશ્નો</small></button>";
    }).join("");
    Array.prototype.forEach.call($("secs").children, function (b) {
      b.onclick = function () {
        pickSec = b.dataset.k;
        Array.prototype.forEach.call($("secs").children, function (x) { x.setAttribute("aria-pressed", x === b); });
      };
    });
    var st = SS.load("ss_practice") || {}, tq = 0, tc = 0;
    Object.keys(st).forEach(function (k) { tq += st[k].q || 0; tc += st[k].c || 0; });
    $("pstats").textContent = tq ? "અત્યાર સુધી: " + tq + " પ્રશ્નો ઉકેલ્યા, " + Math.round(tc / tq * 100) + "% સાચા." : "";
  }

  Array.prototype.forEach.call($("counts").children, function (b) {
    b.onclick = function () {
      count = +b.dataset.n;
      Array.prototype.forEach.call($("counts").children, function (x) { x.setAttribute("aria-pressed", x === b); });
    };
  });

  function start() {
    var pool = all.filter(function (it) { return pickSec === "all" || it.sec.key === pickSec; });
    set = shuffle(pool.slice()).slice(0, Math.min(count, pool.length));
    pos = 0; answers = [];
    if (window.ssTrack) ssTrack("practice-start-" + pickSec, "પ્રેક્ટિસ શરૂ: " + pickSec);
    show("run");
    renderQ();
  }
  $("go").onclick = start;
  $("again").onclick = start;
  $("change").onclick = function () { renderSetup(); show("setup"); };
  $("quit").onclick = function () {
    if (!answers.length || confirmQuit()) { renderSetup(); show("setup"); }
  };
  function confirmQuit() {
    // Inline confirm: first click arms, second click leaves
    var b = $("quit");
    if (b.dataset.armed) { delete b.dataset.armed; b.textContent = "બંધ કરો"; return true; }
    b.dataset.armed = "1"; b.textContent = "ખાતરી? ફરી દબાવો";
    setTimeout(function () { delete b.dataset.armed; b.textContent = "બંધ કરો"; }, 3000);
    return false;
  }

  function renderQ() {
    var item = set[pos];
    $("counter").textContent = "પ્રશ્ન " + (pos + 1) + " / " + set.length;
    var c = answers.filter(function (a) { return a.ok; }).length;
    $("tally").textContent = answers.length ? "✓ " + c + "  ✗ " + (answers.length - c) : "";
    $("bar").style.width = (pos / set.length * 100) + "%";
    $("next").disabled = true;
    $("next").textContent = pos + 1 === set.length ? "પરિણામ જુઓ →" : "આગળ →";
    widget = SS.question($("q"), {
      item: item, lang: SS.load("ss_lang") || "gu",
      onAnswer: function (ok, picked) {
        answers.push({ item: item, ok: ok, picked: picked });
        $("next").disabled = false;
        $("next").focus({ preventScroll: true });
        // keep the explanation and the next button in view on small screens
        setTimeout(function () { $("next").scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 60);
        var c2 = answers.filter(function (a) { return a.ok; }).length;
        $("tally").textContent = "✓ " + c2 + "  ✗ " + (answers.length - c2);
      }
    });
  }
  $("next").onclick = function () {
    if (pos + 1 < set.length) { pos++; renderQ(); window.scrollTo({ top: 0 }); } else finish();
  };
  document.addEventListener("keydown", function (e) {
    if ($("run").classList.contains("hidden") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[1-4]$/.test(e.key) && widget && !widget.answered()) widget.pick(+e.key - 1);
    else if (e.key === "Enter" && !$("next").disabled && document.activeElement.tagName !== "A") { e.preventDefault(); $("next").click(); }
  });

  function finish() {
    var c = answers.filter(function (a) { return a.ok; }).length, n = answers.length, pct = Math.round(c / n * 100);
    var st = SS.load("ss_practice") || {}, k = pickSec;
    st[k] = st[k] || { q: 0, c: 0, sets: 0 };
    st[k].q += n; st[k].c += c; st[k].sets++; st[k].last = pct;
    SS.store("ss_practice", st);
    if (window.ssTrack) ssTrack("practice-done", "પ્રેક્ટિસ પૂરી");
    $("score").textContent = c + " / " + n;
    $("msg").textContent = pct >= 80 ? "ખૂબ સરસ! " + pct + "% સાચા. હવે પૂર્ણ મોક ટેસ્ટ આપો." :
      pct >= 50 ? pct + "% સાચા. સારું છે, નીચેની સમજૂતી વાંચી બીજો સેટ ઉકેલો." :
      pct + "% સાચા. ચિંતા નહીં, નીચે દરેક ભૂલની સમજૂતી વાંચો અને ફરી પ્રયાસ કરો.";
    var wrong = answers.filter(function (a) { return !a.ok; });
    $("rev-h").textContent = wrong.length ? "ખોટા જવાબોની સમીક્ષા (" + wrong.length + ")" : "બધા જવાબ સાચા! 🎉";
    $("review").innerHTML = wrong.map(function (a) {
      var q = a.item.q, v = q.gu || q.en;
      return "<details><summary>" + esc(v.t.slice(0, 110)) + (v.t.length > 110 ? "…" : "") + "</summary>" +
        '<p class="ans">તમારો જવાબ: <b style="color:var(--red)">' + L[a.picked] + ". " + esc(v.o[a.picked].t) + "</b><br>" +
        'સાચો જવાબ: <b style="color:var(--green)">' + SS.answerFor(q, q.gu ? "gu" : "en").map(function (k) { return L[k] + ". " + esc(v.o[k].t); }).join(", ") + "</b></p>" +
        (q.exp ? '<p class="ans"><b>સમજૂતી:</b> ' + esc(q.exp) + "</p>" : "") +
        '<p class="ans src">' + esc(a.item.sec.name) + (q.topic ? " • " + esc(q.topic) : "") + "</p></details>";
    }).join("");
    show("done");
  }
})();
