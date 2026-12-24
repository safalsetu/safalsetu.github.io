// List of mock tests shown on the site. Free mocks: build site/data/<id>.js.
// Paid mocks (pack: "<packId>"): build with build_mock.py --paid and upload on admin.html; never in site/data.
window.CATALOG = [
  {
    id: "cce-01",
    title: "CCE મોક ટેસ્ટ 1",
    desc: "GSSSB CCE પ્રાથમિક પરીક્ષાના વાસ્તવિક પ્રશ્નપત્ર પર આધારિત પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે.",
    questions: 150, minutes: 120, live: true
  },
  { id: "cce-02", title: "CCE મોક ટેસ્ટ 2", desc: "GSSSB CCE ના બીજા સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે.", questions: 150, minutes: 120, live: true, pack: "cce5" },
  { id: "cce-03", title: "CCE મોક ટેસ્ટ 3", desc: "GSSSB CCE ના સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે. સત્તાવાર key માં રદ થયેલો 1 પ્રશ્ન સામેલ નથી.", questions: 149, minutes: 120, live: true, pack: "cce5" },
  { id: "cce-04", title: "CCE મોક ટેસ્ટ 4", desc: "GSSSB CCE ના સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે.", questions: 150, minutes: 120, live: true, pack: "cce5" },
  { id: "cce-05", title: "CCE મોક ટેસ્ટ 5", desc: "GSSSB CCE ના સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે.", questions: 150, minutes: 120, live: true, pack: "cce5" },
  { id: "cce-06", title: "CCE મોક ટેસ્ટ 6", desc: "GSSSB CCE ના સત્તાવાર પ્રશ્નપત્ર પરથી પૂર્ણ મોક ટેસ્ટ, દરેક પ્રશ્નની ગુજરાતી સમજૂતી સાથે. સત્તાવાર key માં રદ થયેલા 2 પ્રશ્નો સામેલ નથી.", questions: 148, minutes: 120, live: true, pack: "cce5" }
];

// Paid packs. The price shown here is for display only: the payment Worker (tools/pay-worker/worker.js
// PACKS) decides what is charged, and test_site.py checks that the two agree.
window.PACKS = {
  cce5: {
    title: "CCE મોક ટેસ્ટ પેક",
    price: 99,
    mocks: 5,
    sale: false, // true once enough mocks of the pack are ready to sell
    desc: "GSSSB CCE પ્રાથમિક પરીક્ષાના 5 પૂર્ણ મોક ટેસ્ટ: દરેકમાં 148 થી 150 પ્રશ્નો (સત્તાવાર key માં રદ થયેલા પ્રશ્નો સિવાય), 120 મિનિટ, −0.25 નેગેટિવ માર્કિંગ, પરિણામ પછી દરેક પ્રશ્નની ગુજરાતી સમજૂતી અને વિભાગવાર વિશ્લેષણ."
  }
};
