/* "મારી પ્રગતિ" dashboard on account.html: every finished mock test, its analysis link, score trend,
   section accuracy and practice totals. Reads ss_history / ss_practice from this browser; after login
   auth.js merges the account copy into them and fires "ss-synced", which re-renders this. */
(function () {
  var root = document.getElementById("dash-root");
  if (!root || !window.SS) return;
  var esc = SS.esc;
  // section order of the CCE mock (build_mock.py SECTIONS); practice keys use the same English keys
  var SEC = [["English", "English"], ["Gujarati", "ગુજરાતી"], ["General Awareness and Current Affairs", "સામાન્ય જ્ઞાન અને વર્તમાન પ્રવાહો"],
             ["Quantitative Aptitude", "ગાણિતિક ક્ષમતા"], ["Reasoning", "તાર્કિક ક્ષમતા"]];
  var PRAC = { all: "બધા વિભાગ (મિશ્ર)" };
  SEC.forEach(function (s) { PRAC[s[0]] = s[1]; });

  function title(id) {
    var c = (window.CATALOG || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.title : id;
  }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function num(x) { return Math.round(parseFloat(x) * 100) / 100; }

  function render() {
    var hist = SS.load("ss_history") || {}, prac = SS.load("ss_practice") || {};
    var rows = [];
    Object.keys(hist).forEach(function (id) {
      (hist[id] || []).forEach(function (h, k) { rows.push({ id: id, k: k, h: h, n: rows.length }); });
    });
    // oldest first; attempts saved before timestamps existed keep their stored order
    rows.sort(function (a, b) { return ((a.h.t || 0) - (b.h.t || 0)) || (a.n - b.n); });

    var pq = 0, pc = 0;
    Object.keys(prac).forEach(function (k) { pq += prac[k].q || 0; pc += prac[k].c || 0; });

    if (!rows.length && !pq) {
      root.innerHTML = '<div class="box dash-empty"><h3>હજી કોઈ ટેસ્ટ આપ્યો નથી</h3><p>પહેલો મોક ટેસ્ટ આપો. અહીં તમારો દરેક ટેસ્ટ, સ્કોરનો ગ્રાફ, વિભાગ મુજબ ચોકસાઈ અને દરેક પ્રશ્નનું વિશ્લેષણ દેખાશે.</p>' +
        '<div class="btns"><a class="btn gold" href="test.html?id=cce-01">ફ્રી મોક ટેસ્ટ આપો</a><a class="btn line" href="practice.html">ઝડપી પ્રેક્ટિસ</a></div></div>';
      return;
    }

    var c = 0, w = 0, best = null, scores = [];
    rows.forEach(function (r) {
      c += r.h.c || 0; w += r.h.w || 0;
      var s = num(r.h.score);
      scores.push(s);
      if (best === null || s > best.s) best = { s: s, max: r.h.max };
    });
    var last = rows.length ? rows[rows.length - 1].h : null;
    var avg = scores.length ? num(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;

    var html = '<div class="dash-tiles">' +
      tile(rows.length, "મોક ટેસ્ટ આપ્યા") +
      tile(best ? best.s + "<small>/" + best.max + "</small>" : "–", "શ્રેષ્ઠ સ્કોર") +
      tile(last ? num(last.score) + "<small>/" + last.max + "</small>" : "–", "છેલ્લો સ્કોર") +
      tile(rows.length ? avg : "–", "સરેરાશ સ્કોર") +
      tile(c + w ? pct(c, c + w) + "%" : "–", "ચોકસાઈ (સાચા ÷ પ્રયાસ)") +
      tile(pq, "પ્રેક્ટિસ પ્રશ્નો ઉકેલ્યા") + "</div>";

    if (rows.length) html += trend(rows.slice(-12)) + sections(rows) + table(rows);
    if (pq) html += practice(prac);
    root.innerHTML = html;
  }

  function tile(v, k) { return '<div class="dash-tile"><div class="v">' + v + '</div><div class="k">' + k + "</div></div>"; }

  // one series (score as % of max) -> single-hue bars, no legend; value labels only on last and best
  function trend(list) {
    var bestI = 0;
    list.forEach(function (r, i) { if (num(r.h.score) >= num(list[bestI].h.score)) bestI = i; });
    var bars = list.map(function (r, i) {
      var s = num(r.h.score), p = Math.max(0, Math.min(100, pct(Math.max(0, s), r.h.max)));
      var tip = (r.h.date || "") + " • " + title(r.id) + " • સ્કોર " + s + "/" + r.h.max;
      var lab = (i === list.length - 1 || i === bestI) ? '<span class="lab">' + s + "</span>" : "";
      return '<div class="bar" tabindex="0" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + lab +
        '<i style="height:' + Math.max(p, 1) + '%"></i></div>';
    }).join("");
    return '<div class="box dash-card"><h3>સ્કોરનો ગ્રાફ</h3><p class="note">છેલ્લા ' + list.length + " ટેસ્ટ, જૂનાથી નવા (ડાબેથી જમણે). બાર પર આંગળી કે માઉસ રાખતાં વિગત દેખાશે.</p>" +
      '<div class="dash-trend" role="img" aria-label="સ્કોરનો ગ્રાફ"><div class="axis"><span>100%</span><span>50%</span><span>0</span></div><div class="bars">' + bars + "</div></div></div>";
  }

  // section accuracy summed over every attempt that stored section counts
  function sections(rows) {
    var agg = SEC.map(function () { return { c: 0, w: 0, s: 0 }; }), any = false;
    rows.forEach(function (r) {
      if (!r.h.sec || r.h.sec.length !== SEC.length) return;
      any = true;
      r.h.sec.forEach(function (x, k) { x = Array.isArray(x) ? { c: x[0], w: x[1], s: x[2] } : x; agg[k].c += x.c || 0; agg[k].w += x.w || 0; agg[k].s += x.s || 0; });
    });
    if (!any) return "";
    var worst = -1, worstAcc = 101;
    agg.forEach(function (a, k) { var at = a.c + a.w; if (at && pct(a.c, at) < worstAcc) { worstAcc = pct(a.c, at); worst = k; } });
    var items = agg.map(function (a, k) {
      var at = a.c + a.w, acc = pct(a.c, at), tot = a.c + a.w + a.s;
      return '<li><div class="nm">' + esc(SEC[k][1]) + (k === worst ? ' <span class="pill weak">સૌથી વધુ મહેનત અહીં</span>' : "") + "</div>" +
        '<div class="meter" title="' + acc + '% સાચા"><i style="width:' + acc + '%"></i></div>' +
        '<div class="val"><b>' + (at ? acc + "%" : "–") + "</b> ચોકસાઈ • " + at + "/" + tot + " પ્રયાસ</div>" +
        '<a class="go" href="practice.html?sec=' + encodeURIComponent(SEC[k][0]) + '">પ્રેક્ટિસ</a></li>';
    }).join("");
    return '<div class="box dash-card"><h3>વિભાગ મુજબ ચોકસાઈ</h3><p class="note">બધા ટેસ્ટ મળીને: પ્રયાસ કરેલા પ્રશ્નોમાંથી કેટલા ટકા સાચા.</p><ul class="dash-secs">' + items + "</ul></div>";
  }

  function table(rows) {
    var tr = rows.slice().reverse().map(function (r) {
      var h = r.h, at = (h.c || 0) + (h.w || 0);
      var link = h.a ? '<a class="btn teal sm" href="test.html?id=' + encodeURIComponent(r.id) + "&attempt=" + r.k + '">વિશ્લેષણ જુઓ</a>' :
        '<span class="note">ફક્ત સ્કોર</span>';
      return "<tr><td><b>" + esc(title(r.id)) + "</b> • " + esc(h.date || "–") + '</td><td data-k="સ્કોર"><b>' + num(h.score) + "</b>/" + h.max +
        '</td><td data-k="સાચા / ખોટા / છોડેલા">' + (h.c || 0) + " / " + (h.w || 0) + " / " + (h.s || 0) +
        '</td><td data-k="ચોકસાઈ">' + (at ? pct(h.c, at) + "%" : "–") + '</td><td class="act">' + link + "</td></tr>";
    }).join("");
    return '<div class="box dash-card"><h3>મારા ટેસ્ટ</h3><div class="dash-table"><table><thead><tr><th>ટેસ્ટ • તારીખ</th><th>સ્કોર</th><th>સાચા / ખોટા / છોડેલા</th><th>ચોકસાઈ</th><th></th></tr></thead><tbody>' +
      tr + "</tbody></table></div><p class=\"note\">‘વિશ્લેષણ જુઓ’ માં દરેક પ્રશ્ન, તમારો જવાબ, સાચો જવાબ અને ગુજરાતી સમજૂતી ફરી જોઈ શકાય છે.</p></div>";
  }

  function practice(prac) {
    var li = Object.keys(prac).map(function (k) {
      var p = prac[k];
      return "<li><span>" + esc(PRAC[k] || k) + "</span><span><b>" + (p.q || 0) + "</b> પ્રશ્નો • " + pct(p.c || 0, p.q || 0) + "% સાચા • " + (p.sets || 0) + " સેટ</span></li>";
    }).join("");
    return '<div class="box dash-card"><h3>ઝડપી પ્રેક્ટિસ</h3><ul class="dash-prac">' + li + '</ul><a class="btn line sm" href="practice.html">પ્રેક્ટિસ ચાલુ રાખો</a></div>';
  }

  render();
  window.addEventListener("ss-synced", render);
  window.addEventListener("storage", function (e) { if (e.key === "ss_history" || e.key === "ss_practice") render(); });
})();
