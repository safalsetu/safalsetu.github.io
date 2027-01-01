(function () {
  "use strict";

  // ---------- helpers ----------
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  };
  // question/option text: escaped, but <u>/<b> kept (English papers underline or bold the asked word)
  var rich = function (s) { return esc(s).replace(/&lt;(\/?)(u|b)&gt;/g, "<$1$2>"); };
  var LETTERS = ["A", "B", "C", "D", "E"];
  // English text inside the Gujarati page: lang="en" so screen readers and hyphenation use English
  var isEn = function (s) { s = String(s || ""); return /[A-Za-z]/.test(s) && !/[\u0A80-\u0AFF]/.test(s); };
  var la = function (s) { return isEn(s) ? ' lang="en"' : ""; };
  var E_IDX = 4; // option E = "not attempted" (only when MOCK.marking.optionE): 0 marks, no penalty
  function mk() { var m = MOCK.marking; return { correct: m.correct, wrong: m.wrong, blank: m.blank != null ? m.blank : (m.skip || 0), optionE: !!m.optionE }; }
  function sgn(x) { return (x > 0 ? "+" : x < 0 ? "−" : "") + fmt2(Math.abs(x)); }
  var STATUS_TEXT = {
    nv: "જોયેલ નથી", na: "જવાબ આપેલ નથી", a: "જવાબ આપેલ",
    m: "રિવ્યૂ માટે માર્ક (જવાબ નથી)", am: "જવાબ આપેલ અને રિવ્યૂ માટે માર્ક"
  };
  var fmt2 = function (n) { return (Math.round(n * 100) / 100).toString(); };
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var hms = function (ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(s / 3600)) + ":" + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
  };
  var toastTimer;
  function toast(msg, ms) {
    var t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add("hidden"); }, ms || 3000);
  }
  var shownOnce = false;
  function show(id) {
    ["scr-login", "scr-instr", "scr-exam", "scr-result"].forEach(function (s) { $(s).classList.toggle("hidden", s !== id); });
    document.body.classList.toggle("exam", id === "scr-exam");
    window.scrollTo(0, 0);
    // screen change (login → instructions → exam → result): keyboard and screen-reader users start at the new heading
    var first = !shownOnce; shownOnce = true;
    if (first) return;
    setTimeout(function () {
      var h = $(id).querySelector(id === "scr-exam" ? "#q-no" : "h1, h2");
      if (!h || $(id).classList.contains("hidden")) return;
      h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    }, 0);
  }
  function store(key, val) {
    if (REVIEW !== null && key === KEY) return;
    if (window.SS && SS.store) return SS.store(key, val); // lets the account sync pick it up
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

  // ---------- data ----------
  var params = new URLSearchParams(location.search);
  var ID = (params.get("id") || "cce-01").replace(/[^a-z0-9-]/gi, "");
  var KEY = "ss_attempt_" + ID;
  // ?attempt=<n>: read-only analysis of a saved attempt (from ss_history, also synced to the account)
  var REVIEW = params.has("attempt") ? parseInt(params.get("attempt"), 10) : null;
  // test.html is noindex; its canonical points to the free mock's landing page (or mock-tests.html)
  var LANDING = { "cce-01": "gsssb-cce-mock-test.html", "gpssb-01": "talati-mock-test.html", "lrd-01": "lrd-mock-test.html", "psi-01": "psi-mock-test.html" };
  var canon = document.querySelector('link[rel="canonical"]'); // ss-canon
  if (canon && LANDING[ID]) canon.href = "https://safalsetu.co.in/" + LANDING[ID];
  var MOCK, Q = [], SECS = [], state = null, draft = null, tick = null;
  var ENTRY = null;      // this mock's catalog row (pack: paid mock)
  var lapAt = null;      // when the open question came on screen; null while it is not visible

  function addScript(src, module) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; if (module) s.type = "module";
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  // Free mocks come from data/<id>.js. A mock with a pack (catalog.js) lives in Firestore
  // paid/<pack>/mocks/<id>, which only accounts that bought the pack can read (tools/firestore.rules).
  // free mocks that exist without catalog.js (so a failed catalog load does not hide them)
  var FREE = { "cce-01": 1, "gpssb-01": 1, "lrd-01": 1, "psi-01": 1 };
  function boot() {
    var catLoad = window.CATALOG ? Promise.resolve(true) : addScript("assets/js/catalog.js").then(function () { return true; }, function () { return false; });
    return catLoad.then(function (catOk) {
      var entry = (window.CATALOG || []).filter(function (m) { return m.id === ID; })[0];
      ENTRY = entry || null;
      // an id that is not in the catalog has no data file: say so without asking the server
      if (window.CATALOG && !entry) return fail();
      if (entry && entry.pack) return loadPaid(entry);
      // catalog.js did not load: a paid id must not be fetched as data/<id>.js; only known free mocks are tried
      if (!catOk && !FREE[ID]) return netFail();
      return addScript("data/" + ID + ".js").then(function () {
        MOCK = window.MOCKS && window.MOCKS[ID]; MOCK ? init() : fail();
      }, function () { netFail(); });
    });
  }
  boot();

  // Same test as auth-lazy.js: was this browser ever signed in? ss_login "1" = signed in (auth.js);
  // no ss_login but Firebase's own session database = signed in before ss_login existed.
  function maybeSignedIn() {
    var st = null;
    try { st = localStorage.getItem("ss_login"); } catch (e) { /* storage blocked */ }
    if (st === "1") return Promise.resolve(true);
    if (st === "0" || !window.indexedDB || !indexedDB.databases) return Promise.resolve(false);
    return indexedDB.databases().then(function (list) {
      return list.some(function (d) { return d.name === "firebaseLocalStorageDb"; });
    }, function () { return false; });
  }

  function loadPaid(entry) {
    paywall(entry, "wait");
    return maybeSignedIn().then(function (maybe) {
      // a visitor who never signed in sees the login box at once, without the ~720 KB login code
      if (!maybe) { paywall(entry, "login"); return; }
      return loadPaidSignedIn(entry);
    });
  }

  function loadPaidSignedIn(entry) {
    return addScript("assets/js/firebase-config.js").then(function () {
      if (!window.SS_FIREBASE) throw new Error("no accounts");
      return new Promise(function (resolve) {
        window.addEventListener("ss-auth", function (e) { resolve(e.detail || null); }, { once: true });
        addScript("assets/js/auth.js", true);
      });
    }).then(function (user) {
      if (!user) return paywall(entry, "login");
      var S = window.SSAuth;
      return S.F.getDoc(S.F.doc(S.db, "paid", entry.pack, "mocks", ID)).then(function (snap) {
        if (!snap.exists()) return paywall(entry, "missing");
        MOCK = JSON.parse(snap.data().data);
        window.MOCKS = window.MOCKS || {}; window.MOCKS[ID] = MOCK;
        $("paywall-wrap").remove();
        init();
      }, function (e) {
        paywall(entry, e && e.code === "permission-denied" ? "buy" : "error");
      });
    }).catch(function (e) { console.warn("paid", e); paywall(entry, "error"); });
  }

  function paywall(entry, why) {
    var pack = (window.PACKS || {})[entry.pack] || { title: "પેક", price: "" }, page = esc(pack.page || "pack.html");
    var next = encodeURIComponent("test.html?id=" + ID);
    var body = {
      wait: "<p>ટેસ્ટ ખોલી રહ્યા છીએ…</p>",
      login: "<p>આ ટેસ્ટ <b>" + esc(pack.title) + "</b> માં છે. ખરીદ્યું હોય તો લૉગિન કરો.</p>" +
        '<div class="btns"><a class="btn primary" href="account.html?next=' + next + '">લૉગિન કરો</a><a class="btn ghost" href="' + page + '">પેક જુઓ (₹' + esc(pack.price) + ")</a></div>",
      buy: "<p>આ ટેસ્ટ <b>" + esc(pack.title) + "</b> માં છે. પેક ખરીદ્યા પછી અહીં સીધો ખૂલશે.</p>" +
        '<div class="btns"><a class="btn primary" href="' + page + '">₹' + esc(pack.price) + ' માં પેક જુઓ</a><a class="btn ghost" href="test.html?id=' + encodeURIComponent(pack.free || "cce-01") + '">ફ્રી ટેસ્ટ 1 આપો</a></div>',
      missing: "<p>આ ટેસ્ટ હજી ઉમેરાઈ રહ્યો છે. થોડા સમય પછી ફરી ખોલો.</p><div class=\"btns\"><a class=\"btn primary\" href=\"account.html\">મારી ખરીદી</a></div>",
      error: "<p>ટેસ્ટ લોડ ન થયો. ઇન્ટરનેટ તપાસીને પેજ ફરી ખોલો.</p><div class=\"btns\"><a class=\"btn primary\" href=\"\" onclick=\"location.reload();return false\">ફરી પ્રયાસ કરો</a></div>"
    }[why];
    var box = $("paywall");
    if (!box) {
      var wrap = document.createElement("div"); wrap.id = "paywall-wrap";
      wrap.innerHTML = '<header class="brandbar"><div class="wrap"><a class="brand" href="./"><img src="assets/img/favicon.svg" alt=""><span><b>સફળ સેતુ</b><small>ઓનલાઇન મોક ટેસ્ટ</small></span></a></div></header>';
      box = document.createElement("div"); box.id = "paywall"; box.className = "page";
      wrap.appendChild(box);
      document.body.insertBefore(wrap, document.body.firstChild);
    }
    box.setAttribute("data-why", why);
    box.innerHTML = '<div class="panel"><span class="pill soft">' + esc(pack.title) + '</span><h2 style="margin-top:10px">' + esc(entry.title) + "</h2>" + body + "</div>";
  }

  // the network failed (not an unknown test): offer a retry instead of "not found"
  function netFail() {
    var box = $("load-err");
    if (!box) {
      box = document.createElement("div"); box.id = "load-err"; box.className = "page";
      document.body.insertBefore(box, document.body.firstChild);
    }
    box.innerHTML = '<div class="panel" role="alert"><h2 tabindex="-1">ટેસ્ટ લોડ ન થયો</h2><p>ઇન્ટરનેટ કનેક્શન તપાસો અને ફરી પ્રયત્ન કરો.</p>' +
      '<div class="btns"><button class="btn primary" type="button" id="btn-retry">ફરી પ્રયત્ન કરો</button><a class="btn ghost" href="mock-tests.html">બધા મોક ટેસ્ટ જુઓ</a></div></div>';
    $("btn-retry").onclick = function () {
      this.disabled = true; this.textContent = "લોડ થઈ રહ્યું છે…";
      // drop the failed script tags so the retry asks the server again
      Array.prototype.forEach.call(document.querySelectorAll('script[src^="data/"], script[src$="catalog.js"]'), function (x) { if (!window.CATALOG || !/catalog/.test(x.src)) x.remove(); });
      box.remove(); boot();
    };
  }

  function fail() {
    document.body.innerHTML = '<div class="page"><div class="panel"><h2>ટેસ્ટ મળ્યો નથી</h2><p>આ લિંક પરનો મોક ટેસ્ટ ઉપલબ્ધ નથી.</p><a class="btn primary" href="./">બધા મોક ટેસ્ટ જુઓ</a></div></div>';
  }

  var ONE_LANG = false;
  function init() {
    ONE_LANG = !!(MOCK.langs && MOCK.langs.length === 1);
    document.title = MOCK.title + " | સફળ સેતુ";
    MOCK.sections.forEach(function (sec, si) {
      var start = Q.length;
      sec.questions.forEach(function (q) { Q.push({ si: si, q: q }); });
      SECS.push({ name: sec.name, nameEn: sec.nameEn, start: start, end: Q.length });
    });
    // Gujarati-only papers (LRD/PSI/GPSSB): no language switch; questions without "en" fall back to "gu"
    if (ONE_LANG) {
      Q.forEach(function (it) { if (!it.q.en) it.q.en = it.q.gu; });
      $("lang-pick").value = "gu"; $("lang-pick").closest(".field").style.display = "none";
      $("lang-sel").closest("label").style.display = "none";
    }
    $("l-exam").textContent = MOCK.exam;
    $("l-title").textContent = MOCK.title;
    var m0 = mk();
    $("l-meta").textContent = Q.length + " પ્રશ્નો • " + MOCK.durationMinutes + " મિનિટ • સાચા જવાબના " + sgn(m0.correct) +
      ", ખોટા જવાબના " + sgn(m0.wrong) + " ગુણ" + (m0.blank ? ", ખાલી છોડેલા પ્રશ્નના " + sgn(m0.blank) + " ગુણ" : "");
    var marks = document.querySelector(".qhead .marks");
    if (marks) marks.innerHTML = '<span class="p">સાચા ' + sgn(m0.correct) + '</span><span class="m">ખોટા ' + sgn(m0.wrong) + "</span>" +
      (m0.blank ? '<span class="m">ખાલી ' + sgn(m0.blank) + "</span>" : "");
    bindStatic();

    if (REVIEW !== null) return openSaved(REVIEW);
    state = load(KEY);
    if (state && state.n !== Q.length) state = null;
    if (state && state.submitted) return showResult();
    if (state && !state.submitted) {
      if (Date.now() >= state.endsAt) { finalize(true); return; }
      $("resume-box").classList.remove("hidden");
      $("login-form").classList.add("hidden");
    }
    var last = load("ss_name");
    if (last) $("cand-name").value = last;
    show("scr-login");
  }

  // Rebuild a finished attempt from its compact record: a = one char per question ("0"-"3" or "-"),
  // l = language per question ("g"/"e"), t = submitted time (ms), u = time used (ms).
  function openSaved(k) {
    var list = (load("ss_history") || {})[ID] || [], h = list[k];
    if (!h || !h.a || h.a.length !== Q.length) {
      document.body.innerHTML = '<div class="page"><div class="panel"><h2>આ ટેસ્ટનું વિશ્લેષણ ઉપલબ્ધ નથી</h2><p>જૂના ટેસ્ટમાં ફક્ત સ્કોર સચવાયો હતો. હવે આપેલા દરેક ટેસ્ટનું પૂરું વિશ્લેષણ સચવાય છે.</p><a class="btn primary" href="account.html">મારી પ્રગતિ</a></div></div>';
      return;
    }
    var al = {}, ans = h.a.split("").map(function (c, i) {
      if (h.l && h.l[i]) al[i] = h.l[i] === "g" ? "gu" : "en";
      return c === "-" ? null : +c;
    });
    state = {
      n: Q.length, name: load("ss_name") || "ઉમેદવાર", lang: (h.l && h.l.indexOf("e") >= 0 && h.l.indexOf("g") < 0) ? "en" : "gu",
      ans: ans, al: al, tq: h.q ? h.q.split(",").map(function (x) { return +x * 1000; }) : null, startedAt: (h.t || 0) - (h.u || 0), submittedAt: h.t || 0, submitted: true, timeUp: !!h.tu
    };
    showResult();
  }

  // ---------- login & instructions ----------
  function bindStatic() {
    $("login-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("cand-name").value.trim();
      if (!name) return;
      store("ss_name", name);
      buildInstructions();
      show("scr-instr");
    });
    $("btn-resume").onclick = function () { startExam(); };
    $("btn-discard").onclick = function () {
      localStorage.removeItem(KEY); state = null; warned10 = warned5 = false;
      $("resume-box").classList.add("hidden"); $("login-form").classList.remove("hidden");
    };
    $("agree").onchange = function () { $("btn-start").disabled = !this.checked; };
    $("btn-start").onclick = function () {
      var now = Date.now();
      state = {
        n: Q.length, name: load("ss_name") || "ઉમેદવાર", lang: $("lang-pick").value,
        startedAt: now, endsAt: now + MOCK.durationMinutes * 60000, cur: 0,
        st: Q.map(function () { return "nv"; }), ans: Q.map(function () { return null; }),
        submitted: false
      };
      store(KEY, state);
      if (window.ssTrack) ssTrack("test-start-" + ID, "ટેસ્ટ શરૂ: " + MOCK.title);
      startExam();
    };
  }

  function legendHTML(counts) {
    var c = counts || {};
    var item = function (k, label) {
      return '<div' + (k === "am" ? ' class="wide"' : "") + '><span class="st ' + k + '">' + (c[k] != null ? c[k] : "") + "</span>" + label + "</div>";
    };
    return item("a", "જવાબ આપેલ") + item("na", "જવાબ આપેલ નથી") + item("nv", "જોયેલ નથી") +
      item("m", "રિવ્યૂ માટે માર્ક") + item("am", "જવાબ આપેલ અને રિવ્યૂ માટે માર્ક (મૂલ્યાંકનમાં ગણાશે)");
  }

  function buildInstructions() {
    var m = mk();
    var secs = MOCK.sections.map(function (x) { return x.name + " (" + x.questions.length + ")"; }).join(", ");
    var items = [
      "આ ટેસ્ટમાં કુલ <b>" + Q.length + " પ્રશ્નો</b> છે અને સમય <b>" + MOCK.durationMinutes + " મિનિટ</b> છે. વિભાગો: " + esc(secs) + ".",
      "દરેક સાચા જવાબના <b>" + sgn(m.correct) + "</b> ગુણ, દરેક ખોટા જવાબના <b>" + sgn(m.wrong) + "</b> ગુણ (નેગેટિવ માર્કિંગ) અને ખાલી છોડેલા પ્રશ્નના <b>" + sgn(m.blank) + "</b> ગુણ.",
      m.optionE ? "દરેક પ્રશ્નમાં A થી D ચાર વિકલ્પ છે; માત્ર એક સાચો છે. પાંચમો વિકલ્પ <b>‘E’ = પ્રયાસ કરેલ નથી</b>: E પસંદ કરો તો 0 ગુણ, કોઈ ગુણ કપાતા નથી. કોઈ વિકલ્પ પસંદ કર્યા વગર પ્રશ્ન ખાલી છોડશો તો " + sgn(m.blank) + " ગુણ કપાશે, એટલે જવાબ ન આપવો હોય તો E પસંદ કરો."
        : "દરેક પ્રશ્નમાં ચાર વિકલ્પ છે; માત્ર એક સાચો છે. વિકલ્પ ‘E’ (જવાબ આપવો નથી) નથી – જવાબ ન આપવો હોય તો પ્રશ્ન છોડી દો.",
    ].concat(qualifyRules().length ? [qualifyRules().length === 1 && qualifyRules()[0].total
      ? "આગળના તબક્કા માટે <b>કુલ ગુણના ઓછામાં ઓછા " + qualifyRules()[0].min + "%</b> જરૂરી છે (બધા વિભાગના ગુણ સાથે ગણાય છે, સ્ક્રીનિંગ)."
      : "પરિણામ માટે " + qualifyRules().map(function (p) {
      return "<b>" + esc(p.name) + "</b> (" + esc(p.sections.map(function (k) { return SECS[k].name; }).join(", ")) + ") માં ઓછામાં ઓછા " + p.min + "%";
    }).join(" અને ") + " ગુણ જરૂરી છે" + (qualifyRules().length > 1 ? " (દરેક ભાગમાં અલગ-અલગ)." : ".")] : []).concat([
      "જમણી બાજુનું ટાઇમર બાકી સમય બતાવે છે. સમય પૂરો થતાં ટેસ્ટ આપોઆપ સબમિટ થશે.",
      "વિકલ્પ પસંદ કર્યા પછી <b>Save &amp; Next</b> દબાવો તો જ જવાબ સેવ થાય છે. સેવ કર્યા વગર બીજા પ્રશ્ન પર જશો તો પસંદ કરેલો વિકલ્પ સેવ નહીં થાય.",
      "<b>Mark for Review &amp; Next</b>: પ્રશ્ન પછી ફરી જોવા માટે માર્ક થાય છે. જવાબ પસંદ કરીને માર્ક કર્યો હોય તો તે મૂલ્યાંકનમાં ગણાશે.",
      "<b>Clear Response</b> થી પસંદ કરેલો જવાબ દૂર થાય છે.",
      "ઉપરના વિભાગ ટૅબ અથવા પ્રશ્ન પૅલેટના નંબર પર ક્લિક કરીને કોઈ પણ પ્રશ્ન પર સીધા જઈ શકાય છે.",
      "ટેસ્ટ દરમિયાન પેજ રિફ્રેશ થાય તો પણ તમારા જવાબ સચવાયેલા રહેશે, પણ ટાઇમર ચાલુ જ રહેશે.",
      "ટેસ્ટ સબમિટ કર્યા પછી સ્કોર, વિભાગ મુજબ વિશ્લેષણ અને દરેક ખોટા/છોડેલા પ્રશ્નની ગુજરાતી સમજૂતી મળશે."
    ]);
    $("instr-list").innerHTML = items.map(function (t) { return "<li>" + t + "</li>"; }).join("");
    $("instr-legend").innerHTML = legendHTML();
  }

  // ---------- exam ----------
  function startExam() {
    show("scr-exam");
    $("x-title").textContent = MOCK.title;
    $("x-cand").textContent = "ઉમેદવાર: " + state.name;
    $("x-cand2").textContent = state.name;
    $("x-avatar").textContent = state.name.trim().charAt(0).toUpperCase();
    $("lang-sel").value = state.lang;
    lapAt = null;
    buildTabs();
    goTo(state.cur);
    clearInterval(tick);
    tick = setInterval(updateTimer, 1000);
    updateTimer();
  }

  var warned10 = false, warned5 = false;
  function updateTimer() {
    var left = state.endsAt - Date.now();
    $("time-left").textContent = hms(left);
    var t = $("timer");
    t.classList.toggle("warn", left <= 10 * 60000 && left > 5 * 60000);
    t.classList.toggle("crit", left <= 5 * 60000);
    if (!warned10 && left <= 10 * 60000 && left > 5 * 60000) { warned10 = true; toast("હવે માત્ર 10 મિનિટ બાકી છે."); }
    if (!warned5 && left <= 5 * 60000 && left > 0) { warned5 = true; toast("હવે માત્ર 5 મિનિટ બાકી છે!"); }
    if (left <= 0) { clearInterval(tick); finalize(true); }
  }

  function buildTabs() {
    $("tabs").innerHTML = SECS.map(function (sc, i) {
      return '<button class="tab" data-si="' + i + '">' + esc(sc.name) + '<span class="c" id="tabc' + i + '"></span></button>';
    }).join("");
    Array.prototype.forEach.call($("tabs").children, function (b) {
      b.onclick = function () { goTo(SECS[+b.dataset.si].start); };
    });
  }

  function view(q) { return (state.lang === "gu" && q.gu) ? q.gu : q.en; }
  // GSSSB's final key can give a different correct option for the Gujarati version ("ag")
  function ansFor(q, lang) { return (lang === "gu" && q.gu && q.ag) ? q.ag : q.a; }
  function saveLang(i) { (state.al || (state.al = {}))[i] = state.lang; }
  function langOf(i) { return (state.al && state.al[i]) || state.lang; }

  function imgs(list) {
    return (list || []).map(function (f) {
      return '<img alt="આકૃતિ" loading="lazy" src="assets/q/' + ID + "/" + f + '" onload="this.style.width=(this.naturalWidth/2.25)+\'px\'">';
    }).join("");
  }

  // Add the time since lapAt to the question on screen (ms per question in state.tq)
  function lap() {
    var now = Date.now();
    if (lapAt !== null && state) {
      if (!state.tq) state.tq = Q.map(function () { return 0; });
      state.tq[state.cur] += Math.max(0, now - lapAt);
    }
    lapAt = now;
  }

  function goTo(i) {
    if (i < 0 || i >= Q.length) return;
    lap();
    state.cur = i;
    if (state.st[i] === "nv") state.st[i] = "na";
    draft = state.ans[i];
    store(KEY, state);
    renderQuestion();
    renderPalette();
    closeDrawer();
  }

  function renderQuestion() {
    var i = state.cur, item = Q[i], q = item.q, v = view(q);
    $("q-no").textContent = "પ્રશ્ન ક્રમાંક " + (i + 1);
    $("q-sec").textContent = SECS[item.si].name;
    $("q-text").innerHTML = rich(v.t);
    if (isEn(v.t)) $("q-text").setAttribute("lang", "en"); else $("q-text").removeAttribute("lang");
    $("q-imgs").innerHTML = imgs(v.i);
    var olist = v.o.slice();
    if (mk().optionE) olist.push({ t: state.lang === "en" ? "Not attempted" : "પ્રયાસ કરેલ નથી", e: 1 });
    $("q-opts").innerHTML = olist.map(function (o, k) {
      return '<label class="opt' + (o.e ? " opt-e" : "") + (draft === k ? " sel" : "") + '"><input type="radio" name="opt" value="' + k + '"' +
        (draft === k ? " checked" : "") + '><span class="lbl">(' + LETTERS[k] + ')</span><span class="ot"' + la(o.t) + ">" + rich(o.t) +
        '<span class="oimgs">' + imgs(o.i) + "</span></span></label>";
    }).join("");
    Array.prototype.forEach.call($("q-opts").querySelectorAll("input"), function (inp) {
      inp.onchange = function () { pick(+inp.value); };
    });
    Array.prototype.forEach.call($("tabs").children, function (b, k) { b.classList.toggle("on", k === item.si); });
    var tabOn = $("tabs").children[item.si];
    if (tabOn && tabOn.scrollIntoView) tabOn.scrollIntoView({ block: "nearest", inline: "nearest" });
    $("qscroll").scrollTop = 0;
    $("btn-prev").disabled = i === 0;
  }

  function pick(k) {
    draft = k;
    Array.prototype.forEach.call($("q-opts").children, function (lab, idx) { lab.classList.toggle("sel", idx === k); });
  }

  function renderPalette() {
    var si = Q[state.cur].si, sc = SECS[si], counts = { a: 0, na: 0, nv: 0, m: 0, am: 0 }, html = "";
    for (var i = sc.start; i < sc.end; i++) {
      counts[state.st[i]]++;
      html += '<button class="st ' + state.st[i] + (i === state.cur ? " cur" : "") + '" data-i="' + i +
        '" title="' + STATUS_TEXT[state.st[i]] + '" aria-label="પ્રશ્ન ' + (i + 1) + ", " + STATUS_TEXT[state.st[i]] + '">' + (i + 1) + "</button>";
    }
    $("palette").innerHTML = html;
    Array.prototype.forEach.call($("palette").children, function (b) { b.onclick = function () { goTo(+b.dataset.i); }; });
    $("legend").innerHTML = legendHTML(counts);
    $("pal-title").textContent = "વિભાગ: " + sc.name;
    SECS.forEach(function (x, k) {
      var done = 0;
      for (var j = x.start; j < x.end; j++) if (state.ans[j] != null) done++;
      $("tabc" + k).textContent = "(" + done + "/" + (x.end - x.start) + ")";
    });
  }

  function next() { goTo(state.cur + 1 < Q.length ? state.cur + 1 : 0); }

  function bindExam() {
    $("btn-save").onclick = function () {
      var i = state.cur;
      if (draft != null) { state.ans[i] = draft; state.st[i] = "a"; saveLang(i); }
      else { state.ans[i] = null; state.st[i] = "na"; }
      next();
    };
    $("btn-mark").onclick = function () {
      var i = state.cur;
      if (draft != null) { state.ans[i] = draft; state.st[i] = "am"; saveLang(i); }
      else { state.ans[i] = null; state.st[i] = "m"; }
      next();
    };
    $("btn-clear").onclick = function () {
      draft = null; state.ans[state.cur] = null; state.st[state.cur] = "na";
      store(KEY, state); renderQuestion(); renderPalette();
    };
    $("btn-prev").onclick = function () { goTo(state.cur - 1); };
    $("lang-sel").onchange = function () { state.lang = this.value; store(KEY, state); renderQuestion(); };
    $("btn-submit").onclick = function () { closeDrawer(); confirmSubmit(); };
    $("btn-submit2").onclick = confirmSubmit;
    $("btn-pal").onclick = function () { $("side").classList.add("open"); $("scrim").classList.remove("hidden"); };
    $("scrim").onclick = closeDrawer;
    document.addEventListener("keydown", function (e) {
      if ($("scr-exam").classList.contains("hidden") || !$("modal").classList.contains("hidden")) return;
      var tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" && e.target.type !== "radio" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey) return;
      var nk = mk().optionE ? 5 : 4;
      var k = "12345".slice(0, nk).indexOf(e.key); if (k < 0) k = "abcde".slice(0, nk).indexOf(e.key.toLowerCase());
      if (k >= 0 && e.key.length === 1) {
        var inp = $("q-opts").querySelectorAll("input")[k];
        if (inp) { inp.checked = true; pick(k); }
      }
    });
    document.addEventListener("visibilitychange", function () {
      var inExam = state && !state.submitted && !$("scr-exam").classList.contains("hidden");
      if (!document.hidden && inExam) lapAt = Date.now();
      if (document.hidden && inExam) {
        lap(); lapAt = null;
        state.away = (state.away || 0) + 1; store(KEY, state);
      }
    });
    window.addEventListener("beforeunload", function (e) {
      if (state && !state.submitted && !$("scr-exam").classList.contains("hidden")) { e.preventDefault(); e.returnValue = ""; }
    });
  }
  bindExam();

  function closeDrawer() { $("side").classList.remove("open"); $("scrim").classList.add("hidden"); }

  function sectionCounts() {
    return SECS.map(function (sc) {
      var c = { a: 0, na: 0, nv: 0, m: 0, am: 0 };
      for (var i = sc.start; i < sc.end; i++) c[state.st[i]]++;
      return c;
    });
  }

  function confirmSubmit() {
    var rows = sectionCounts(), tot = { a: 0, na: 0, nv: 0, m: 0, am: 0 }, n = 0;
    var body = SECS.map(function (sc, k) {
      var c = rows[k]; Object.keys(tot).forEach(function (x) { tot[x] += c[x]; }); n += sc.end - sc.start;
      return "<tr><td>" + esc(sc.name) + "</td><td>" + (sc.end - sc.start) + "</td><td>" + c.a + "</td><td>" + c.na + "</td><td>" + c.m + "</td><td>" + c.am + "</td><td>" + c.nv + "</td></tr>";
    }).join("");
    openModal(
      "<h2>ટેસ્ટ સબમિટ કરવો છે?</h2>" +
      '<p class="note">બાકી સમય: <b>' + hms(state.endsAt - Date.now()) + "</b>. સબમિટ કર્યા પછી જવાબ બદલી શકાશે નહીં.</p>" +
      '<div class="tscroll"><table class="sum"><thead><tr><th>વિભાગ</th><th>પ્રશ્નો</th><th>જવાબ આપેલ</th><th>જવાબ નથી</th><th>માર્ક</th><th>જવાબ + માર્ક</th><th>જોયેલ નથી</th></tr></thead><tbody>' +
      body + "</tbody><tfoot><tr><td>કુલ</td><td>" + n + "</td><td>" + tot.a + "</td><td>" + tot.na + "</td><td>" + tot.m + "</td><td>" + tot.am + "</td><td>" + tot.nv + "</td></tr></tfoot></table></div>" +
      '<div class="btns"><button class="btn ghost" id="m-no">પાછા જાઓ</button><button class="btn danger" id="m-yes">હા, સબમિટ કરો</button></div>'
    );
    $("m-no").onclick = closeModal;
    $("m-yes").onclick = function () { closeModal(); finalize(false); };
  }

  // dialog: focus moves in (first button), Tab stays inside, Esc = the cancel button (#m-no) when there is one
  var modalBack = null;
  function openModal(html) {
    var box = $("modal-box"), dlg = $("modal");
    modalBack = document.activeElement;
    box.innerHTML = html;
    var h = box.querySelector("h1, h2, h3");
    if (h) { h.id = h.id || "modal-title"; dlg.setAttribute("aria-labelledby", h.id); } else dlg.removeAttribute("aria-labelledby");
    dlg.classList.remove("hidden");
    var f = box.querySelector("button, [href], input, select");
    if (f) f.focus();
  }
  function closeModal() {
    $("modal").classList.add("hidden");
    if (modalBack && modalBack.focus && document.contains(modalBack) && modalBack.offsetParent !== null) modalBack.focus();
    modalBack = null;
  }
  document.addEventListener("keydown", function (e) {
    var dlg = $("modal");
    if (dlg.classList.contains("hidden")) return;
    if (e.key === "Escape" || e.key === "Esc") {
      var no = $("m-no");
      if (no) { e.preventDefault(); no.click(); }
      return;
    }
    if (e.key !== "Tab") return;
    var f = Array.prototype.filter.call(dlg.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'), function (x) { return !x.disabled && x.offsetParent !== null; });
    if (!f.length) { e.preventDefault(); return; }
    var a = f[0], z = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === a || !dlg.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && (document.activeElement === z || !dlg.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
  });

  // ---------- evaluation ----------
  function evaluate() {
    var m = mk(), res = { c: 0, w: 0, s: 0, e: 0, items: [], secs: [], topics: {} };
    SECS.forEach(function () { res.secs.push({ c: 0, w: 0, s: 0, e: 0 }); });
    Q.forEach(function (it, i) {
      var a = state.ans[i], isE = m.optionE && a === E_IDX, ok = a != null && !isE && ansFor(it.q, langOf(i)).indexOf(a) >= 0;
      var r = a == null ? "s" : isE ? "e" : ok ? "c" : "w";
      res[r]++; res.secs[it.si][r]++;
      res.items.push(r);
      if (r !== "c") {
        var key = it.q.topic || "અન્ય";
        var t = res.topics[key] || (res.topics[key] = { topic: key, si: it.si, w: 0, s: 0, e: 0 });
        t[r]++;
      }
    });
    res.score = res.c * m.correct + res.w * m.wrong + res.s * m.blank;
    res.neg = -(res.w * m.wrong + res.s * m.blank);
    res.max = Q.length * m.correct;
    res.secs.forEach(function (x) { x.score = x.c * m.correct + x.w * m.wrong + x.s * m.blank; x.lost = lostOf(x, m); });
    // per-part minimum (e.g. LRD: 40% in Part A and in Part B, each on its own)
    res.parts = qualifyRules().map(function (p) {
      var sc = 0, mx = 0;
      p.sections.forEach(function (k) { sc += res.secs[k].score; mx += (SECS[k].end - SECS[k].start) * m.correct; });
      var need = Math.round(mx * p.min) / 100;
      return { name: p.name, sections: p.sections, score: sc, max: mx, need: need, min: p.min, total: p.total, ok: sc >= need };
    });
    return res;
  }

  // MOCK.qualify: [{name, sections: [section index or key], min: percent}] (tools/mockbuild/build.py, from
  // data/exam-rules). Paid copies uploaded before qualify existed get the same parts from their section keys.
  var QUALIFY_BY_KEYS = {
    lrd: [{ name: "Part A", sections: ["reasoning", "quant", "gujarati"], min: 40 },
          { name: "Part B", sections: ["constitution", "ca_st_gk", "history_culture_geo"], min: 40 }],
    psi: [{ name: "Part A", sections: ["reasoning", "quant"], min: 40 },
          { name: "Part B", sections: ["polity", "history_geo_culture", "current_gk", "env_sci_eco"], min: 40 }],
    // GSSSB CCE prelim (screening): one minimum, 40% of the total marks of all sections together
    cce: [{ name: "કુલ", sections: "all", min: 40, total: true }]
  };
  var QUAL = null;
  function qualifyRules() {
    if (QUAL) return QUAL;
    var keys = MOCK.sections.map(function (s) { return s.key; });
    var list = MOCK.qualify || QUALIFY_BY_KEYS[ID.split("-")[0]] || [];
    QUAL = list.map(function (p) {
      var idx = p.sections === "all" ? SECS.map(function (x, k) { return k; }) : p.sections.map(function (k) { return typeof k === "number" ? k : keys.indexOf(k); });
      var total = !!p.total || (list.length === 1 && idx.length === SECS.length);
      return idx.every(function (k) { return k >= 0 && k < SECS.length; }) ? { name: p.name, sections: idx, min: p.min, total: total } : null;
    });
    if (QUAL.some(function (p) { return !p; })) QUAL = []; // sections do not match: show no pass check rather than a wrong one
    return QUAL;
  }
  // marks given up compared with full marks: wrong = correct - wrong, blank = correct - blank, E = correct
  function lostOf(x, m) { return x.w * (m.correct - m.wrong) + x.s * (m.correct - m.blank) + (x.e || 0) * m.correct;
  }

  function finalize(timeUp) {
    clearInterval(tick);
    if (!state.submitted) {
      if (lapAt !== null) lap();
      lapAt = null;
      state.submitted = true;
      if (window.ssTrack) ssTrack("test-submit-" + ID, "ટેસ્ટ સબમિટ: " + MOCK.title);
      state.submittedAt = Math.min(Date.now(), state.endsAt);
      state.timeUp = !!timeUp;
      store(KEY, state);
      var r = evaluate(), hist = load("ss_history") || {};
      (hist[ID] = hist[ID] || []).push({
        score: fmt2(r.score), max: r.max, c: r.c, w: r.w, s: r.s + r.e, e: r.e,
        date: new Date().toLocaleDateString("gu-IN", { day: "numeric", month: "short", year: "numeric" }),
        t: state.submittedAt, u: Math.max(0, state.submittedAt - state.startedAt), tu: state.timeUp ? 1 : 0,
        a: state.ans.map(function (x) { return x == null ? "-" : String(x); }).join(""),
        l: Q.map(function (it, i) { return langOf(i) === "en" ? "e" : "g"; }).join(""),
        q: state.tq ? state.tq.map(function (x) { return Math.round(x / 1000); }).join(",") : "", // seconds per question
        sec: r.secs.map(function (x) { return { c: x.c, w: x.w, s: x.s + x.e }; }) // objects: Firestore rejects nested arrays
      });
      store("ss_history", hist);
      if (!(ENTRY && ENTRY.pack)) saveMistakes(r); // paid questions never go into the browser's notebook
    }
    if (timeUp) toast("સમય પૂરો થયો. તમારો ટેસ્ટ આપોઆપ સબમિટ થયો છે.", 5000);
    showResult();
  }

  // "મારી ભૂલો" on practice.html (ss_wrong): wrong answers of free mocks go in, later correct ones come out
  function saveMistakes(r) {
    var list = load("ss_wrong") || [], byId = {};
    list.forEach(function (x) { byId[x.id] = x; });
    Q.forEach(function (it, i) {
      var id = ID + "-" + it.q.n;
      if (r.items[i] === "c") delete byId[id];
      else if (r.items[i] === "w") byId[id] = { id: id, m: ID, n: it.q.n, t: Date.now() };
    });
    store("ss_wrong", Object.keys(byId).map(function (k) { return byId[k]; }).slice(-300));
  }
  function mmss(ms) { var s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + pad(s % 60); }
  function reportLink(q, text) {
    var id = ID + "-" + q.n;
    return "mailto:support@safalsetu.co.in?subject=" + encodeURIComponent("પ્રશ્નમાં ભૂલ: " + id) +
      "&body=" + encodeURIComponent("પ્રશ્ન ID: " + id + "\nપ્રશ્ન: " + String(text).slice(0, 200) + "\n\nભૂલ શું છે? (જવાબ / સમજૂતી / ભાષા):\n");
  }

  // What to do after this test: the next mock of an owned pack, or the pack itself
  function renderPack() {
    var box = $("r-pack");
    if (!box) return;
    var hist = load("ss_history") || {}, own = load("ss_packs") || [];
    // paid mock: its own pack; free mock: the pack it promotes (catalog "promo"), CCE by default
    var packId = (ENTRY && (ENTRY.pack || ENTRY.promo)) || "cce5", pack = (window.PACKS || {})[packId];
    var mocks = (window.CATALOG || []).filter(function (m) { return m.pack === packId && m.live; });
    var owned = own.indexOf(packId) >= 0 || !!(ENTRY && ENTRY.pack === packId);
    if (!pack || !mocks.length || (!owned && !pack.sale)) { box.classList.add("hidden"); return; }
    if (owned) {
      var nx = mocks.filter(function (m) { return m.id !== ID && !(hist[m.id] || []).length; })[0];
      box.innerHTML = nx ? '<div><h2>આગળનો ટેસ્ટ: ' + esc(nx.title) + "</h2><p>" + nx.questions + " પ્રશ્નો • " + nx.minutes + " મિનિટ. પહેલાં નીચે આ ટેસ્ટની ભૂલો જોઈ લો.</p></div>" +
        '<a class="btn gold" href="test.html?id=' + encodeURIComponent(nx.id) + '">' + esc(nx.title) + " શરૂ કરો →</a>" : "";
      box.classList.toggle("hidden", !nx);
    } else {
      var n = mocks.length; // the live mocks of this exam's pack in catalog.js
      box.innerHTML = '<div><h2>હવે ' + esc(pack.title) + "ના બીજા " + n + " મોક ટેસ્ટથી તૈયારી ચકાસો</h2><p>" + n +
        (pack.pitch || " સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ") + ", દરેક પ્રશ્નની ગુજરાતી સમજૂતી અને આવું જ વિશ્લેષણ. એક વખતની ચુકવણી.</p>" + '</div><a class="btn gold" id="r-pack-go" href="' + esc(pack.page || "pack.html") + '">₹' + esc(pack.price) + " નું પેક જુઓ →</a>";
      $("r-pack-go").onclick = function () { if (window.ssTrack) ssTrack("click-pack-result", "પરિણામ પરથી પેક ક્લિક"); };
      box.classList.remove("hidden");
    }
  }

  // ---------- result ----------
  var hideAns = false;   // "ફરી ઉકેલો": answers stay hidden until an option is tapped
  var rFilter = null, rSec = -1;

  function showResult() {
    show("scr-result");
    var r = evaluate(), m = mk();
    var attempted = r.c + r.w, acc = attempted ? Math.round(r.c / attempted * 100) : 0;
    var used = Math.max(0, (state.submittedAt || Date.now()) - state.startedAt);
    var bl = m.blank || 0; // negative (e.g. -0.25) or 0
    // wrong answers left out: marked E (0) when E exists, else left blank; blanks keep their own penalty
    var ifSkipped = r.c * m.correct + (m.optionE ? r.s * bl : (r.s + r.w) * bl);

    // weakest section by accuracy (among attempted sections)
    var worst = null;
    r.secs.forEach(function (x, k) {
      var at = x.c + x.w, a = at ? x.c / at : 0;
      var lost = x.lost;
      if (!worst || lost > worst.lost) worst = { k: k, lost: lost, acc: Math.round(a * 100) };
    });

    var tips = [];
    tips.push("<p>નેગેટિવ માર્કિંગથી <b>" + fmt2(r.neg) + " ગુણ</b> કપાયા. ખોટા " + r.w + " જવાબ" + (m.optionE ? "ની જગ્યાએ E પસંદ કર્યો" : " છોડી દીધા") + " હોત તો સ્કોર <b>" + fmt2(ifSkipped) + "</b> હોત.</p>");
    if (m.blank && r.s) tips.push("<p><b>" + r.s + " પ્રશ્નો ખાલી</b> છોડ્યા, તેના " + fmt2(-r.s * m.blank) + " ગુણ કપાયા." + (m.optionE ? " ખાલી છોડવાને બદલે E (પ્રયાસ કરેલ નથી) પસંદ કર્યો હોત તો આ ગુણ ન કપાત." : "") + "</p>");
    if (worst && worst.lost > 0) tips.push("<p>સૌથી વધુ ગુણ <b>" + esc(SECS[worst.k].name) + "</b> વિભાગમાં ગયા (" + fmt2(worst.lost) + " ગુણ). રિવિઝન ત્યાંથી શરૂ કરો.</p>");
    if (attempted && acc < 60) tips.push("<p>ચોકસાઈ " + acc + "% છે. અંદાજે જવાબ આપતાં પહેલાં ઓછામાં ઓછા બે ખોટા વિકલ્પ દૂર કરો; 4 માંથી 2 વિકલ્પ બાકી હોય ત્યારે જ જોખમ લેવું ગણિતની રીતે ફાયદાકારક છે.</p>");
    else if (attempted && acc >= 85 && r.s > 20) tips.push("<p>ચોકસાઈ ખૂબ સારી (" + acc + "%) છે, પણ " + r.s + " પ્રશ્નો છૂટી ગયા. ઝડપ વધારવા માટે રોજ સમય બાંધીને પ્રેક્ટિસ કરો.</p>");
    if (state.tq) {
      var slowW = 0, slowT = 0;
      Q.forEach(function (it, i) { if (r.items[i] !== "c" && state.tq[i] >= 90000) { slowW++; slowT += state.tq[i]; } });
      var slow = SECS.map(function (x) {
        for (var i = x.start, t = 0; i < x.end; i++) t += state.tq[i] || 0;
        return { name: x.name, avg: t / Math.max(1, x.end - x.start) };
      }).sort(function (a, b) { return b.avg - a.avg; })[0];
      if (attempted >= 30) tips.push("<p>પ્રશ્ન દીઠ સૌથી વધુ સમય <b>" + esc(slow.name) + "</b> માં: સરેરાશ " + mmss(slow.avg) + " મિનિટ.</p>");
      if (slowW) tips.push("<p><b>" + slowW + " પ્રશ્નો</b> પર દોઢ મિનિટથી વધુ સમય આપ્યો પણ ગુણ ન મળ્યા (કુલ " + mmss(slowT) + " મિનિટ). આવા પ્રશ્ન માર્ક કરીને આગળ વધો.</p>");
    }
    if (state.timeUp) tips.push("<p>સમય પૂરો થતાં ટેસ્ટ આપોઆપ સબમિટ થયો. આગલી વખતે છેલ્લી 10 મિનિટ માર્ક કરેલા પ્રશ્નો માટે રાખો.</p>");

    $("r-summary").innerHTML =
      '<div class="rhead"><div><span class="pill soft">' + esc(MOCK.exam) + "</span><h1 style=\"margin-top:6px\">" + esc(MOCK.title) + " – પરિણામ</h1>" +
      '<div class="note">ઉમેદવાર: ' + esc(state.name) + " • લીધેલો સમય: " + hms(used) + "</div></div></div>" +
      '<div class="score-big"><div><div class="lbl">કુલ સ્કોર</div><div class="s">' + fmt2(r.score) + " <small>/ " + r.max + "</small></div></div>" +
      '<div><div class="lbl">ચોકસાઈ</div><div class="s" style="font-size:32px">' + acc + "%</div></div>" +
      '<div><div class="lbl">પ્રયાસ કરેલા</div><div class="s" style="font-size:32px">' + attempted + " <small>/ " + Q.length + "</small></div></div></div>" +
      partsHTML(r.parts) +
      '<div class="tiles">' +
      '<div class="tile g"><div class="v">' + r.c + '</div><div class="k">સાચા (+' + fmt2(r.c * m.correct) + ")</div></div>" +
      '<div class="tile r"><div class="v">' + r.w + '</div><div class="k">ખોટા (−' + fmt2(r.w * Math.abs(m.wrong)) + ")</div></div>" +
      '<div class="tile"><div class="v">' + r.s + '</div><div class="k">' + (m.optionE ? "ખાલી" : "છોડેલા") + " (" + sgn(r.s * m.blank).replace(/^$/, "0") + ")</div></div>" +
      (m.optionE ? '<div class="tile"><div class="v">' + r.e + '</div><div class="k">E પસંદ કર્યો (0)</div></div>' : "") +
      '<div class="tile y"><div class="v">' + fmt2(r.neg) + '</div><div class="k">નેગેટિવથી કપાયેલા ગુણ</div></div>' +
      "</div>" +
      '<div class="insight">' + tips.join("") + "</div>";

    // section table
    var avg = function (from, to) {   // average time per question in Q[from..to)
      for (var i = from, t = 0; i < to; i++) t += state.tq[i] || 0;
      return "<td>" + mmss(t / Math.max(1, to - from)) + "</td>";
    };
    var tr = r.secs.map(function (x, k) {
      var n = SECS[k].end - SECS[k].start, at = x.c + x.w;
      return "<tr><td>" + esc(SECS[k].name) + "</td><td>" + n + "</td><td>" + at + "</td><td>" + x.c + "</td><td>" + x.w + "</td><td>" + (x.s + x.e) +
        "</td><td><b>" + fmt2(x.score) + "</b></td><td>" + (at ? Math.round(x.c / at * 100) + "%" : "–") + "</td>" + (state.tq ? avg(SECS[k].start, SECS[k].end) : "") + "</tr>";
    }).join("");
    $("r-sections").innerHTML = "<thead><tr><th>વિભાગ</th><th>પ્રશ્નો</th><th>પ્રયાસ</th><th>સાચા</th><th>ખોટા</th><th>છોડેલા</th><th>સ્કોર</th><th>ચોકસાઈ</th>" + (state.tq ? "<th>સમય/પ્રશ્ન</th>" : "") + "</tr></thead><tbody>" + tr +
      "</tbody><tfoot><tr><td>કુલ</td><td>" + Q.length + "</td><td>" + attempted + "</td><td>" + r.c + "</td><td>" + r.w + "</td><td>" + (r.s + r.e) + "</td><td>" + fmt2(r.score) + "</td><td>" + (attempted ? acc + "%" : "–") + "</td>" + (state.tq ? avg(0, Q.length) : "") + "</tr></tfoot>";

    renderPack();

    // weak topics
    var topics = Object.keys(r.topics).map(function (k) {
      var t = r.topics[k]; t.lost = lostOf(t, m); return t;
    }).sort(function (a, b) { return b.lost - a.lost || b.w - a.w; });
    $("r-weak").innerHTML = topics.length ?
      '<div class="tscroll"><table class="weak"><thead><tr><th>ટૉપિક</th><th>વિભાગ</th><th class="n">ખોટા</th><th class="n">છોડેલા</th><th class="n">ગુમાવેલા ગુણ*</th></tr></thead><tbody>' +
      topics.slice(0, 15).map(function (t) {
        return "<tr><td>" + esc(t.topic) + "</td><td>" + esc(SECS[t.si].name) + '</td><td class="n">' + t.w + '</td><td class="n">' + (t.s + t.e) + '</td><td class="n"><b>' + fmt2(t.lost) + "</b></td></tr>";
      }).join("") + "</tbody></table></div><p class=\"note\">* ખોટા જવાબમાં " + fmt2(m.correct) + " ગુણ ન મળ્યા + " + fmt2(-m.wrong) + " કપાયા = " + fmt2(m.correct - m.wrong) + "; " +
      (m.blank ? "ખાલી પ્રશ્નમાં " + fmt2(m.correct) + " ન મળ્યા + " + fmt2(-m.blank) + " કપાયા = " + fmt2(m.correct - m.blank) + (m.optionE ? "; E પસંદ કર્યો હોય તો " + fmt2(m.correct) : "") : "છોડેલા પ્રશ્નમાં " + fmt2(m.correct) + " ગુણ ન મળ્યા") + ".</p>"
      : "<p>અભિનંદન! બધા જ પ્રશ્નો સાચા છે.</p>";

    // review filters
    if (rFilter === null) rFilter = r.w ? "w" : r.s ? "s" : r.e ? "e" : "all";
    var fdefs = [["w", "ખોટા (" + r.w + ")"], ["s", (m.optionE ? "ખાલી (" : "છોડેલા (") + r.s + ")"]].concat(m.optionE ? [["e", "E (" + r.e + ")"]] : []).concat([["c", "સાચા (" + r.c + ")"], ["all", "બધા (" + Q.length + ")"]]);
    $("r-filters").innerHTML = fdefs.map(function (f) {
      return '<button class="chip' + (rFilter === f[0] ? " on" : "") + '" data-f="' + f[0] + '">' + f[1] + "</button>";
    }).join("") + '<label class="chip" style="margin-left:auto' + (ONE_LANG ? ';display:none' : '') + '">ભાષા: <select id="r-lang" style="border:0;font:inherit;background:transparent"><option value="gu">ગુજરાતી</option><option value="en">English</option></select></label>';
    $("r-secfilters").innerHTML = '<button class="chip' + (rSec < 0 ? " on" : "") + '" data-s="-1">બધા વિભાગ</button>' +
      SECS.map(function (sc, k) { return '<button class="chip' + (rSec === k ? " on" : "") + '" data-s="' + k + '">' + esc(sc.name) + "</button>"; }).join("");
    $("r-lang").value = state.lang;
    $("r-lang").onchange = function () { state.lang = this.value; store(KEY, state); renderReview(r); };
    Array.prototype.forEach.call($("r-filters").querySelectorAll("button"), function (b) {
      b.onclick = function () { rFilter = b.dataset.f; showResult(); };
    });
    Array.prototype.forEach.call($("r-secfilters").querySelectorAll("button"), function (b) {
      b.onclick = function () { rSec = +b.dataset.s; showResult(); };
    });
    if ($("r-redo")) {
      $("r-redo").checked = hideAns;
      $("r-redo").onchange = function () { hideAns = this.checked; renderReview(r); };
    }
    renderReview(r);

    $("r-source").textContent = "પ્રશ્નોનો સ્ત્રોત: " + MOCK.source + ". સમજૂતી: સફળ સેતુ ટીમ. સફળ સેતુ " + (MOCK.board || "GSSSB") + " કે ગુજરાત સરકાર સાથે જોડાયેલ નથી.";
    if (REVIEW !== null) $("btn-retake").textContent = "આ ટેસ્ટ ફરી આપો";
    $("btn-retake").onclick = function () {
      if (REVIEW !== null) { location.href = "test.html?id=" + ID; return; }
      hideAns = false; warned10 = warned5 = false;
      localStorage.removeItem(KEY); state = null; rFilter = null; rSec = -1;
      $("resume-box").classList.add("hidden"); $("login-form").classList.remove("hidden");
      $("agree").checked = false; $("btn-start").disabled = true;
      show("scr-login");
    };
    $("btn-print").onclick = function () { window.print(); };

    // follow + share
    var pct = r.max ? r.score / r.max : 0;
    $("f-head").textContent = pct >= 0.6 ? "શાબાશ! ખૂબ સરસ સ્કોર 🎉" : pct >= 0.4 ? "સારો પ્રયાસ! થોડી વધુ મહેનત 💪" : "શરૂઆત થઈ ગઈ, હવે રોજ પ્રેક્ટિસ 💪";
    var shareMsg = "મેં સફળ સેતુ પર " + MOCK.title + " આપ્યો, સ્કોર " + fmt2(r.score) + "/" + r.max +
      ". સાચી CBRT જેવી સ્ક્રીન, નેગેટિવ માર્કિંગ અને ગુજરાતી સમજૂતી. તમે પણ મફત આપો: " + location.origin + "/?ref=wa";
    $("f-wa").href = "https://wa.me/?text=" + encodeURIComponent(shareMsg);
    $("f-ig").onclick = function () { if (window.ssTrack) ssTrack("click-instagram-follow", "Instagram follow ક્લિક"); };
    $("f-tg").onclick = function () { if (window.ssTrack) ssTrack("click-telegram-join", "Telegram join ક્લિક (result)"); };
    $("f-wa").onclick = function () { if (window.ssTrack) ssTrack("click-whatsapp-share", "WhatsApp share ક્લિક"); };

    // after-mock feedback box (assets/js/feedback.js; loads deferred, so wait for it once)
    var fb = function () { if (window.ssFeedback) ssFeedback({ mock: ID, score: r.score, total: r.max }); };
    if (window.ssFeedback) fb(); else window.addEventListener("load", fb, { once: true });
  }

  // Part A / Part B minimum (MOCK.qualify): score, need and pass or fail of each part, then one verdict
  function partsHTML(parts) {
    if (!parts.length) return "";
    var allOk = parts.every(function (p) { return p.ok; });
    var cards = parts.map(function (p) {
      var pct = p.max ? Math.max(0, Math.min(100, p.score / p.max * 100)) : 0;
      return '<div class="part ' + (p.ok ? "ok" : "bad") + '">' +
        '<div class="ph"><h3>' + esc(p.total ? "કુલ ગુણ (લઘુતમ " + p.min + "%)" : p.name) + "</h3>" + (p.ok ? '<span class="tag ok">✓ પાસ</span>' : '<span class="tag bad">✗ નાપાસ</span>') + "</div>" +
        '<div class="pv">' + fmt2(p.score).replace("-", "−") + " <small>/ " + p.max + " ગુણ</small></div>" +
        '<div class="pbar" role="img" aria-label="' + esc(p.name) + ": " + fmt2(p.score) + " / " + p.max + ", જરૂરી " + fmt2(p.need) + '"><i style="width:' + pct.toFixed(1) + '%"></i><s style="left:' + p.min + '%"></s></div>' +
        '<div class="pk">જરૂરી: ઓછામાં ઓછા <b>' + fmt2(p.need) + "</b> (" + p.min + "%)" +
        (p.ok ? " • " + fmt2(p.score - p.need) + " ગુણ વધુ" : " • <b>" + fmt2(p.need - p.score) + " ગુણ ઓછા</b>") + "</div>" +
        '<div class="psec">' + (p.total ? "બધા વિભાગ સાથે (" + SECS.length + " વિભાગ)" : esc(p.sections.map(function (k) { return SECS[k].name; }).join(" • "))) + "</div></div>";
    }).join("");
    var names = parts.map(function (p) { return p.name; }).join(" અને ");
    var one = parts.length === 1 && parts[0].total;
    var verdict = one ? (allOk
      ? "✓ કુલ ગુણમાં જરૂરી લઘુતમ " + parts[0].min + "% થયા (સ્ક્રીનિંગ પાસ)."
      : "✗ સાચી પરીક્ષામાં કુલ ગુણના ઓછામાં ઓછા " + parts[0].min + "% જરૂરી છે (સ્ક્રીનિંગ). તેનાથી ઓછા ગુણ હોય તો ઉમેદવાર આગળના તબક્કામાં જતો નથી.")
      : allOk
      ? "✓ " + esc(names) + " " + (parts.length === 2 ? "બંનેમાં" : "દરેકમાં") + " જરૂરી લઘુતમ ગુણ થયા."
      : "✗ સાચી પરીક્ષામાં " + esc(names) + " દરેકમાં અલગ-અલગ લઘુતમ ગુણ જરૂરી છે. એક ભાગમાં પણ ઓછા ગુણ હોય તો કુલ સ્કોર ગમે તેટલો હોય, ઉમેદવાર મેરિટમાં આવતો નથી.";
    return '<div class="parts">' + cards + '</div><p class="pverdict ' + (allOk ? "ok" : "bad") + '">' + verdict + "</p>";
  }

  function renderReview(r) {
    var out = [];
    Q.forEach(function (it, i) {
      var res = r.items[i];
      if (rFilter !== "all" && res !== rFilter) return;
      if (rSec >= 0 && it.si !== rSec) return;
      var q = it.q, v = view(q), a = state.ans[i];
      var mm = mk();
      var tag = res === "c" ? '<span class="tag ok">સાચો ' + sgn(mm.correct) + "</span>" : res === "w" ? '<span class="tag bad">ખોટો ' + sgn(mm.wrong) + "</span>" :
        res === "e" ? '<span class="tag skip">E: પ્રયાસ નહીં 0</span>' : '<span class="tag ' + (mm.blank ? "bad" : "skip") + '">' + (mm.optionE ? "ખાલી " : "છોડેલો ") + (mm.blank ? sgn(mm.blank) : "0") + "</span>";
      var opts = v.o.map(function (o, k) {
        var isAns = ansFor(q, langOf(i)).indexOf(k) >= 0, mine = a === k;
        if (hideAns) return '<button type="button" class="ropt try" data-k="' + k + '"><b>(' + LETTERS[k] + ")</b><span" + la(o.t) + ">" + rich(o.t) + '<span class="oimgs">' + imgs(o.i) + '</span></span><span class="mk"></span></button>';
        var cls = isAns ? " correct" : mine ? " wrong" : "";
        var mk = isAns ? (mine ? "✓ સાચો જવાબ (તમારો)" : "✓ સાચો જવાબ") : mine ? "✗ તમારો જવાબ" : "";
        return '<div class="ropt' + cls + '"><b>(' + LETTERS[k] + ")</b><span" + la(o.t) + ">" + rich(o.t) + '<span class="oimgs">' + imgs(o.i) + '</span></span><span class="mk">' + mk + "</span></div>";
      }).join("");
      var spent = state.tq && state.tq[i] >= 500 ? '<span class="tag topic">⏱ ' + mmss(state.tq[i]) + "</span>" : "";
      out.push('<article class="rq' + (hideAns ? " hide" : "") + '" data-i="' + i + '"><div class="top"><b>પ્રશ્ન ' + (i + 1) + "</b>" + tag + spent +
        '<span class="tag topic">' + esc(SECS[it.si].name) + "</span>" + (q.topic ? '<span class="tag topic">' + esc(q.topic) + "</span>" : "") + "</div>" +
        '<div class="qtext"' + la(v.t) + ">" + rich(v.t) + '</div><div class="qimgs">' + imgs(v.i) + "</div>" + opts +
        (q.bonus ? '<div class="bonus-note">નોંધ: સત્તાવાર આન્સર કી મુજબ આ પ્રશ્નમાં એક કરતાં વધુ વિકલ્પ સાચા ગણાયા છે; તેમાંથી કોઈ પણ પસંદ કરનારને પૂરા ગુણ મળે છે.</div>' : "") +
        (q.exp ? '<div class="exp"><b>સમજૂતી:</b> ' + esc(q.exp) + "</div>" : "") +
        '<a class="report no-print" href="' + esc(reportLink(q, v.t)) + '">⚑ ભૂલ જણાવો</a></article>');
    });
    $("r-list").innerHTML = out.length ? out.join("") : '<p class="note">આ ફિલ્ટરમાં કોઈ પ્રશ્ન નથી.</p>';
    if (hideAns) Array.prototype.forEach.call($("r-list").querySelectorAll("button.try"), function (b) {
      b.onclick = function () {
        var art = b.closest(".rq"), right = ansFor(Q[+art.dataset.i].q, langOf(+art.dataset.i)), k = +b.dataset.k;
        Array.prototype.forEach.call(art.querySelectorAll("button.try"), function (x) {
          var xk = +x.dataset.k, ok = right.indexOf(xk) >= 0;
          x.disabled = true;
          if (ok) x.classList.add("correct"); else if (xk === k) x.classList.add("wrong");
          x.querySelector(".mk").textContent = ok ? "✓ સાચો જવાબ" : xk === k ? "✗ આ વખતનો જવાબ" : "";
        });
        art.classList.remove("hide");
      };
    });
  }
})();
