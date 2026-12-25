/* admin.html: sales dashboard for the site owner.
   Opens only for accounts listed in Firestore admins/{uid} (created by hand in the Firebase console);
   tools/firestore.rules enforces the same, so this page shows nothing to anyone else.
   Reads orders/* (written by the payment Worker), grants or removes packs by hand, and uploads paid
   mock tests (data/paid/<id>.json from build_mock.py --paid) to paid/<pack>/mocks/<id>. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var root = $("admin-root"), PACKS = window.PACKS || {}, FEE = 0.0236; // Razorpay 2% + 18% GST, standard plan
  var S, F, user, orders = [];
  var rupee = function (paise) { return "₹" + (Math.round(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }); };
  var ms = function (t) { return t && t.toMillis ? t.toMillis() : (t ? Date.parse(t) || 0 : 0); };
  var dkey = function (x) { var d = new Date(x); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
  var when = function (t) {
    var x = ms(t);
    return x ? new Date(x).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "–";
  };
  var ST = { paid: "ચુકવણી થઈ", created: "અધૂરું", refunded: "રિફંડ" };

  if (!window.SS_FIREBASE) { root.innerHTML = '<div class="box"><p>એકાઉન્ટ સુવિધા ચાલુ નથી.</p></div>'; return; }
  window.addEventListener("ss-auth", function (e) { start(e.detail); });

  function start(u) {
    user = u; S = window.SSAuth; F = S.F;
    if (!user) {
      root.innerHTML = '<div class="box"><h3>Admin લૉગિન</h3><p>આ પેજ ફક્ત સફળ સેતુના admin માટે છે.</p><a class="btn teal" href="account.html?next=admin.html">લૉગિન કરો</a></div>';
      return;
    }
    F.getDoc(F.doc(S.db, "admins", user.uid)).then(function (snap) {
      if (!snap.exists()) throw new Error("not admin");
      return refresh();
    }).catch(function (e) {
      console.warn("admin", e);
      root.innerHTML = '<div class="box"><h3>પરવાનગી નથી</h3><p>આ એકાઉન્ટ (' + esc(user.email) + ") admin નથી. Firebase console → Firestore → <code>admins</code> collection માં આ ID નો document બનાવો:</p><p><code>" + esc(user.uid) + "</code></p></div>";
    });
  }

  function refresh() {
    root.innerHTML = '<div class="box"><p>લોડ થાય છે…</p></div>';
    var q = F.query(F.collection(S.db, "orders"), F.orderBy("createdAt", "desc"), F.limit(1000));
    var packIds = Object.keys(PACKS);
    return Promise.all([F.getDocs(q)].concat(packIds.map(function (k) {
      return F.getDocs(F.collection(S.db, "paid", k, "mocks")).catch(function () { return null; });
    }))).then(function (r) {
      orders = [];
      r[0].forEach(function (d) { var o = d.data(); o.id = d.id; orders.push(o); });
      var uploaded = [];
      r.slice(1).forEach(function (snap) {
        if (snap) snap.forEach(function (d) { var x = d.data(); uploaded.push({ id: d.id, title: x.title, n: x.questions, at: x.updatedAt }); });
      });
      render(uploaded);
    });
  }

  function render(uploaded) {
    var paid = orders.filter(function (o) { return o.status === "paid"; });
    var gross = paid.reduce(function (n, o) { return n + (o.amount || 0); }, 0);
    var buyers = {}; paid.forEach(function (o) { buyers[o.uid] = 1; });
    var now = new Date(), today = dkey(now), month = now.getFullYear() + "-" + (now.getMonth() + 1);
    var todayAmt = 0, monthAmt = 0;
    paid.forEach(function (o) {
      var t = ms(o.paidAt || o.createdAt), d = new Date(t);
      if (dkey(t) === today) todayAmt += o.amount || 0;
      if (d.getFullYear() + "-" + (d.getMonth() + 1) === month) monthAmt += o.amount || 0;
    });
    var open = orders.filter(function (o) { return o.status === "created"; }).length;
    var refunded = orders.filter(function (o) { return o.status === "refunded"; }).length;

    var tiles = [
      [rupee(gross), "કુલ વેચાણ (" + paid.length + " ઓર્ડર)"],
      [rupee(gross * (1 - FEE)), "Razorpay ફી પછી અંદાજે"],
      [rupee(todayAmt), "આજે"],
      [rupee(monthAmt), "આ મહિને"],
      [Object.keys(buyers).length, "ખરીદનાર"],
      [open, "અધૂરા checkout"],
    ].map(function (t) { return '<div class="dash-tile"><div class="v">' + esc(t[0]) + '</div><div class="k">' + esc(t[1]) + "</div></div>"; }).join("");

    root.innerHTML =
      '<div class="dash-tiles">' + tiles + "</div>" +
      '<div class="box dash-card"><h3>રોજનું વેચાણ</h3><p class="note">છેલ્લા 30 દિવસ, ચુકવણી થયેલા ઓર્ડર' + (refunded ? " (" + refunded + " રિફંડ બાદ)" : "") + "</p>" + trend(paid) + "</div>" +
      '<div class="box dash-card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">ઓર્ડર</h3>' +
      '<div class="btns"><button class="btn line sm" id="adm-csv" type="button">CSV ડાઉનલોડ</button><button class="btn line sm" id="adm-reload" type="button">તાજું કરો</button></div></div>' +
      '<p class="note">અધૂરું = checkout ખોલ્યું પણ ચુકવણી ન થઈ. "રિફંડ થયું" પેક બંધ કરે છે; પૈસા Razorpay dashboard માંથી પાછા આપો.</p>' + table() + "</div>" +
      '<div class="box dash-card"><h3>હાથથી પેક આપો કે કાઢો</h3><p class="note">ઈમેલ (જેનો ઓર્ડર હોય) અથવા વિદ્યાર્થીનો સપોર્ટ ID (મારી પ્રગતિ → મારી ખરીદી).</p>' +
      '<div class="row"><label>ઈમેલ કે ID<input id="g-who" autocomplete="off"></label><label>પેક<select id="g-pack">' + packOpts() + "</select></label>" +
      '<button class="btn teal sm" id="g-add" type="button">પેક આપો</button><button class="btn line sm" id="g-del" type="button">પેક કાઢો</button></div><p id="g-msg" class="acct-msg" role="status"></p></div>' +
      '<div class="box dash-card"><h3>Paid મોક ટેસ્ટ અપલોડ</h3><p class="note"><code>python -X utf8 tools/build_mock.py N cce-0N "CCE મોક ટેસ્ટ N" --paid</code> થી બનેલી <code>data/paid/cce-0N.json</code> પસંદ કરો. catalog.js માં તે ટેસ્ટ <code>pack</code> સાથે હોવો જોઈએ.</p>' +
      '<div class="row"><label>JSON ફાઇલ<input type="file" id="u-file" accept=".json,application/json"></label><button class="btn teal sm" id="u-go" type="button">અપલોડ</button></div><p id="u-msg" class="acct-msg" role="status"></p>' +
      (uploaded.length ? '<ul class="pack-list" style="margin-top:12px">' + uploaded.map(function (u) {
        return "<li><b>" + esc(u.id) + " · " + esc(u.title || "") + "</b><span>" + esc(u.n || "?") + " પ્રશ્નો · " + when(u.at) + "</span></li>";
      }).join("") + "</ul>" : '<p class="muted">હજી કોઈ paid ટેસ્ટ અપલોડ નથી.</p>') + "</div>";

    $("adm-reload").onclick = refresh;
    $("adm-csv").onclick = csv;
    $("g-add").onclick = function () { manual(true); };
    $("g-del").onclick = function () { manual(false); };
    $("u-go").onclick = upload;
    root.querySelectorAll("[data-refund]").forEach(function (b) { b.onclick = function () { refund(b); }; });
  }

  function packOpts() { return Object.keys(PACKS).map(function (k) { return '<option value="' + esc(k) + '">' + esc(PACKS[k].title) + "</option>"; }).join(""); }

  // one series -> single-hue bars, no legend; value labels only on the best day and today
  function trend(paid) {
    var days = [], byDay = {}, start = new Date(); start.setHours(0, 0, 0, 0);
    for (var i = 29; i >= 0; i--) { var d = new Date(start.getTime() - i * 864e5); days.push(d); byDay[dkey(d)] = 0; }
    paid.forEach(function (o) { var k = dkey(ms(o.paidAt || o.createdAt)); if (k in byDay) byDay[k] += o.amount || 0; });
    var vals = days.map(function (d) { return byDay[dkey(d)]; }), max = Math.max.apply(null, vals);
    if (!max) return '<p class="muted">છેલ્લા 30 દિવસમાં હજી કોઈ વેચાણ નથી.</p>';
    var top = Math.ceil(max / 100 / 100) * 100 * 100 || max, bi = vals.indexOf(max);
    var bars = days.map(function (d, i) {
      var v = vals[i], tip = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) + ": " + rupee(v);
      var lab = (v && (i === bi || i === vals.length - 1)) ? '<span class="lab">' + esc(rupee(v)) + "</span>" : "";
      return '<div class="bar" tabindex="0" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + lab + '<i style="height:' + (v ? Math.max(2, v / top * 100) : 0) + '%"></i></div>';
    }).join("");
    return '<div class="dash-trend" role="img" aria-label="છેલ્લા 30 દિવસનું રોજનું વેચાણ"><div class="axis"><span>' + rupee(top) + "</span><span>" + rupee(top / 2) + "</span><span>0</span></div><div class=\"bars\">" + bars + "</div></div>";
  }

  function table() {
    if (!orders.length) return '<p class="muted">હજી કોઈ ઓર્ડર નથી.</p>';
    return '<div class="dash-table"><table class="table"><thead><tr><th>સમય</th><th>ઈમેલ</th><th>પેક</th><th class="n">રકમ</th><th>સ્થિતિ</th><th>Payment ID</th><th></th></tr></thead><tbody>' +
      orders.map(function (o) {
        return "<tr><td>" + when(o.paidAt || o.createdAt) + "</td><td>" + esc(o.email) + "</td><td>" + esc((PACKS[o.pack] || {}).title || o.pack) +
          '</td><td class="n">' + rupee(o.amount || 0) + '</td><td><span class="st ' + esc(o.status) + '">' + esc(ST[o.status] || o.status) + "</span></td><td><code>" +
          esc(o.paymentId || o.id) + "</code></td><td>" + (o.status === "paid" ? '<button class="linkbtn" type="button" data-refund="' + esc(o.id) + '">રિફંડ થયું</button>' : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function refund(btn) {
    if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "ખાતરી? ફરી દબાવો"; return; }
    var o = orders.filter(function (x) { return x.id === btn.getAttribute("data-refund"); })[0];
    btn.disabled = true;
    F.updateDoc(F.doc(S.db, "orders", o.id), { status: "refunded", note: "refund by " + user.email })
      .then(function () { return setPack(o.uid, o.pack, false); })
      .then(refresh)
      .catch(function (e) { console.warn(e); btn.textContent = "ભૂલ: " + (e.code || e.message); });
  }

  function setPack(uid, pack, add) {
    return F.setDoc(F.doc(S.db, "entitlements", uid), {
      packs: add ? F.arrayUnion(pack) : F.arrayRemove(pack), updatedAt: F.serverTimestamp(), note: (add ? "granted" : "removed") + " by " + user.email
    }, { merge: true });
  }

  function manual(add) {
    var who = $("g-who").value.trim(), pack = $("g-pack").value, msg = $("g-msg");
    var say = function (t, ok) { msg.textContent = t; msg.className = "acct-msg " + (ok ? "ok" : "no"); };
    if (!who) return say("ઈમેલ કે ID લખો.");
    var uid = who;
    if (who.indexOf("@") >= 0) {
      var hit = orders.filter(function (o) { return (o.email || "").toLowerCase() === who.toLowerCase(); })[0];
      if (!hit) return say("આ ઈમેલનો કોઈ ઓર્ડર નથી. વિદ્યાર્થી પાસેથી સપોર્ટ ID મંગાવો (મારી પ્રગતિ → મારી ખરીદી).");
      uid = hit.uid;
    }
    if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) return say("ID સાચો લાગતો નથી.");
    setPack(uid, pack, add).then(function () { say((add ? "✓ પેક આપ્યું: " : "✓ પેક કાઢ્યું: ") + uid, true); }, function (e) { say("ભૂલ: " + (e.code || e.message)); });
  }

  function upload() {
    var f = $("u-file").files[0], msg = $("u-msg");
    var say = function (t, ok) { msg.textContent = t; msg.className = "acct-msg " + (ok ? "ok" : "no"); };
    if (!f) return say("પહેલાં ફાઇલ પસંદ કરો.");
    if (f.size > 900000) return say("ફાઇલ બહુ મોટી છે (Firestore માં એક document 1 MB સુધી).");
    f.text().then(function (text) {
      var m;
      try { m = JSON.parse(text); } catch (e) { return say("આ JSON ફાઇલ નથી."); }
      var entry = (window.CATALOG || []).filter(function (c) { return c.id === m.id; })[0];
      if (!m.id || !m.sections || !entry) return say("catalog.js માં આ ટેસ્ટ (" + esc(m.id) + ") નથી.");
      if (!entry.pack) return say(m.id + " ફ્રી ટેસ્ટ છે (catalog.js માં pack નથી).");
      var n = m.sections.reduce(function (k, s) { return k + s.questions.length; }, 0);
      return F.setDoc(F.doc(S.db, "paid", entry.pack, "mocks", m.id), { data: text, title: m.title, questions: n, updatedAt: F.serverTimestamp() })
        .then(function () { say("✓ " + m.id + " અપલોડ થયો (" + n + " પ્રશ્નો).", true); setTimeout(refresh, 800); });
    }).catch(function (e) { say("ભૂલ: " + (e.code || e.message)); });
  }

  function csv() {
    var head = ["created", "paid", "email", "uid", "pack", "amount_inr", "status", "payment_id", "order_id", "method"];
    var iso = function (t) { var x = ms(t); return x ? new Date(x).toISOString() : ""; };
    var lines = [head.join(",")].concat(orders.map(function (o) {
      return [iso(o.createdAt), iso(o.paidAt), o.email, o.uid, o.pack, (o.amount || 0) / 100, o.status, o.paymentId || "", o.id, o.method || ""]
        .map(function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(",");
    }));
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv" }));
    a.download = "safalsetu-orders-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  }
})();
