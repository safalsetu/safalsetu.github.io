/* Loads the login code (auth.js and the Firebase SDK, ~720 KB unpacked) only for people who use accounts.
   Pages where nobody needs to log in include this file instead of auth.js; account.html and admin.html
   load auth.js directly. The pack pages use this file too: a signed-out visitor's buy button is a link to
   account.html?next=<pack page> (login happens there), so Firebase is only needed once ss_login is "1".
   auth.js writes ss_login: "1" signed in, "0" signed out.
   The header "લૉગિન" link is a plain link to account.html, where auth.js always loads. */
(function () {
  "use strict";
  var link = document.getElementById("acct-link");
  if (link) link.hidden = false;
  if (!window.SS_FIREBASE) return;
  var state = null;
  try { state = localStorage.getItem("ss_login"); } catch (e) { /* storage blocked */ }
  function load() {
    window.SS_AUTH_OFF = false;
    var s = document.createElement("script");
    s.type = "module"; s.src = "assets/js/auth.js";
    document.body.appendChild(s);
  }
  if (state === "1") return load();
  window.SS_AUTH_OFF = true; // pay.js: no account check on this page
  if (state === "0") return;
  // Logged in before ss_login existed: Firebase keeps its session in this IndexedDB database
  if (window.indexedDB && indexedDB.databases) {
    indexedDB.databases().then(function (list) {
      if (list.some(function (d) { return d.name === "firebaseLocalStorageDb"; })) load();
    }, function () {});
  }
})();
