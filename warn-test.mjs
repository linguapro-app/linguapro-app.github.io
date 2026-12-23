import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-gpu'] })
const page = await browser.newPage()
await page.goto('http://127.0.0.1:8200/admin/', { waitUntil: 'networkidle2', timeout: 60000 })
const result = await page.evaluate(async () => {
  const calls = []
  window.fetch = async (url, opts) => { calls.push(String(url).split('/rpc/')[1] || String(url)); return { ok: true, status: 200, text: async () => '{"ok":true}' } }
  const toasts = []
  const obs = new MutationObserver(() => { const t = document.body.innerText; if (/ما نفعش/.test(t)) toasts.push('error-toast') })
  obs.observe(document.body, { childList: true, subtree: true })
  const mk = (attr, val) => { const b = document.createElement('button'); b.setAttribute(attr, val); b.textContent = 'x'; document.body.appendChild(b); return b }
  const none = mk('data-nothing', '1')
  none.click(); await new Promise(r => setTimeout(r, 300))
  const before = calls.length
  const w = mk('data-warn', '77'); w.click(); await new Promise(r => setTimeout(r, 400))
  const s = mk('data-stop', '77'); s.click(); await new Promise(r => setTimeout(r, 400))
  const ig = mk('data-ignore', '77'); ig.click(); await new Promise(r => setTimeout(r, 400))
  obs.disconnect()
  return { unmatchedFired: before > 0, calls, toasts: toasts.length }
})
console.log(JSON.stringify(result))
await browser.close()
