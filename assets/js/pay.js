/* Paid packs: buying through Razorpay and showing what a student owns.
   Needs auth.js (Firebase login), catalog.js (PACKS) and pay-config.js (SS_PAY.worker).
   Flow: login -> POST <worker>/order -> Razorpay Checkout -> POST <worker>/verify -> entitlements/{uid} gains the pack.
   The Worker also gets Razorpay's webhook, so a payment still counts if this page closes early.
   Renders into #pack-buy (pack.html) and #purchases (account.html) when they exist. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var PACKS = window.PACKS || {};
  var CFG = window.SS_PAY || {};

  function whenAuth() {
    return new Promise(function (resolve) {
      if (!window.SS_FIREBASE) return resolve(null);
      var A = window.SSAuth;
      if (A && A.ready && A.auth) return resolve(A.auth.currentUser);
      window.addEventListener("ss-auth", function (e) { resolve(e.detail || null); }, { once: true });
    });
  }

  // Packs this account owns, from entitlements/{uid}. ss_packs is only a hint for drawing buttons early.
  function owned() {
    return whenAuth().then(function (user) {
      if (!user) { save("ss_packs", []); return []; }
      var S = window.SSAuth;
      return S.F.getDoc(S.F.doc(S.db, "entitlements", user.uid)).then(function (snap) {
        var packs = snap.exists() ? (snap.data().packs || []) : [];
        save("ss_packs", packs);
        window.dispatchEvent(new CustomEvent("ss-packs", { detail: packs }));
        return packs;
      });
    });
  }

  function myOrders(user) {
    var S = window.SSAuth, F = S.F;
    return F.getDocs(F.query(F.collection(S.db, "orders"), F.where("uid", "==", user.uid))).then(function (qs) {
      var list = [];
      qs.forEach(function (d) { var o = d.data(); o.id = d.id; list.push(o); });
      list.sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); });
      return list;
    });
  }
  function ms(t) { return t && t.toMillis ? t.toMillis() : (t ? Date.parse(t) || 0 : 0); }
  function day(t) { var x = ms(t); return x ? new Date(x).toLocaleDateString("en-GB") : "–"; }

  function api(path, user, body) {
    return user.getIdToken().then(function (token) {
      return fetch(CFG.worker.replace(/\/$/, "") + path, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body)
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.message || ("HTTP " + r.status)); e.code = d.error; throw e; }
        return d;
      });
    });
  }

  function checkoutJs() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = resolve; s.onerror = function () { reject(new Error("checkout")); };
      document.head.appendChild(s);
    });
  }

  // Poll entitlements a few times: the webhook may land a moment after the student returns.
  function waitOwned(pack, tries) {
    return owned().then(function (p) {
      if (p.indexOf(pack) >= 0 || tries <= 0) return p.indexOf(pack) >= 0;
      return new Promise(function (r) { setTimeout(r, 4000); }).then(function () { return waitOwned(pack, tries - 1); });
    });
  }

  function buy(pack, say) {
    return whenAuth().then(function (user) {
      if (!user) { location.href = "account.html?next=" + encodeURIComponent((PACKS[pack] || {}).page || "pack.html"); return; }
      say("ચુકવણી ખોલી રહ્યા છીએ…", "wait");
      var order;
      return api("/order", user, { pack: pack }).then(function (o) { order = o; return checkoutJs(); }).then(function () {
        return new Promise(function (resolve) {
          var rzp = new window.Razorpay({
            key: order.keyId, amount: order.amount, currency: order.currency, order_id: order.orderId,
            name: "સફળ સેતુ", description: order.name, image: location.origin + "/assets/img/logo-512.png",
            prefill: { email: order.email || user.email || "", name: user.displayName || "" },
            notes: { pack: pack }, theme: { color: "#0E5E58" },
            handler: function (resp) {
              say("ચુકવણી મળી. પેક ખોલી રહ્યા છીએ…", "wait");
              api("/verify", user, resp).then(function () { return waitOwned(pack, 0); }, function (e) {
                console.warn("verify", e);
                return waitOwned(pack, 5); // the webhook grants it even when /verify did not get through
              }).then(function (ok) {
                if (ok) {
                  say("✓ ખરીદી પૂરી થઈ. પેકના ટેસ્ટ હવે ખુલ્લા છે.", "ok");
                  if (window.ssTrack) ssTrack("pack-bought-" + pack, "પેક ખરીદ્યું: " + pack);
                } else {
                  say("ચુકવણી મળી ગઈ હોય તો થોડી મિનિટમાં પેક ખૂલશે. પેજ ફરી ખોલો. પૈસા કપાયા હોય અને 30 મિનિટ પછી પણ પેક ન ખૂલે તો નીચેના સંપર્ક પર લખો (Payment ID: " + resp.razorpay_payment_id + ").", "no");
                }
                resolve();
              });
            },
            modal: { ondismiss: function () { say("ચુકવણી અધૂરી રહી. ફરી પ્રયાસ કરવા બટન દબાવો.", "no"); resolve(); } }
          });
          rzp.on("payment.failed", function (r) {
            say("ચુકવણી નિષ્ફળ ગઈ" + (r && r.error && r.error.description ? ": " + r.error.description : "") + ". પૈસા કપાયા હોય તો બેંક 5–7 દિવસમાં પાછા આપે છે.", "no");
          });
          rzp.open();
        });
      }).catch(function (e) {
        if (e.code === "owned") { say("✓ આ પેક તમારી પાસે પહેલેથી છે.", "ok"); return owned(); }
        console.warn("buy", e);
        say("ચુકવણી હમણાં શરૂ ન થઈ. ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.", "no");
      });
    });
  }

  function mocksOf(pack) { return (window.CATALOG || []).filter(function (m) { return m.pack === pack; }); }

  /* ---------- pack.html: the buy box ---------- */
  function renderBuy() {
    var root = $("pack-buy");
    if (!root) return;
    var id = root.getAttribute("data-pack"), p = PACKS[id];
    if (!p) return;
    var ready = mocksOf(id).filter(function (m) { return m.live; });
    var open = !!(CFG.worker && p.sale && window.SS_FIREBASE);
    var head = '<div class="price"><b>₹' + esc(p.price) + "</b><span>એક વખતની ચુકવણી • " + esc(p.mocks) + " મોક ટેસ્ટ</span></div>";
    function draw(user, packs) {
      var mine = packs.indexOf(id) >= 0, body;
      if (mine) {
        body = '<p class="acct-msg ok">✓ આ પેક તમારા એકાઉન્ટમાં છે.</p>' +
          '<div class="btns">' + ready.map(function (m) { return '<a class="btn teal" href="test.html?id=' + encodeURIComponent(m.id) + '">' + esc(m.title) + " →</a>"; }).join("") + "</div>";
      } else if (!open) {
        body = '<button class="btn gold" type="button" disabled>ટૂંક સમયમાં ખરીદી શરૂ થશે</button>' +
          '<p class="muted">ત્યાં સુધી ફ્રી મોક ટેસ્ટ 1 આપો. ખરીદી શરૂ થશે ત્યારે Instagram @safalsetu.official પર જણાવીશું.</p>';
      } else if (!user) {
        body = '<a class="btn gold" href="account.html?next=' + encodeURIComponent(p.page || "pack.html") + '">લૉગિન કરીને ₹' + esc(p.price) + " માં ખરીદો</a>" +
          '<p class="muted">પેક તમારા એકાઉન્ટ સાથે જોડાય છે, એટલે કોઈ પણ ફોનમાં લૉગિન કરીને ટેસ્ટ આપી શકશો.</p>';
      } else {
        body = '<button class="btn gold" type="button" id="buy-btn">₹' + esc(p.price) + " ચૂકવો (UPI / કાર્ડ / નેટ બેંકિંગ)</button>" +
          '<p class="muted">લૉગિન: ' + esc(user.email || "") + ". ચુકવણી Razorpay થી સુરક્ષિત થાય છે; કાર્ડ કે UPI ની વિગત સફળ સેતુ પાસે આવતી નથી.</p>";
      }
      root.innerHTML = head + body + '<p id="buy-msg" class="acct-msg" role="status"></p>';
      stickyBar(root, open && !mine ? p : null);
      var btn = $("buy-btn");
      if (btn) btn.onclick = function () {
        btn.disabled = true;
        buy(id, function (t, kind) { var m = $("buy-msg"); m.textContent = t; m.className = "acct-msg " + (kind || ""); })
          .then(function () { btn.disabled = false; return owned(); })
          .then(function (packs) { if (packs.indexOf(id) >= 0) whenAuth().then(function (u) { draw(u, packs); }); });
      };
    }
    draw(null, load("ss_packs") || []);
    if (window.SS_FIREBASE) whenAuth().then(function (user) {
      return (user ? owned() : Promise.resolve([])).then(function (packs) { draw(user, packs); });
    }).catch(function (e) { console.warn("pack", e); });
  }

  // Phones: price and buy button stay above the tab bar while the buy box is off screen
  function stickyBar(root, p) {
    var bar = $("buybar");
    if (!p) { if (bar) { bar.remove(); document.body.classList.remove("has-buybar"); } return; }
    if (bar || !window.IntersectionObserver) return;
    bar = document.createElement("div");
    bar.id = "buybar"; bar.className = "buybar";
    bar.innerHTML = "<div><b>₹" + esc(p.price) + "</b><small>" + esc(p.mocks) + ' મોક ટેસ્ટ, એક વખતની ચુકવણી</small></div><button class="btn gold sm" type="button">ખરીદો →</button>';
    document.body.appendChild(bar);
    document.body.classList.add("has-buybar");
    bar.querySelector("button").onclick = function () {
      if (window.ssTrack) ssTrack("click-buybar", "નીચેનું ખરીદો બટન");
      root.scrollIntoView({ block: "center", behavior: "smooth" });   // payment messages appear in the box
      var go = root.querySelector(".btn.gold");
      if (go && !go.disabled) go.click();
    };
    new IntersectionObserver(function (es) { bar.classList.toggle("on", !es[es.length - 1].isIntersecting); }).observe(root);
  }

  /* ---------- account.html: મારી ખરીદી ---------- */
  function renderPurchases(user) {
    var root = $("purchases");
    if (!root) return;
    var band = root.closest("section");
    if (!user) { root.innerHTML = ""; root.hidden = true; if (band) band.hidden = true; return; }
    Promise.all([owned(), myOrders(user).catch(function (e) { console.warn("orders", e); return []; })]).then(function (r) {
      var packs = r[0], orders = r[1].filter(function (o) { return o.status !== "created"; });
      var cards = packs.map(function (id) {
        var p = PACKS[id] || { title: id };
        var links = mocksOf(id).filter(function (m) { return m.live; }).map(function (m) {
          return '<a class="btn teal sm" href="test.html?id=' + encodeURIComponent(m.id) + '">' + esc(m.title) + "</a>";
        }).join("");
        return '<div class="buy-own"><b>✓ ' + esc(p.title) + "</b><div class=\"btns\">" + links + "</div></div>";
      }).join("");
      var rows = orders.map(function (o) {
        var st = o.status === "paid" ? "ચુકવણી થઈ" : o.status === "refunded" ? "પૈસા પાછા આપ્યા" : esc(o.status);
        return "<tr><td>" + day(o.paidAt || o.createdAt) + "</td><td>" + esc((PACKS[o.pack] || {}).title || o.pack) +
          '</td><td class="n">₹' + esc((o.amount || 0) / 100) + "</td><td>" + st + "</td></tr>";
      }).join("");
      root.hidden = false; if (band) band.hidden = false;
      root.innerHTML = '<div class="box"><h3>મારી ખરીદી</h3>' +
        (cards || '<p class="muted">હજી કોઈ પેક ખરીદ્યું નથી.</p>' + Object.keys(PACKS).filter(function (k) { return PACKS[k].sale; }).map(function (k) { return '<a class="btn gold sm" href="' + esc(PACKS[k].page || "pack.html") + '">' + esc(PACKS[k].title) + " જુઓ</a>"; }).join(" ")) +
        (rows ? '<div class="scroll"><table class="table"><thead><tr><th>તારીખ</th><th>પેક</th><th class="n">રકમ</th><th>સ્થિતિ</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : "") +
        '<p class="src">સપોર્ટ માટે તમારો ID: <code>' + esc(user.uid) + "</code></p></div>";
    });
  }

  // Tell the Worker once per account and browser that this email has an account (members/{key}),
  // so deleting the account and signing up again does not count as a new user for an offer.
  var seenBusy = {};
  function noteSeen(user) {
    if (!user || !CFG.worker || seenBusy[user.uid]) return;
    var done = load("ss_seen");
    if (!Array.isArray(done)) done = [];
    if (done.indexOf(user.uid) >= 0) return;
    seenBusy[user.uid] = true;
    api("/seen", user, {}).then(function () {
      var now = load("ss_seen");
      now = Array.isArray(now) ? now : [];
      if (now.indexOf(user.uid) < 0) now.push(user.uid);
      save("ss_seen", now.slice(-5));
    }, function () { seenBusy[user.uid] = false; }); // failed: try again on the next page
  }
  if (window.SS_FIREBASE) {
    window.addEventListener("ss-auth", function (e) { noteSeen(e.detail); });
    if (window.SSAuth && window.SSAuth.ready && window.SSAuth.auth) noteSeen(window.SSAuth.auth.currentUser);
  }

  window.SSPay = { owned: owned, buy: buy, whenAuth: whenAuth };
  renderBuy();
  if ($("purchases")) {
    window.addEventListener("ss-auth", function (e) { renderPurchases(e.detail); });
    if (window.SSAuth && window.SSAuth.ready && window.SSAuth.auth) renderPurchases(window.SSAuth.auth.currentUser);
  }
  if (window.SS_FIREBASE && !window.SS_AUTH_OFF && !$("pack-buy") && !$("purchases")) owned().catch(function () {}); // refresh the hint (mock-tests.html)
})();
