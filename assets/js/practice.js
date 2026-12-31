/* Practice page: topic-wise sets of real CCE questions with instant feedback.
   Questions come from data/bank/ (tools/build_bank.py): index.js lists sections and topics, each topic is
   split into small files so a set loads only what it needs. Mistakes are kept in ss_wrong on this device. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = SS.esc, L = SS.LETTERS;
  // English text inside the Gujarati page gets lang="en" (screen readers, hyphenation)
  function la(s) { s = String(s || ""); return /[A-Za-z]/.test(s) && !/[\u0A80-\u0AFF]/.test(s) ? ' lang="en"' : ""; }
  function txt(s) { return "<span" + la(s) + ">" + esc(s) + "</span>"; }
  var MOCK_ID = "cce-01", BANK = window.SS_BANK || [];
  var WEIGHT = { English: 1, Gujarati: 1, "General Awareness and Current Affairs": 2, "Quantitative Aptitude": 2, Reasoning: 4 }; // share of the CCE paper
  var pickSec = "all", pickTopic = "all", count = 10, mode = "bank", files = {}, busy = false;
  var set = [], pos = 0, answers = [], widget = null;

  function show(id) {
    ["setup", "run", "done"].forEach(function (s) { $(s).classList.toggle("hidden", s !== id); });
    window.scrollTo({ top: 0 });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function secOf(key) { return BANK.filter(function (x) { return x.key === key; })[0]; }
  function total() { return BANK.reduce(function (n, x) { return n + x.n; }, 0); }
  function wrongList() { return SS.load("ss_wrong") || []; }

  (function init() {
    if (!BANK.length) { $("loading").textContent = "પ્રશ્નો લોડ ન થયા. ઇન્ટરનેટ તપાસી પેજ ફરી ખોલો."; return; }
    var url = new URLSearchParams(location.search), s = secOf(url.get("sec"));
    if (s) {
      pickSec = s.key;
      if (s.topics.some(function (t) { return t.id === url.get("topic"); })) pickTopic = url.get("topic");
    }
    renderSetup();
    $("loading").classList.add("hidden");
    $("setup-body").classList.remove("hidden");
  })();

  function chip(key, name, n, on) {
    return '<button type="button" class="chip" data-k="' + esc(key) + '" aria-pressed="' + on + '">' + esc(name) + " <small>" + n.toLocaleString("en-IN") + "</small></button>";
  }
  function pressed(box, fn) {
    Array.prototype.forEach.call(box.children, function (b) {
      b.onclick = function () {
        Array.prototype.forEach.call(box.children, function (x) { x.setAttribute("aria-pressed", x === b); });
        fn(b.dataset.k);
      };
    });
  }
  function renderSetup() {
    $("secs").innerHTML = chip("all", "બધા વિભાગ (મિશ્ર)", total(), pickSec === "all") +
      BANK.map(function (s) { return chip(s.key, s.name, s.n, s.key === pickSec); }).join("");
    pressed($("secs"), function (k) { pickSec = k; pickTopic = "all"; renderTopics(); });
    renderTopics();
    var w = wrongList().length;
    $("notebook").classList.toggle("hidden", !w);
    $("nb-n").textContent = w;
    var st = SS.load("ss_practice") || {}, tq = 0, tc = 0;
    Object.keys(st).forEach(function (k) { tq += st[k].q || 0; tc += st[k].c || 0; });
    $("pstats").textContent = tq ? "અત્યાર સુધી: " + tq + " પ્રશ્નો ઉકેલ્યા, " + Math.round(tc / tq * 100) + "% સાચા." : "";
  }
  function renderTopics() {
    var s = secOf(pickSec);
    $("topic-box").classList.toggle("hidden", !s);
    if (!s) return;
    // biggest topics first; the catch-all "other" topic last
    var list = s.topics.slice().sort(function (a, b) { return /-other$/.test(a.id) - /-other$/.test(b.id) || b.n - a.n; });
    $("topics").innerHTML = chip("all", "બધા ટૉપિક", s.n, pickTopic === "all") +
      list.map(function (t) { return chip(t.id, t.name, t.n, t.id === pickTopic); }).join("");
    pressed($("topics"), function (k) { pickTopic = k; });
  }

  // ---------- questions ----------
  function loadFile(sec, t, k) {
    var name = t.id + "-" + k;
    if (files[name]) return Promise.resolve(files[name]);
    return fetch("data/bank/" + name + ".json").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (rows) {
      return (files[name] = rows.map(function (q) { q.topic = t.name; return { id: q.id, q: q, sec: { key: sec.key, name: sec.name }, mock: "bank" }; }));
    });
  }
  // n questions of one section or topic: unseen ones first, from as few files as possible
  function draw(sec, topic, n) {
    var seen = {}, refs = [];
    (SS.load("ss_seen") || []).forEach(function (id) { seen[id] = 1; });
    sec.topics.forEach(function (t) {
      if (topic !== "all" && t.id !== topic) return;
      for (var k = 0; k < t.files; k++) refs.push([t, k]);
    });
    shuffle(refs);
    var got = [], tries = 0;
    function more() {
      var part = refs.splice(0, topic === "all" ? 4 : 1);   // several topics in a mixed set
      return Promise.all(part.map(function (r) { return loadFile(sec, r[0], r[1]); })).then(function (lists) {
        lists.forEach(function (l) { got = got.concat(l); });
        var fresh = got.filter(function (it) { return !seen[it.id]; });
        if (fresh.length < n && refs.length && ++tries < 4) return more();
        return shuffle(fresh).concat(shuffle(got.filter(function (it) { return seen[it.id]; }))).slice(0, n);
      });
    }
    return more();
  }
  function drawSet() {
    if (pickSec !== "all") return draw(secOf(pickSec), pickTopic, count);
    return Promise.all(BANK.map(function (s) { return draw(s, "all", (WEIGHT[s.key] || 1) * count / 10); }))
      .then(function (lists) { return shuffle([].concat.apply([], lists)); });
  }
  // ss_wrong rows of mock questions are {id, m: mock id, n: question number}: each row is looked up in its own
  // mock (an LRD mistake must show the LRD question, not CCE question n). Older rows without m are CCE paper 1.
  function mockOf(x) { return x.m || (/^(.+)-\d+$/.exec(x.id || "") || [])[1] || MOCK_ID; }
  function drawWrong() {
    var list = shuffle(wrongList()).slice(0, count), ids = {};
    list.forEach(function (x) { if (!x.q) ids[mockOf(x)] = 1; });
    var mocks = {};
    return Promise.all(Object.keys(ids).map(function (m) {
      return SS.loadMock(m).then(function (mock) {
        var byN = mocks[m] = {}, one = mock.langs && mock.langs.length === 1;
        SS.flatten(mock).forEach(function (it) {
          // Gujarati-only papers (LRD/PSI/GPSSB): no language switch, same as the home page
          if (one && it.q.gu) { var q = JSON.parse(JSON.stringify(it.q)); q.en = q.gu; if (q.ag) q.a = q.ag; delete q.gu; delete q.ag; it = { q: q, si: it.si, sec: it.sec, mock: it.mock }; }
          byN[it.q.n] = it;
        });
      }, function (e) { console.warn("practice: mock " + m, e); });   // a missing mock skips only its own rows
    })).then(function () {
      return list.map(function (x) {
        if (x.q) return { id: x.id, q: x.q, sec: x.sec, mock: "bank" };
        var m = mockOf(x), it = mocks[m] && mocks[m][x.n];
        return it && { id: x.id, q: it.q, sec: it.sec, mock: m };
      }).filter(Boolean);
    });
  }
  // Mock 1 is paper 1, so p1q17 and cce-01-17 are the same question
  function wrongId(id) { return id.replace(/^p1q/, MOCK_ID + "-"); }
  function remember(item, ok) {
    var seen = (SS.load("ss_seen") || []).filter(function (x) { return x !== item.id; });
    if (item.mock === "bank") { seen.push(item.id); SS.store("ss_seen", seen.slice(-3000)); }
    var id = wrongId(item.id), list = wrongList().filter(function (x) { return x.id !== id; });
    // a mock question keeps its own mock id (lrd-01, psi-01, gpssb-01 ...); a bank question of paper 1 is cce-01
    var m = item.mock && item.mock !== "bank" ? item.mock : MOCK_ID;
    if (!ok) list.push(item.mock === "bank" && id === item.id ? { id: id, q: item.q, sec: { key: item.sec.key, name: item.sec.name }, t: Date.now() }
      : { id: id, m: m, n: +id.split("-").pop(), t: Date.now() });
    SS.store("ss_wrong", list.slice(-300));
  }

  Array.prototype.forEach.call($("counts").children, function (b) {
    b.onclick = function () {
      count = +b.dataset.n;
      Array.prototype.forEach.call($("counts").children, function (x) { x.setAttribute("aria-pressed", x === b); });
    };
  });

  function start() {
    if (busy) return;
    busy = true;
    $("go").disabled = $("again").disabled = true;
    (mode === "wrong" ? drawWrong() : drawSet()).then(function (items) {
      if (!items.length) { renderSetup(); show("setup"); return; }
      set = items; pos = 0; answers = [];
      if (window.ssTrack) ssTrack("practice-start-" + (mode === "wrong" ? "mistakes" : pickTopic !== "all" ? pickTopic : pickSec), "પ્રેક્ટિસ શરૂ");
      show("run");
      renderQ();
    }).catch(function (e) {
      console.warn("practice", e);
      SS.toast("પ્રશ્નો લોડ ન થયા. ઇન્ટરનેટ તપાસી ફરી પ્રયાસ કરો.");
    }).then(function () { busy = false; $("go").disabled = $("again").disabled = false; });
  }
  $("go").onclick = function () { mode = "bank"; start(); };
  $("nb-go").onclick = function () { mode = "wrong"; start(); };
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
        answers.push({ item: item, ok: ok, picked: picked, lang: SS.load("ss_lang") || "gu" });
        remember(item, ok);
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
    var st = SS.load("ss_practice") || {}, k = mode === "wrong" ? "all" : pickSec;
    st[k] = st[k] || { q: 0, c: 0, sets: 0 };
    st[k].q += n; st[k].c += c; st[k].sets++; st[k].last = pct;
    SS.store("ss_practice", st);
    if (window.ssTrack) ssTrack("practice-done", "પ્રેક્ટિસ પૂરી");
    $("score").textContent = c + " / " + n;
    var left = wrongList().length;
    $("again").textContent = mode === "wrong" ? "બાકીની ભૂલો (" + left + ") →" : "નવો સેટ →";
    $("again").classList.toggle("hidden", mode === "wrong" && !left);
    $("msg").textContent = pct >= 80 ? "ખૂબ સરસ! " + pct + "% સાચા. હવે પૂર્ણ મોક ટેસ્ટ આપો." :
      pct >= 50 ? pct + "% સાચા. સારું છે, નીચેની ભૂલો જોઈ બીજો સેટ ઉકેલો." :
      pct + "% સાચા. ચિંતા નહીં, નીચે દરેક ભૂલ અને સાચો જવાબ જોઈ ફરી પ્રયાસ કરો.";
    var wrong = answers.filter(function (a) { return !a.ok; });
    $("rev-h").textContent = wrong.length ? "ખોટા જવાબોની સમીક્ષા (" + wrong.length + ")" : "બધા જવાબ સાચા! 🎉";
    $("review").innerHTML = wrong.map(function (a) {
      var q = a.item.q, gu = a.lang === "gu" && q.gu, v = gu || q.en;
      return "<details><summary" + la(v.t) + ">" + esc(v.t.slice(0, 110)) + (v.t.length > 110 ? "…" : "") + "</summary>" +
        '<p class="ans">તમારો જવાબ: <b style="color:var(--red)">' + L[a.picked] + ". " + txt(v.o[a.picked].t) + "</b><br>" +
        'સાચો જવાબ: <b style="color:var(--green)">' + SS.answerFor(q, gu ? "gu" : "en").map(function (k) { return L[k] + ". " + txt(v.o[k].t); }).join(", ") + "</b></p>" +
        (q.exp ? '<p class="ans"><b>સમજૂતી:</b> ' + esc(q.exp) + "</p>" : "") +
        '<p class="ans src">' + esc(a.item.sec.name) + (q.topic ? " • " + esc(q.topic) : "") + "</p></details>";
    }).join("");
    show("done");
  }
})();
