/* Accounts: Google / email login and progress sync (Firebase Auth + Firestore, Mumbai).
   Does nothing until assets/js/firebase-config.js sets window.SS_FIREBASE.
   Data kept per user (users/{uid}): history (mock scores), practice (section progress),
   consentAt / consentVersion. Rules: tools/firestore.rules. */
const V = "13.5.1", CDN = "https://www.gstatic.com/firebasejs/" + V + "/";
const SYNC_KEYS = ["ss_history", "ss_practice"];
const CONSENT_VERSION = "2026-12-30";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function local(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function setLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }

/* JSON with sorted keys: Firestore returns map keys in its own order, so plain JSON.stringify
   would treat the same attempt from the cloud and from this browser as two different attempts. */
function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

/* Merge two score histories {mockId: [attempt, ...]} without duplicating an attempt. */
export function mergeHistory(a, b) {
  a = cleanHistory(a || {}); b = cleanHistory(b || {});
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const seen = new Set(), list = [];
    for (const r of [...(a[id] || []), ...(b[id] || [])]) {
      const k = canon(r);
      if (!seen.has(k)) { seen.add(k); list.push(r); }
    }
    out[id] = list;
  }
  return out;
}

/* Firestore rejects nested arrays: turn section rows [c, w, s] into {c, w, s}. */
export function cleanHistory(h) {
  for (const id of Object.keys(h || {})) {
    for (const r of h[id] || []) {
      if (Array.isArray(r.sec)) r.sec = r.sec.map((x) => (Array.isArray(x) ? { c: x[0], w: x[1], s: x[2] } : x));
    }
  }
  return h;
}

/* Merge practice progress {key: {q, c, sets, last}}: keep the record with more sets (then more questions). */
export function mergePractice(a, b) {
  a = a || {}; b = b || {};
  const out = Object.assign({}, a);
  for (const [k, v] of Object.entries(b)) {
    const x = out[k];
    const better = !x || (v.sets || 0) > (x.sets || 0) || ((v.sets || 0) === (x.sets || 0) && (v.q || 0) > (x.q || 0));
    if (better) out[k] = v;
  }
  return out;
}

const MSG = {
  "auth/invalid-credential": "ઈમેલ કે પાસવર્ડ ખોટો છે.",
  "auth/wrong-password": "ઈમેલ કે પાસવર્ડ ખોટો છે.",
  "auth/user-not-found": "આ ઈમેલથી કોઈ એકાઉન્ટ નથી. નવું એકાઉન્ટ બનાવો.",
  "auth/email-already-in-use": "આ ઈમેલથી એકાઉન્ટ પહેલેથી છે. લૉગિન કરો.",
  "auth/invalid-email": "ઈમેલ સાચો લખો.",
  "auth/weak-password": "પાસવર્ડ ઓછામાં ઓછા 6 અક્ષરનો રાખો.",
  "auth/popup-closed-by-user": "Google વિન્ડો બંધ થઈ ગઈ. ફરી પ્રયાસ કરો.",
  "auth/cancelled-popup-request": "Google વિન્ડો બંધ થઈ ગઈ. ફરી પ્રયાસ કરો.",
  "auth/popup-blocked": "બ્રાઉઝરે Google વિન્ડો રોકી. પૉપ-અપ ચાલુ કરીને ફરી પ્રયાસ કરો.",
  "auth/network-request-failed": "ઇન્ટરનેટ કનેક્શન તપાસો.",
  "auth/too-many-requests": "ઘણા પ્રયાસ થયા. થોડી વાર પછી ફરી પ્રયાસ કરો.",
  "auth/requires-recent-login": "સુરક્ષા માટે ફરી લૉગિન કરો, પછી એકાઉન્ટ ડિલીટ કરો.",
};
const msgOf = (e) => MSG[e && e.code] || "કંઈક ખોટું થયું. ફરી પ્રયાસ કરો.";

window.SSAuth = { mergeHistory, mergePractice, ready: false };

const CFG = window.SS_FIREBASE;
const root = $("acct-root");
if (!CFG) {
  if (root) root.innerHTML = '<div class="box"><h3>એકાઉન્ટ સુવિધા ટૂંક સમયમાં</h3><p>ત્યાં સુધી તમારો સ્કોર અને પ્રગતિ આ જ ફોન કે બ્રાઉઝરમાં સચવાય છે. ટેસ્ટ અને પ્રેક્ટિસ લૉગિન વગર ચાલુ જ છે.</p><a class="btn teal" href="mock-tests.html">મોક ટેસ્ટ જુઓ</a></div>';
} else {
  start().catch((e) => {
    console.warn("accounts unavailable", e);
    if (root) root.innerHTML = '<div class="box"><h3>લૉગિન હમણાં ઉપલબ્ધ નથી</h3><p>ઇન્ટરનેટ તપાસીને પેજ ફરી ખોલો. ટેસ્ટ અને પ્રેક્ટિસ લૉગિન વગર ચાલુ છે.</p></div>';
  });
}

async function start() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(CDN + "firebase-app.js"), import(CDN + "firebase-auth.js"), import(CDN + "firebase-firestore.js")]);
  const app = initializeApp(CFG);
  const auth = A.getAuth(app);
  auth.languageCode = "gu";
  const db = F.getFirestore(app);
  // pay.js, exam.js (paid mocks) and admin.js reuse this Firebase session
  Object.assign(window.SSAuth, { auth, db, A, F });
  window.dispatchEvent(new Event("ss-auth-init"));
  const link = $("acct-link");
  if (link) link.hidden = false;
  let timer = null;

  async function sync(user) {
    const ref = F.doc(db, "users", user.uid);
    const snap = await F.getDoc(ref);
    const remote = snap.exists() ? snap.data() : {};
    const history = mergeHistory(remote.history, local("ss_history"));
    const practice = mergePractice(remote.practice, local("ss_practice"));
    setLocal("ss_history", history);
    setLocal("ss_practice", practice);
    const data = { history, practice, updatedAt: F.serverTimestamp() };
    if (!remote.consentAt && sessionStorage.getItem("ss_consent") === CONSENT_VERSION) {
      data.consentAt = F.serverTimestamp();
      data.consentVersion = CONSENT_VERSION;
    }
    await F.setDoc(ref, data, { merge: true });
    return { tests: Object.values(history).reduce((n, l) => n + l.length, 0), sections: Object.keys(practice).length };
  }

  // keep the cloud copy fresh when a page saves progress through SS.store
  if (window.SS && SS.store) {
    const orig = SS.store;
    SS.store = function (k, v) {
      orig(k, v);
      if (SYNC_KEYS.indexOf(k) >= 0 && auth.currentUser) {
        clearTimeout(timer);
        timer = setTimeout(() => sync(auth.currentUser).catch((e) => console.warn("sync", e)), 1500);
      }
    };
  }

  A.onAuthStateChanged(auth, async (user) => {
    if (link) link.textContent = user ? "મારું એકાઉન્ટ" : "લૉગિન";
    try { localStorage.setItem("ss_login", user ? "1" : "0"); } catch (e) { /* storage blocked */ } // auth-lazy.js
    let stats = null;
    if (user) { try { stats = await sync(user); } catch (e) { console.warn("sync", e); } }
    window.SSAuth.ready = true;
    window.SSAuth.user = user ? user.uid : null;
    if (user) window.dispatchEvent(new Event("ss-synced")); // progress.js re-renders with the merged data
    window.dispatchEvent(new CustomEvent("ss-auth", { detail: user })); // pay.js: purchases follow the login
    if (root) render(user, stats);
    const next = user && root && safeNext();
    if (next) location.replace(next); // came from "લૉગિન કરીને ખરીદો" or a paid test
  });

  // account.html?next=...: only pages of this site, so the link cannot send people elsewhere
  function safeNext() {
    const n = new URLSearchParams(location.search).get("next") || "";
    return /^(pack\.html|admin\.html|test\.html\?id=[a-z0-9-]+)$/.test(n) ? n : "";
  }

  function say(text, ok) {
    const m = $("acct-msg");
    if (m) { m.textContent = text; m.className = "acct-msg " + (text ? (ok ? "ok" : "no") : ""); }
  }

  function render(user, stats) {
    if (user) {
      const name = user.displayName || (user.email || "").split("@")[0];
      root.innerHTML =
        '<div class="box acct-box"><h3>નમસ્તે, ' + esc(name) + '</h3>' +
        '<p class="muted">' + esc(user.email || "") + "</p>" +
        '<ul class="acct-stats"><li><b>' + (stats ? stats.tests : "–") + "</b> મોક ટેસ્ટના સ્કોર</li>" +
        "<li><b>" + (stats ? stats.sections : "–") + "</b> વિભાગની પ્રેક્ટિસ</li></ul>" +
        '<p>તમારા ટેસ્ટ અને પ્રગતિ એકાઉન્ટમાં સચવાઈ ગયાં છે. બીજા ફોનમાં આ જ એકાઉન્ટથી લૉગિન કરશો તો નીચેના ટેસ્ટ અને વિશ્લેષણ ત્યાં પણ દેખાશે.</p>' +
        '<div class="btns"><a class="btn teal" href="mock-tests.html">મોક ટેસ્ટ</a><button class="btn line" id="acct-out" type="button">લૉગઆઉટ</button></div>' +
        '<p id="acct-msg" class="acct-msg" role="status"></p></div>' +
        '<div class="box acct-danger"><h3>એકાઉન્ટ ડિલીટ કરો</h3><p>તમારું એકાઉન્ટ અને તેમાં સચવાયેલી પ્રગતિ કાયમ માટે ભૂંસાઈ જશે. આ ફોનમાંનો સ્કોર અહીં જ રહેશે. ખરીદેલા પેક આ એકાઉન્ટ સાથે જોડાયેલા છે, એટલે ડિલીટ કર્યા પછી તે ખૂલશે નહીં.</p>' +
        '<button class="btn danger" id="acct-del" type="button">એકાઉન્ટ ડિલીટ કરો</button></div>';
      $("acct-out").onclick = () => A.signOut(auth);
      const del = $("acct-del");
      del.onclick = async () => {
        if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "ખાતરી છે? ફરી દબાવો"; return; }
        try {
          await F.deleteDoc(F.doc(db, "users", user.uid));
          await A.deleteUser(user);
        } catch (e) { say(msgOf(e)); del.dataset.armed = ""; del.textContent = "એકાઉન્ટ ડિલીટ કરો"; }
      };
      return;
    }
    root.innerHTML =
      '<div class="box acct-box"><h3>લૉગિન કરો કે નવું એકાઉન્ટ બનાવો</h3>' +
      '<p class="muted">એકાઉન્ટથી તમારો સ્કોર અને પ્રગતિ દરેક ફોનમાં સચવાય છે. ટેસ્ટ અને પ્રેક્ટિસ લૉગિન વગર પણ ચાલુ જ છે.</p>' +
      '<label class="consent"><input type="checkbox" id="acct-ok"> <span>હું સમજું છું કે સફળ સેતુ મારું નામ, ઈમેલ અને ટેસ્ટની પ્રગતિ મારું એકાઉન્ટ ચલાવવા માટે સાચવશે (Google Firebase પર). હું ગમે ત્યારે એકાઉન્ટ ડિલીટ કરી શકું. 18 વર્ષથી નાનો/નાની હોઉં તો મેં માતા-પિતા કે વાલીની સંમતિ લીધી છે. <a href="about.html#privacy">ગોપનીયતા નીતિ</a><br><small>I agree that Safal Setu stores my name, email and test progress to run my account. I can delete it any time. If I am under 18, I have consent from a parent or guardian.</small></span></label>' +
      '<p class="acct-need" id="acct-need" hidden>☝️ આગળ વધવા માટે પહેલાં ઉપરનો box ટિક કરો.</p>' +
      '<button class="btn google" id="acct-google" type="button"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Google થી આગળ વધો</button>' +
      '<div class="or"><span>અથવા ઈમેલથી</span></div>' +
      '<form id="acct-form" class="acct-form" novalidate>' +
      '<label>ઈમેલ<input type="email" id="acct-email" autocomplete="email" required></label>' +
      '<label>પાસવર્ડ (ઓછામાં ઓછા 6 અક્ષર)<input type="password" id="acct-pass" autocomplete="current-password" minlength="6" required></label>' +
      '<div class="btns"><button class="btn teal" type="submit" id="acct-login">લૉગિન</button><button class="btn line" type="button" id="acct-new">નવું એકાઉન્ટ બનાવો</button></div>' +
      '<button class="linkbtn" type="button" id="acct-forgot">પાસવર્ડ ભૂલી ગયા?</button></form>' +
      '<p id="acct-msg" class="acct-msg" role="status"></p></div>';
    const ok = $("acct-ok"), gbtn = $("acct-google"), lbtn = $("acct-login"), nbtn = $("acct-new");
    const box = ok.closest(".consent");
    ok.onchange = () => {
      box.classList.toggle("need", false); $("acct-need").hidden = true;
      if (ok.checked) { sessionStorage.setItem("ss_consent", CONSENT_VERSION); say(""); } else sessionStorage.removeItem("ss_consent");
    };
    // buttons stay enabled; without the tick they explain what is missing (greyed buttons confused users)
    const consented = () => {
      if (ok.checked) return true;
      box.classList.add("need"); $("acct-need").hidden = false;
      box.scrollIntoView({ behavior: "smooth", block: "center" });
      ok.focus({ preventScroll: true });
      say("પહેલાં ઉપરનો સંમતિ box (☐) ટિક કરો, પછી બટન દબાવો.");
      return false;
    };
    const creds = () => [$("acct-email").value.trim(), $("acct-pass").value];
    const filled = () => {
      const [em, pw] = creds();
      if (!em) { say("ઈમેલ લખો."); $("acct-email").focus(); return false; }
      if (pw.length < 6) { say("પાસવર્ડ ઓછામાં ઓછા 6 અક્ષરનો લખો."); $("acct-pass").focus(); return false; }
      return true;
    };
    gbtn.onclick = async () => {
      if (!consented()) return;
      try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); } catch (e) { say(msgOf(e)); }
    };
    $("acct-form").onsubmit = async (ev) => {
      ev.preventDefault();
      if (!consented() || !filled()) return;
      const [em, pw] = creds();
      try { await A.signInWithEmailAndPassword(auth, em, pw); } catch (e) { say(msgOf(e)); }
    };
    nbtn.onclick = async () => {
      if (!consented() || !filled()) return;
      const [em, pw] = creds();
      try {
        const r = await A.createUserWithEmailAndPassword(auth, em, pw);
        A.sendEmailVerification(r.user).catch(() => {});
      } catch (e) { say(msgOf(e)); }
    };
    $("acct-forgot").onclick = async () => {
      const em = $("acct-email").value.trim();
      if (!em) return say("પહેલાં ઈમેલ લખો, પછી આ બટન દબાવો.");
      try { await A.sendPasswordResetEmail(auth, em); say("પાસવર્ડ બદલવાની લિંક ઈમેલમાં મોકલી છે.", true); } catch (e) { say(msgOf(e)); }
    };
  }
}
