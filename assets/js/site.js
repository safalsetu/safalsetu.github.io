/* Safal Setu website: shared helpers for the content pages. */
(function () {
  "use strict";
  var LETTERS = ["A", "B", "C", "D", "E"];

  // English text gets lang="en" so screen readers read it right
  function la(s) { s = String(s || ""); return /[A-Za-z]/.test(s) && !/[\u0A80-\u0AFF]/.test(s) ? ' lang="en"' : ""; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 2600);
  }

  /* Mock data files set window.MOCKS[id]; load one on demand. */
  function loadMock(id) {
    return new Promise(function (resolve, reject) {
      if (window.MOCKS && window.MOCKS[id]) return resolve(window.MOCKS[id]);
      var s = document.createElement("script");
      s.src = "data/" + id + ".js";
      s.onload = function () { (window.MOCKS && window.MOCKS[id]) ? resolve(window.MOCKS[id]) : reject(new Error("no data")); };
      s.onerror = function () { reject(new Error("load failed")); };
      document.head.appendChild(s);
    });
  }
  function flatten(mock) {
    var out = [];
    mock.sections.forEach(function (sec, si) {
      sec.questions.forEach(function (q) { out.push({ q: q, si: si, sec: sec, mock: mock.id }); });
    });
    return out;
  }

  function imgs(mockId, list) {
    return (list || []).map(function (f) {
      return '<img data-q alt="પ્રશ્નની આકૃતિ" loading="lazy" src="assets/q/' + encodeURIComponent(mockId) + "/" + encodeURIComponent(f) + '">';
    }).join("");
  }
  /* Question figures were cut at 2.25x; show them at their printed size. */
  function sizeImgs(root) {
    Array.prototype.forEach.call(root.querySelectorAll("img[data-q]"), function (img) {
      var fit = function () { img.style.width = Math.round(img.naturalWidth / 2.25) + "px"; };
      img.complete && img.naturalWidth ? fit() : img.addEventListener("load", fit);
    });
  }

  /*
   * One question with instant feedback.
   * opts: { item, lang, label, onAnswer(correct, picked) }
   * Returns { setLang(l), answered() }.
   */
  // the correct option(s) for the version shown; "ag" = Gujarati-version answer when the final key differs
  function answerFor(q, lang) { return (lang === "gu" && q.gu && q.ag) ? q.ag : q.a; }

  function question(el, opts) {
    var item = opts.item, q = item.q, picked = null, pickedOk = false, lang = opts.lang || "gu";
    function view() { return (lang === "gu" && q.gu) ? q.gu : q.en; }
    function render() {
      var v = view(), right = answerFor(q, (lang === "gu" && q.gu) ? "gu" : "en");
      var meta = '<div class="qmeta">' + (opts.label ? '<span class="tag gold">' + esc(opts.label) + "</span>" : "") +
        '<span class="tag">' + esc(item.sec.name) + "</span>" + (q.topic ? '<span class="tag">' + esc(q.topic) + "</span>" : "") +
        (q.gu ? '<span style="margin-left:auto" class="langsw" role="group" aria-label="ભાષા">' +
          '<button type="button" data-lang="gu" aria-pressed="' + (lang === "gu") + '">ગુજરાતી</button>' +
          '<button type="button" data-lang="en" aria-pressed="' + (lang === "en") + '">English</button></span>' : "") + "</div>";
      var body = '<div class="qtext"' + la(v.t) + '>' + esc(v.t) + "</div>" + (v.i && v.i.length ? '<div class="qimgs">' + imgs(item.mock, v.i) + "</div>" : "");
      var options = '<div class="opts" role="group" aria-label="વિકલ્પો">' + v.o.map(function (o, k) {
        var cls = "";
        if (picked !== null) cls = right.indexOf(k) >= 0 ? " right" : (k === picked ? " wrong" : "");
        return '<button type="button" class="opt' + cls + '" data-k="' + k + '"' + (picked !== null ? " disabled" : "") + ">" +
          '<span class="l">' + LETTERS[k] + '</span><span class="t"' + la(o.t) + '>' + esc(o.t) + imgs(item.mock, o.i) + "</span></button>";
      }).join("") + "</div>";
      var fb = "";
      if (picked !== null) {
        var ok = pickedOk;
        fb = '<div class="explain" role="status"><span class="verdict ' + (ok ? "ok" : "no") + '">' +
          (ok ? "સાચો જવાબ! 🎉" : "ખોટો જવાબ. સાચો જવાબ: " + right.map(function (k) { return LETTERS[k]; }).join(", ")) + "</span>" +
          (q.exp ? "<p><b>સમજૂતી:</b> " + esc(q.exp) + "</p>" : '<p class="src">જવાબ GSSSB ની સત્તાવાર આન્સર કી મુજબ. આ પ્રશ્નની સમજૂતી હજી ઉમેરાઈ નથી.</p>') +
          '<a class="report" href="' + esc(reportLink(item.id || item.mock + "-" + q.n, v.t)) + '">⚑ ભૂલ જણાવો</a></div>';
      }
      el.innerHTML = meta + body + options + fb;
      sizeImgs(el);
      Array.prototype.forEach.call(el.querySelectorAll(".opt"), function (b) {
        b.addEventListener("click", function () {
          if (picked !== null) return;
          picked = +b.dataset.k;
          pickedOk = right.indexOf(picked) >= 0;   // judged in the language it was answered in
          render();
          if (opts.onAnswer) opts.onAnswer(pickedOk, picked);
        });
      });
      Array.prototype.forEach.call(el.querySelectorAll("[data-lang]"), function (b) {
        b.addEventListener("click", function () { lang = b.dataset.lang; store("ss_lang", lang); render(); });
      });
    }
    render();
    return {
      setLang: function (l) { lang = l; render(); },
      answered: function () { return picked !== null; },
      pick: function (k) { var b = el.querySelector('.opt[data-k="' + k + '"]'); if (b && !b.disabled) b.click(); }
    };
  }

  /* "ભૂલ જણાવો": opens the student's mail app with the question already filled in */
  function reportLink(id, text) {
    return "mailto:support@safalsetu.co.in?subject=" + encodeURIComponent("પ્રશ્નમાં ભૂલ: " + id) +
      "&body=" + encodeURIComponent("પ્રશ્ન ID: " + id + "\nપ્રશ્ન: " + String(text).slice(0, 200) + "\n\nભૂલ શું છે? (જવાબ / સમજૂતી / ભાષા):\n");
  }

  function waLink(text) { return "https://wa.me/?text=" + encodeURIComponent(text); }

  document.addEventListener("DOMContentLoaded", function () {
    var y = document.getElementById("yr");
    if (y) y.textContent = new Date().getFullYear();
  });

  window.SS = { esc: esc, load: load, store: store, toast: toast, loadMock: loadMock, flatten: flatten, question: question, answerFor: answerFor, waLink: waLink, reportLink: reportLink, LETTERS: LETTERS };
})();
