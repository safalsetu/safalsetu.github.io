/* Anonymous visit counter (GoatCounter: no cookies, no personal data). */
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a.report");
    if (a && window.ssTrack) window.ssTrack("report-question", "ભૂલ જણાવો ક્લિક");
  });
  var ENDPOINT = "https://safalsetu.goatcounter.com/count";
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.protocol === "file:") {
    window.ssTrack = function () {}; return;
  }
  window.goatcounter = { no_onload: false };
  var s = document.createElement("script");
  s.async = true; s.src = "https://gc.zgo.at/count.js"; s.dataset.goatcounter = ENDPOINT;
  document.head.appendChild(s);
  var queue = [];
  window.ssTrack = function (name, title) {
    var ev = { path: name, title: title || name, event: true };
    if (window.goatcounter && window.goatcounter.count) window.goatcounter.count(ev); else queue.push(ev);
  };
  s.onload = function () { queue.forEach(function (e) { window.goatcounter.count(e); }); queue = []; };
})();
