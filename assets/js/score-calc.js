/* Safal Setu score calculator. Marking rules come from data/exam-rules (verified official rules).
   No network requests; last inputs stay in localStorage (ss_calc) and in the page address. */
(function () {
  "use strict";
  var KEY = "ss_calc";
  var EXAMS = {
    cce: { name: "GSSSB CCE પ્રાથમિક", q: 150, plus: 1, wrong: 0.25, blank: 0, hasE: false, passPct: 40,
      rule: "150 પ્રશ્ન, 150 ગુણ. સાચો +1, ખોટો −0.25, ખાલી 0. વિકલ્પ E નથી. પાસ: કુલ 40% (60)." },
    lrd: { name: "LRD લોકરક્ષક", q: 200, plus: 1, wrong: 0.25, blank: 0.25, hasE: true,
      parts: [{ name: "ભાગ A", q: 80, min: 32, range: "પ્રશ્ન 1–80" }, { name: "ભાગ B", q: 120, min: 48, range: "પ્રશ્ન 81–200" }],
      rule: "200 પ્રશ્ન, 200 ગુણ. સાચો +1, ખોટો −0.25, ખાલી −0.25, વિકલ્પ E = 0. પાસ: ભાગ A 32/80 અને ભાગ B 48/120, બંને અલગ." },
    psi: { name: "PSI પેપર-1", q: 200, plus: 1, wrong: 0.25, blank: 0.25, hasE: true,
      parts: [{ name: "ભાગ A", q: 100, min: 40, range: "પ્રશ્ન 1–100" }, { name: "ભાગ B", q: 100, min: 40, range: "પ્રશ્ન 101–200" }],
      rule: "200 પ્રશ્ન, 200 ગુણ. સાચો +1, ખોટો −0.25, ખાલી −0.25, વિકલ્પ E (OMR પર) = 0. પાસ: ભાગ A 40/100 અને ભાગ B 40/100, બંને અલગ." },
    gs: { name: "ગ્રામ સેવક (GPSSB)", q: 200, plus: 1, wrong: 0.25, blank: 0, hasE: false, passPct: 40, passLabel: "40% લઘુતમ ધોરણ",
      rule: "200 ગુણ, CBRT. સાચો +1, ખોટો −0.25, ખાલી 0. વિકલ્પ E નથી. લઘુતમ ધોરણ બોર્ડ નક્કી કરે, પણ 40% થી ઓછું નહીં.",
      note: "પ્રશ્ન સંખ્યા 200 ધારી છે (200 ગુણ, સાચા જવાબ દીઠ 1 ગુણ). સત્તાવાર આખરી કીમાં સંખ્યા જુદી હોય તો Custom વાપરો." },
    rt: { name: "મહેસૂલ તલાટી પ્રાથમિક (GSSSB)", q: 200, plus: 1, wrong: 0.25, blank: 0.25, hasE: true, passPct: 40,
      rule: "200 પ્રશ્ન, 200 ગુણ (OMR). સાચો +1, ખોટો −0.25, ખાલી −0.25, વિકલ્પ E = 0. પાસ: કુલ 40% (80).",
      note: "આ નિયમ OMR પરીક્ષાનો છે. પરીક્ષા CBRT થાય તો વિકલ્પ E નથી અને ખાલી પ્રશ્નનો નિયમ જાહેરાતમાં સ્પષ્ટ નથી: ત્યારે Custom માં બોર્ડની સૂચના મુજબ ભરો." },
    talati: { name: "પંચાયત તલાટી / જુ.ક્લાર્ક", custom: true, preset: { pp: 40 },
      rule: "નવી પેટર્ન: 150 ગુણ, 2 કલાક (પરીક્ષા નિયમ સુધારો 15-05-2025). લઘુતમ ધોરણ 40% થી ઓછું નહીં.",
      note: "પ્રશ્ન સંખ્યા, સાચાના ગુણ અને નેગેટિવ માર્કિંગ હજુ સત્તાવાર રીતે જાહેર થયાં નથી. અમે અંદાજ મૂકતા નથી: તમારા પ્રશ્નપત્ર કે કોલલેટરની સૂચના મુજબ નીચેના નિયમ ભરો." },
    custom: { name: "Custom", custom: true, preset: { q: 100, p: 1, nw: 0.25, nb: 0 },
      rule: "તમારી પરીક્ષાના નિયમ નીચે ભરો." }
  };
  var ORDER = ["cce", "lrd", "psi", "gs", "rt", "talati", "custom"];
  var NUM = ["c", "w", "e", "ac", "aw", "ae", "bc", "bw", "be", "q", "p", "nw", "nb", "pp"];
  // ?exam= in shared links: other spellings people use (case-insensitive)
  var ALIAS = { gpssb: "gs", gramsevak: "gs", "gram-sevak": "gs", gram_sevak: "gs", gramsewak: "gs", "gram-sewak": "gs",
    "panchayat-talati": "talati", "talati-jc": "talati", talatijc: "talati", "talati-cum-mantri": "talati", jc: "talati", "junior-clerk": "talati",
    "revenue-talati": "rt", "mahesul-talati": "rt", "revenue": "rt", gsssb: "cce", "gsssb-cce": "cce", lokrakshak: "lrd", "lrd-lokrakshak": "lrd" };
  function examId(v) {
    v = String(v || "").trim().toLowerCase().replace(/\s+/g, "-");
    return EXAMS[v] ? v : ALIAS[v] || null;
  }
  var urlBad = [];   // fields whose value in the address was not a number: shown as an error until the user edits

  var $ = function (id) { return document.getElementById(id); };
  var app = $("sc-app");
  if (!app) return;
  var S = { exam: "lrd", parts: false, he: false };
  var lastText = "";

  function num(v) { if (v === "" || v == null) return null; var n = Number(v); return isFinite(n) ? n : NaN; }
  function fmt(n) {
    var r = Math.round(n * 100) / 100;
    if (Object.is(r, -0)) r = 0;
    return String(r);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* The rule set in force: fixed for verified exams, from the form for custom ones. */
  function rules() {
    var x = EXAMS[S.exam];
    if (!x.custom) return { ok: true, q: x.q, plus: x.plus, wrong: x.wrong, blank: x.blank, hasE: x.hasE, passPct: x.passPct, parts: x.parts, x: x };
    var r = { x: x, q: num(S.q), plus: num(S.p), wrong: num(S.nw), blank: num(S.nb), hasE: !!S.he, passPct: num(S.pp) };
    var errs = [];
    if (r.q == null || !(r.q >= 1 && r.q <= 1000 && r.q % 1 === 0)) errs.push("કુલ પ્રશ્નો (1 થી 1000, પૂર્ણ સંખ્યા)");
    if (r.plus == null || !(r.plus > 0)) errs.push("સાચાના ગુણ");
    if (r.wrong == null || !(r.wrong >= 0)) errs.push("ખોટાની કપાત (ન હોય તો 0)");
    if (r.blank == null || !(r.blank >= 0)) errs.push("ખાલીની કપાત (ન હોય તો 0)");
    if (r.passPct != null && !(r.passPct >= 0 && r.passPct <= 100)) errs.push("પાસ થવા ટકા (0 થી 100)");
    r.ok = !errs.length; r.errs = errs;
    return r;
  }

  /* One group of answers (whole paper or one part) against q questions. */
  function score(g, q, R) {
    var c = num(g.c) || 0, w = num(g.w) || 0, e = R.hasE ? (num(g.e) || 0) : 0, err = null;
    [c, w, e].forEach(function (v) { if (isNaN(v) || v < 0 || v % 1 !== 0) err = "સંખ્યા 0 કે તેથી વધુ પૂર્ણાંક હોવી જોઈએ."; });
    if (!err && c + w + e > q) err = "સાચા + ખોટા" + (R.hasE ? " + E" : "") + " = " + (c + w + e) + ", જે કુલ " + q + " પ્રશ્નથી વધુ છે.";
    var b = err ? 0 : q - c - w - e;
    var lostW = w * R.wrong, lostB = b * R.blank;
    return { c: c, w: w, e: e, b: b, q: q, err: err, lost: lostW + lostB, lostW: lostW, lostB: lostB,
      s: c * R.plus - lostW - lostB, max: q * R.plus };
  }

  function readForm() {
    NUM.forEach(function (k) { var el = $("sc-" + k); if (el) S[k] = el.value.trim(); });
    S.parts = $("sc-parts").checked; S.he = $("sc-he").checked;
  }
  function writeForm() {
    NUM.forEach(function (k) { var el = $("sc-" + k); if (el) el.value = S[k] == null ? "" : S[k]; });
    $("sc-parts").checked = !!S.parts; $("sc-he").checked = !!S.he;
  }

  function setExam(id, keep) {
    if (!EXAMS[id]) id = "lrd";
    var x = EXAMS[id], was = S.exam;
    S.exam = id;
    if (x.custom && !keep && was !== id) {
      ["q", "p", "nw", "nb", "pp"].forEach(function (k) { S[k] = x.preset[k] == null ? "" : String(x.preset[k]); });
      S.he = false;
    }
    if (!x.parts) S.parts = false;
    writeForm();
    paint();
  }

  function paint() {
    var x = EXAMS[S.exam], R = rules();
    Array.prototype.forEach.call(document.querySelectorAll("#sc-exams .chip"), function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-exam") === S.exam));
    });
    $("sc-rule").textContent = x.rule;
    $("sc-note").hidden = !x.note; $("sc-note").textContent = x.note || "";
    $("sc-custom").hidden = !x.custom;
    $("sc-parts-wrap").hidden = !x.parts;
    var parts = !!(x.parts && S.parts);
    $("sc-total-in").hidden = parts; $("sc-parts-in").hidden = !parts;
    Array.prototype.forEach.call(document.querySelectorAll(".sc-eonly"), function (el) { el.hidden = !R.hasE; });
    ["sc-ae", "sc-be"].forEach(function (id) { $(id).closest("label").hidden = !R.hasE; });
    if (x.parts) {
      $("sc-pa-h").textContent = x.parts[0].name + " (" + x.parts[0].q + " પ્રશ્ન, " + x.parts[0].range + ")";
      $("sc-pb-h").textContent = x.parts[1].name + " (" + x.parts[1].q + " પ્રશ્ન, " + x.parts[1].range + ")";
      $("sc-key-parts").textContent = x.parts[0].range + " " + x.parts[0].name + " માં અને " + x.parts[1].range + " " + x.parts[1].name + " માં ગણાશે.";
    } else $("sc-key-parts").textContent = "";
    compute(R);
  }

  function invalid(ids, bad) { ids.forEach(function (id) { $(id).setAttribute("aria-invalid", bad ? "true" : "false"); }); }

  function tile(v, k) { return '<div class="dash-tile"><div class="v">' + v + '</div><div class="k">' + k + "</div></div>"; }

  function compute(R) {
    var out = $("sc-out"), x = EXAMS[S.exam], html = "", text = "";
    R = R || rules();
    if (urlBad.length) {
      out.innerHTML = '<p class="warn">સંખ્યા 0 કે તેથી વધુ પૂર્ણાંક હોવી જોઈએ. આંકડા ફરી તપાસો.</p>';
      invalid(urlBad.map(function (k) { return "sc-" + k; }).filter(function (id) { return $(id); }), true);
      lastText = ""; return;
    }
    if (!R.ok) {
      out.innerHTML = '<p class="warn">ગણતરી માટે ઉપર આ નિયમ ભરો: ' + esc(R.errs.join(", ")) + ".</p>";
      ["sc-b", "sc-ab", "sc-bb"].forEach(function (id) { $(id).value = ""; });
      lastText = ""; save(); return;
    }
    var parts = !!(x.parts && S.parts), T, P = null;
    if (parts) {
      P = [score({ c: S.ac, w: S.aw, e: S.ae }, x.parts[0].q, R), score({ c: S.bc, w: S.bw, e: S.be }, x.parts[1].q, R)];
      $("sc-ab").value = P[0].err ? "" : P[0].b; $("sc-bb").value = P[1].err ? "" : P[1].b;
      invalid(["sc-ac", "sc-aw", "sc-ae"], !!P[0].err); invalid(["sc-bc", "sc-bw", "sc-be"], !!P[1].err);
      var err = P[0].err ? x.parts[0].name + ": " + P[0].err : P[1].err ? x.parts[1].name + ": " + P[1].err : null;
      T = { c: P[0].c + P[1].c, w: P[0].w + P[1].w, e: P[0].e + P[1].e, b: P[0].b + P[1].b, q: R.q, err: err,
        lost: P[0].lost + P[1].lost, s: P[0].s + P[1].s, max: P[0].max + P[1].max };
    } else {
      T = score({ c: S.c, w: S.w, e: S.e }, R.q, R);
      $("sc-b").value = T.err ? "" : T.b;
      invalid(["sc-c", "sc-w", "sc-e"], !!T.err);
    }
    if (T.err) {
      out.innerHTML = '<p class="warn">' + esc(T.err) + " આંકડા ફરી તપાસો.</p>";
      lastText = ""; save(); return;
    }
    var pct = T.max ? T.s / T.max * 100 : 0;
    html += '<div class="dash-tiles">' +
      tile(fmt(T.s) + " <small>/ " + fmt(T.max) + "</small>", "અંદાજિત સ્કોર") +
      tile(fmt(pct) + "%", "ટકા") +
      tile(fmt(T.lost) === "0" ? "0" : "−" + fmt(T.lost), "નેગેટિવમાં કપાયા") +
      tile(fmt(T.c * R.plus), "નેગેટિવ વગરના ગુણ") + "</div>";
    html += '<p class="src">સાચા ' + T.c + " · ખોટા " + T.w + (R.hasE ? " · E " + T.e : "") + " · ખાલી " + T.b +
      ". ગણતરી: " + T.c + " × " + fmt(R.plus) + " − " + T.w + " × " + fmt(R.wrong) +
      (R.blank ? " − " + T.b + " × " + fmt(R.blank) : "") + " = " + fmt(T.s) + "</p>";
    text = "મારો અંદાજિત સ્કોર (" + x.name + "): " + fmt(T.s) + "/" + fmt(T.max) + " (" + fmt(pct) + "%). સાચા " + T.c +
      ", ખોટા " + T.w + (R.hasE ? ", E " + T.e : "") + ", ખાલી " + T.b + ".";

    if (x.parts && P) {
      var rows = "", allOk = true;
      x.parts.forEach(function (pt, i) {
        var ok = P[i].s >= pt.min; if (!ok) allOk = false;
        rows += "<tr><td>" + pt.name + "</td><td class=\"n\">" + fmt(P[i].s) + " / " + fmt(P[i].max) + "</td><td class=\"n\">" + pt.min +
          '</td><td><span class="verdict ' + (ok ? "ok" : "no") + '" style="font-size:17px">' + (ok ? "40% પાર" : "નીચે, " + fmt(pt.min - P[i].s) + " ઓછા") + "</span></td></tr>";
        text += " " + pt.name + ": " + fmt(P[i].s) + "/" + fmt(P[i].max) + (ok ? " (40% પાર)" : " (40% થી નીચે)") + ".";
      });
      html += '<div class="scroll"><table class="table"><thead><tr><th>ભાગ</th><th class="n">ગુણ</th><th class="n">લઘુતમ</th><th>સ્થિતિ</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
      html += '<p class="verdict ' + (allOk ? "ok" : "no") + '">' + (allOk ? "બંને ભાગમાં 40% લઘુતમ ધોરણ પાર." : "બંને ભાગમાં 40% જરૂરી છે: હાલ એક કે બંને ભાગ નીચે છે.") + "</p>";
    } else if (x.parts) {
      html += '<p class="ok-note">' + x.name + " માં ભાગ A અને ભાગ B, બંનેમાં અલગ-અલગ 40% જરૂરી છે (" + x.parts[0].min + "/" + x.parts[0].q + " અને " + x.parts[1].min + "/" + x.parts[1].q +
        "). ચકાસવા ઉપર \"ભાગ A અને ભાગ B અલગ ગણો\" પસંદ કરો.</p>";
    } else if (R.passPct != null && !isNaN(R.passPct)) {
      var need = T.max * R.passPct / 100, ok2 = T.s >= need;
      html += '<p class="verdict ' + (ok2 ? "ok" : "no") + '">' + (ok2 ? fmt(R.passPct) + "% લઘુતમ ધોરણ (" + fmt(need) + ") પાર." :
        fmt(R.passPct) + "% લઘુતમ ધોરણ (" + fmt(need) + ") થી " + fmt(need - T.s) + " ગુણ ઓછા.") + "</p>";
      text += ok2 ? " " + fmt(R.passPct) + "% લઘુતમ ધોરણ પાર." : "";
    }
    html += '<p class="src">લઘુતમ ધોરણ પાર કરવું એટલે પસંદગી નહીં; મેરિટ cut-off સામાન્ય રીતે ઘણું ઊંચું હોય છે.</p>';
    out.innerHTML = html;
    lastText = text;
    save();
  }

  /* Short keys in the address so a result can be shared or bookmarked. */
  var URLK = { c: "c", w: "w", e: "e", ac: "ac", aw: "aw", ae: "ae", bc: "bc", bw: "bw", be: "be", q: "q", p: "p", nw: "nw", nb: "nb", pp: "pp" };
  function save() {
    var keep = { exam: S.exam, parts: S.parts, he: S.he };
    NUM.forEach(function (k) { if (S[k] !== "" && S[k] != null) keep[k] = S[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch (e) {}
    try {
      var u = new URLSearchParams(), x = EXAMS[S.exam];
      u.set("exam", S.exam);
      var keys = x.parts && S.parts ? ["ac", "aw", "ae", "bc", "bw", "be"] : ["c", "w", "e"];
      if (x.custom) keys = keys.concat(["q", "p", "nw", "nb", "pp"]);
      if (!(x.custom ? S.he : x.hasE)) keys = keys.filter(function (k) { return !/e$/.test(k); });
      keys.forEach(function (k) { if (S[k] !== "" && S[k] != null) u.set(URLK[k], S[k]); });
      if (x.parts && S.parts) u.set("parts", "1");
      if (x.custom && S.he) u.set("he", "1");
      history.replaceState(null, "", location.pathname + "?" + u.toString() + location.hash);
    } catch (e) {}
  }
  function clean(v) { v = String(v == null ? "" : v).trim(); return /^\d{1,4}(\.\d{1,3})?$/.test(v) ? v : ""; }
  function restore() {
    var u = new URLSearchParams(location.search), src = null, fromUrl = false;
    // a shared link (any known key in the address) wins over this browser's last inputs
    var inUrl = u.has("exam") || NUM.some(function (k) { return u.has(URLK[k]); });
    if (inUrl) {
      fromUrl = true;
      src = { exam: examId(u.get("exam")) || "lrd", parts: u.get("parts") === "1", he: u.get("he") === "1" };
      NUM.forEach(function (k) { if (u.has(URLK[k])) src[k] = u.get(URLK[k]); });
    } else {
      try { src = JSON.parse(localStorage.getItem(KEY)); } catch (e) { src = null; }
      if (src) src.exam = examId(src.exam);
    }
    if (!src || !EXAMS[src.exam]) { setExam("lrd"); return; }
    S.exam = src.exam; S.parts = !!src.parts; S.he = !!src.he;
    urlBad = [];
    NUM.forEach(function (k) {
      if (!fromUrl) { S[k] = clean(src[k]); return; }
      // address values are kept as written so a wrong one (−3, 2.5, abc) gets the normal error instead of becoming 0
      var v = src[k] == null ? "" : String(src[k]).trim().slice(0, 12);
      if (v !== "" && !/^-?\d+(\.\d+)?$/.test(v)) { urlBad.push(k); v = ""; }
      S[k] = v;
    });
    var x = EXAMS[S.exam];
    if (x.custom && !["q", "p", "nw", "nb", "pp"].some(function (k) { return S[k] !== ""; }))
      ["q", "p", "nw", "nb", "pp"].forEach(function (k) { S[k] = x.preset[k] == null ? "" : String(x.preset[k]); });
    setExam(S.exam, true);
  }

  /* Answer-key mode: compare the response letters with the key letters. */
  function letters(s) { return String(s || "").toUpperCase().replace(/[\s,;]+/g, ""); }
  function runKey() {
    var R = rules(), x = EXAMS[S.exam], msg = $("sc-key-msg");
    if (!R.ok) { msg.textContent = "પહેલાં ઉપર પરીક્ષાના નિયમ ભરો."; return; }
    var resp = letters($("sc-resp").value), key = letters($("sc-ans").value);
    var badK = key.search(/[^A-D]/), okResp = R.hasE ? /[^A-E\-_]/ : /[^A-D\-_]/, badR = resp.search(okResp);
    if (!key.length) { msg.textContent = "આન્સર કી ખાલી છે."; return; }
    if (badK >= 0) { msg.textContent = "આન્સર કીમાં પ્રશ્ન " + (badK + 1) + " પર અમાન્ય અક્ષર \"" + key[badK] + "\" છે. ફક્ત A, B, C, D વાપરો."; return; }
    if (badR >= 0) { msg.textContent = "તમારા જવાબમાં પ્રશ્ન " + (badR + 1) + " પર અમાન્ય અક્ષર \"" + resp[badR] + "\" છે. A–" + (R.hasE ? "E" : "D") + " અથવા - વાપરો."; return; }
    if (key.length > R.q) { msg.textContent = "આન્સર કીમાં " + key.length + " અક્ષર છે, પણ પરીક્ષામાં " + R.q + " પ્રશ્ન છે."; return; }
    if (resp.length > key.length) { msg.textContent = "તમારા જવાબ (" + resp.length + ") આન્સર કી (" + key.length + ") કરતાં લાંબા છે. બંને સરખા ક્રમમાં તપાસો."; return; }
    var cut = x.parts && S.parts ? x.parts[0].q : R.q, g = [{ c: 0, w: 0, e: 0 }, { c: 0, w: 0, e: 0 }];
    for (var i = 0; i < key.length; i++) {
      var r = resp[i] || "-", t = g[i < cut ? 0 : 1];
      if (r === "-" || r === "_") continue;
      if (r === "E") t.e++; else if (r === key[i]) t.c++; else t.w++;
    }
    if (x.parts && S.parts) {
      S.ac = String(g[0].c); S.aw = String(g[0].w); S.ae = String(g[0].e);
      S.bc = String(g[1].c); S.bw = String(g[1].w); S.be = String(g[1].e);
    } else {
      S.c = String(g[0].c); S.w = String(g[0].w); S.e = String(g[0].e);
    }
    writeForm(); paint();
    var c = g[0].c + g[1].c, w = g[0].w + g[1].w, e = g[0].e + g[1].e;
    msg.textContent = key.length + " પ્રશ્ન સરખાવ્યા: સાચા " + c + ", ખોટા " + w + (R.hasE ? ", E " + e : "") + ". ઉપરના ખાનામાં ભરી દીધું." +
      (key.length < R.q ? " બાકીના " + (R.q - key.length) + " પ્રશ્ન ખાલી ગણાયા છે." : "");
  }

  function copy() {
    if (!lastText) { window.SS ? SS.toast("પહેલાં સાચી સંખ્યા ભરો.") : 0; return; }
    var t = lastText + " આ ફક્ત અંદાજ છે. ગણતરી: " + location.href;
    var done = function () { window.SS && SS.toast("પરિણામ કૉપી થયું."); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { window.SS && SS.toast("કૉપી ન થયું. લખાણ જાતે પસંદ કરો."); }
      document.body.removeChild(ta);
    }
  }

  $("sc-exams").addEventListener("click", function (ev) {
    var b = ev.target.closest(".chip"); if (!b) return;
    urlBad = []; readForm(); setExam(b.getAttribute("data-exam"));
  });
  function onEdit(ev) {
    if (ev.target.tagName === "TEXTAREA") return;
    if (ev.type === "change" && ev.target.type !== "checkbox") return;
    urlBad = [];
    readForm(); paint();
  }
  app.addEventListener("input", onEdit);
  app.addEventListener("change", onEdit);
  $("sc-key-go").addEventListener("click", function () { readForm(); runKey(); });
  $("sc-copy").addEventListener("click", copy);
  $("sc-reset").addEventListener("click", function () {
    urlBad = [];
    ["c", "w", "e", "ac", "aw", "ae", "bc", "bw", "be"].forEach(function (k) { S[k] = ""; });
    $("sc-resp").value = ""; $("sc-ans").value = ""; $("sc-key-msg").textContent = "";
    writeForm(); paint();
  });
  restore();
})();
