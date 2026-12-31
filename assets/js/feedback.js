/* After-mock feedback (owner, 2026-12-31): rating, quick tags and a short note, sent to the Cloudflare Worker
   (tools/pay-worker, POST /feedback) which forwards it to the owner's Telegram. No name, email or phone is asked.
   Once per mock per browser (localStorage ss_fb_done). If sending fails, it waits in ss_fb_queue and is
   retried on the next result screen. */
(function () {
  var WORKER = (window.SS_PAY && SS_PAY.worker) || "https://safalsetu-pay.safalsetu-official.workers.dev";
  var TAGS = [["good_q", "પ્રશ્નો સારા હતા"], ["good_exp", "સમજૂતી ઉપયોગી"], ["wrong_q", "ભૂલવાળો પ્રશ્ન મળ્યો"],
    ["hard", "બહુ અઘરો"], ["easy", "બહુ સહેલો"], ["screen", "screen માં તકલીફ"]];
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function send(item) {
    return fetch(WORKER + "/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); });
  }
  function flush() {
    var q = get("ss_fb_queue", []);
    if (!q.length) return;
    put("ss_fb_queue", []);
    q.forEach(function (item) { send(item).catch(function () { var a = get("ss_fb_queue", []); if (a.length < 10) { a.push(item); put("ss_fb_queue", a); } }); });
  }

  window.ssFeedback = function (info) {
    var box = document.getElementById("r-feedback");
    if (!box) return;
    flush();
    var done = get("ss_fb_done", {});
    if (done[info.mock]) { box.innerHTML = '<p class="fb-thanks">🙏 આ મોક માટે તમારો feedback મળી ગયો છે. આભાર!</p>'; return; }
    var rating = 0, tags = {};
    box.innerHTML =
      '<h2 id="fb-h">આ મોક ટેસ્ટ કેવો લાગ્યો?</h2>' +
      '<p class="note">તમારા સૂચનથી અમે પ્રશ્નો અને સમજૂતી સુધારીએ છીએ. નામ કે ફોન નંબર લખવાની જરૂર નથી.</p>' +
      '<div class="fb-stars" role="radiogroup" aria-labelledby="fb-h">' +
      [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="fb-star" role="radio" aria-checked="false" data-n="' + n + '" aria-label="' + n + ' સ્ટાર">★</button>'; }).join("") +
      '</div><div class="filters fb-tags">' +
      TAGS.map(function (t) { return '<button type="button" class="chip" aria-pressed="false" data-t="' + t[0] + '">' + t[1] + "</button>"; }).join("") +
      '</div><label class="fb-lbl" for="fb-text">શું સુધારવા જેવું છે? (ભૂલવાળો પ્રશ્ન હોય તો તેનો નંબર લખો)</label>' +
      '<textarea id="fb-text" maxlength="500" rows="3" placeholder="અહીં લખો… (મરજિયાત)"></textarea>' +
      '<input type="text" id="fb-web" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="fb-hp">' +
      '<div class="fb-row"><button type="button" class="btn primary" id="fb-send" disabled>Feedback મોકલો</button><span class="note" id="fb-msg">પહેલાં સ્ટાર પસંદ કરો</span></div>';
    var stars = box.querySelectorAll(".fb-star");
    Array.prototype.forEach.call(stars, function (b) {
      b.onclick = function () {
        rating = +b.dataset.n;
        Array.prototype.forEach.call(stars, function (s) { var on = +s.dataset.n <= rating; s.classList.toggle("on", on); s.setAttribute("aria-checked", +s.dataset.n === rating ? "true" : "false"); });
        document.getElementById("fb-send").disabled = false;
        document.getElementById("fb-msg").textContent = "";
      };
    });
    Array.prototype.forEach.call(box.querySelectorAll(".fb-tags .chip"), function (b) {
      b.onclick = function () { tags[b.dataset.t] = !tags[b.dataset.t]; b.classList.toggle("on", tags[b.dataset.t]); b.setAttribute("aria-pressed", tags[b.dataset.t] ? "true" : "false"); };
    });
    document.getElementById("fb-send").onclick = function () {
      if (!rating) return;
      var item = { mock: info.mock, rating: rating, tags: Object.keys(tags).filter(function (k) { return tags[k]; }),
        text: document.getElementById("fb-text").value.trim().slice(0, 500), score: info.score, total: info.total,
        website: document.getElementById("fb-web").value };
      this.disabled = true;
      var finish = function () {
        done[info.mock] = Date.now(); put("ss_fb_done", done);
        box.innerHTML = '<p class="fb-thanks">🙏 આભાર! તમારો feedback નોંધાઈ ગયો છે. તેના પરથી અમે સુધારા કરીશું.</p>';
        if (window.ssTrack) ssTrack("feedback-sent", "મોક feedback મોકલ્યો");
      };
      send(item).then(finish, function () { var q = get("ss_fb_queue", []); if (q.length < 10) { q.push(item); put("ss_fb_queue", q); } finish(); });
    };
  };
})();
