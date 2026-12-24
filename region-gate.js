// The app is not offered in the European Economic Area, the United Kingdom or
// Switzerland: the free translation tier's terms do not allow it there, and the paid
// tier is not being bought. This is a client-side check on a static page. It asks a
// free geo service for the visitor's country and, if that country is on the list,
// replaces the download button with one honest line.
//
// What it is worth, plainly: it stops an ordinary visitor in those countries, and it
// is nothing more. Anyone behind a VPN, anyone with JavaScript off, and anyone who
// types download/LinguaPro.apk straight into the address bar still gets the file. The
// real gate is the country exclusion on the Play listing, where the app will be
// published later; this page is a plain APK, so it has no gate of its own.
//
// The check never blocks on a failure: if both geo services fail or answer slowly, the
// button stays, because refusing a download to everyone because a third party was
// slow would be worse than the leak this closes.
(function () {
  var BLOCK = {
    // the 27 member states
    AT: 1, BE: 1, BG: 1, HR: 1, CY: 1, CZ: 1, DK: 1, EE: 1, FI: 1, FR: 1, DE: 1, GR: 1,
    HU: 1, IE: 1, IT: 1, LV: 1, LT: 1, LU: 1, MT: 1, NL: 1, PL: 1, PT: 1, RO: 1, SK: 1,
    SI: 1, ES: 1, SE: 1,
    // the rest of the EEA, plus the UK and Switzerland
    IS: 1, LI: 1, NO: 1, GB: 1, CH: 1
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn)
    else fn()
  }

  ready(function () {
    var btn = document.getElementById('dlBtn')
    var note = document.getElementById('dlRegion')
    if (!btn || !note) return

    var answered = false

    function block() {
      answered = true
      btn.style.display = 'none'
      note.hidden = false
    }

    function apply(code) {
      if (answered || !code) return
      if (BLOCK[String(code).toUpperCase()]) block()
      else answered = true
    }

    // Two free services, first answer wins, each with a short leash.
    function ask(url, pick) {
      var ctl = window.AbortController ? new AbortController() : null
      var timer = setTimeout(function () { if (ctl) ctl.abort() }, 2500)
      return fetch(url, ctl ? { signal: ctl.signal } : {})
        .then(function (r) { return r.json() })
        .then(function (j) { clearTimeout(timer); return pick(j) })
        .catch(function () { clearTimeout(timer); return null })
    }

    function locate() {
      return ask('https://ipwho.is/', function (j) { return j && j.country_code }).then(function (code) {
        if (code) return code
        return ask('https://ipapi.co/json/', function (j) { return j && j.country })
      })
    }

    locate().then(apply)

    // And again at the moment of the click, so an old answer cannot hand out the file.
    btn.addEventListener('click', function (e) {
      if (answered) return
      e.preventDefault()
      locate().then(function (code) {
        if (code && BLOCK[String(code).toUpperCase()]) block()
        else window.location.href = btn.getAttribute('href')
      })
    })
  })
})()
