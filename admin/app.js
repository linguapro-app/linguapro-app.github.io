// LinguaPro admin panel. Identity is the Supabase session; every read and write goes
// through an RPC that asks the server who is calling. Nothing here decides on its own
// whether a person may see something.
const SB = 'https://fuzvmonlojxexgluwlen.supabase.co';
const KEY = 'sb_publishable__C9Cu5yG8SwQigsnyrbhHw_ls2XYb_p';
const STORE = 'lp_admin_session';

const app = document.getElementById('app');
const S = { session: null, me: null, view: 'boot', tab: 'open', report: null, account: null, q: '', note: '' };

/* ---------- plain Arabic for the auth failures people actually hit ---------- */
// The provider answers in English, sometimes mixed. Nothing English reaches the screen:
// every known failure gets one Arabic line and the next step, the rest get a plain one.
function authMsg(e) {
  const raw = String((e && (e.message || e.error || e.msg)) || '');
  const low = raw.toLowerCase();
  if (low.includes('email not confirmed') || low.includes('email_not_confirmed')) {
    return 'الإيميل لسه ما اتأكدش. افتح الرسالة، وخُد الكود الـ6 أرقام اللي فيها، واكتبه في صفحة «أول مرة؟» وهتدخل على طول.';
  }
  if (low.includes('invalid login credentials') || low.includes('invalid_grant') || low.includes('invalid password')) {
    return 'الإيميل أو كلمة السر غلط. جرّب تاني، أو استخدم رابط تغيير كلمة السر.';
  }
  if (low.includes('user not found') || low.includes('user_not_found') || low.includes('no such user')) {
    return 'مفيش حساب بالإيميل ده. اعمل كلمة سر الأول من صفحة «أول مرة؟».';
  }
  if (low.includes('too many') || low.includes('rate limit') || low.includes('429') || low.includes('over_email_send_rate_limit')) {
    return 'محاولات كتير ورا بعض. استنى دقيقة وبعدها جرّب تاني.';
  }
  if (low.includes('signup') && low.includes('disabled')) {
    return 'التسجيل مقفول دلوقتي.';
  }
  return 'الدخول مش مظبوط دلوقتي. جرّب تاني بعد شوية.';
}

/* ---------- server ---------- */
async function authCall(path, body, token) {
  const r = await fetch(SB + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body || {})
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.error_description || j.error || ('http ' + r.status));
  return j;
}

async function signIn(email, password) {
  const j = await authCall('/auth/v1/token?grant_type=password', { email, password });
  S.session = { access: j.access_token, refresh: j.refresh_token, at: Date.now(), email: j.user && j.user.email };
  localStorage.setItem(STORE, JSON.stringify(S.session));
  return S.session;
}

async function refreshSession() {
  if (!S.session || !S.session.refresh) throw new Error('no session');
  const j = await authCall('/auth/v1/token?grant_type=refresh_token', { refresh_token: S.session.refresh });
  S.session = { access: j.access_token, refresh: j.refresh_token, at: Date.now(), email: j.user && j.user.email };
  localStorage.setItem(STORE, JSON.stringify(S.session));
  return S.session;
}

function signOut() {
  S.session = null; S.me = null;
  localStorage.removeItem(STORE);
  go('login');
}

async function rpc(name, args) {
  const call = async () => {
    const r = await fetch(SB + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + S.session.access },
      body: JSON.stringify(args || {})
    });
    if (r.status === 401) return { __retry: true };
    const txt = await r.text();
    if (!r.ok) {
      // The detail stays in the console for whoever is debugging; the screen gets Arabic.
      try { console.error('rpc ' + name + ' ' + r.status, txt); } catch (e) {}
      const e = new Error('server');
      e.detail = txt;
      e.status = r.status;
      throw e;
    }
    return txt ? JSON.parse(txt) : null;
  };
  let out = await call();
  if (out && out.__retry) { await refreshSession(); out = await call(); }
  return out;
}

/* ---------- small helpers ---------- */
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const pad = (n) => String(n).padStart(2, '0');
function when(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  const same = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (same) return 'اليوم ' + hm;
  if (d.toDateString() === y.toDateString()) return 'امبارح ' + hm;
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
}
function day(iso) { if (!iso) return ''; const d = new Date(iso); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (s) => '<span class="iso">' + esc(s) + '</span>';
function who(name, anonymous, id, email) {
  if (name) return esc(name);
  if (anonymous) return 'مستخدم مجهول ' + iso('#' + String(id || '').slice(0, 4));
  if (email) return '<span class="iso">' + esc(email) + '</span>';
  return 'حساب ' + iso('#' + String(id || '').slice(0, 4));
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2200);
}
// The masked message keeps one star group per removed word, so the original can be shown
// with exactly those words struck: same order, same count.
function marked(original, received) {
  if (!original) return '';
  const o = original.split(/\s+/).filter(Boolean);
  const r = received ? received.split(/\s+/).filter(Boolean) : [];
  return o.map((w, i) => (r[i] && /^\*+$/.test(r[i])) ? '<s>' + esc(w) + '</s>' : esc(w)).join(' ');
}
const removedCount = (received) => (String(received || '').split(/\s+/).filter((w) => /^\*+$/.test(w)).length);

/* ---------- shell ---------- */
function nav(active) {
  if (!S.me) return '';
  const items = S.me.role === 'owner'
    ? [['numbers', '▦', 'الأرقام'], ['reports', '⚑', 'البلاغات'], ['accounts', '◍', 'الحسابات'], ['checks', '⌕', 'سجل الفحص'], ['notices', '✉', 'رسالة للناس']]
    : [['reports', '⚑', 'البلاغات']];
  return '<div class="nav">' + items.map(([v, ic, label]) =>
    '<div data-go="' + v + '" class="' + (active === v ? 'on' : '') + '"><span class="ic">' + ic + '</span>' + label + '</div>'
  ).join('') + '</div>';
}
function header(title, sub) {
  return '<div class="top"><div class="brand">LINGUAPRO · الإدارة</div><h1>' + esc(title) + '</h1>' +
    (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
}

function go(view, opts) {
  S.view = view;
  if (opts) Object.assign(S, opts);
  document.body.classList.toggle('nonav', view === 'login' || view === 'boot');
  render();
  window.scrollTo(0, 0);
}

/* ---------- views ---------- */
function when(iso) {
  try { const d = new Date(iso); return d.toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso || ''); }
}

function failed(line) {
  return header('مش شغال دلوقتي', '') + '<main><div class="card" style="text-align:center;padding:22px">' +
    '<div style="font-size:15px;font-weight:700;color:#22255C">' + esc(line) + '</div>' +
    '<button class="b" style="margin-top:14px" data-act="reload">جرّب تاني</button></div></main>';
}

function viewLogin(err, note) {
  return '<div class="center"><div style="font-size:13px;font-weight:700;color:#0E9A6E;letter-spacing:.6px">LINGUAPRO</div>' +
    '<div style="font-size:26px;font-weight:800;margin-top:8px">لوحة الإدارة</div>' +
    '<div style="font-size:13.5px;color:rgba(34,37,92,.55);margin-top:6px">للدعم والإشراف بس</div></div>' +
    '<div style="padding:26px 22px 0"><div class="card" style="padding:18px">' +
    (note ? '<div class="ok">' + esc(note) + '</div>' : '') +
    (err ? '<div class="err">' + esc(err) + '</div>' : '') +
    '<div class="label">الإيميل</div><input id="email" type="email" inputmode="email" autocomplete="username" dir="ltr" value="linguapro.support@gmail.com">' +
    '<div class="label">كلمة السر</div><input id="pass" type="password" autocomplete="current-password">' +
    '<button class="b" style="margin-top:6px" data-act="login">دخول</button>' +
    '<div style="text-align:center;font-size:13px;font-weight:700;color:rgba(34,37,92,.55);margin-top:12px">' +
    '<a href="setup.html" style="color:inherit;text-decoration:none">نسيت كلمة السر أو أول مرة؟</a></div></div>' +
    '<div class="note" style="text-align:center;padding:0 8px">الدخول محسوب على السيرفر. أي حساب مش في قايمة الإدارة بيترفض قبل ما يشوف أي بيانات.</div></div>';
}

async function viewNumbers() {
  const n = await rpc('admin_numbers');
  if (!n) return notAllowed();
  const shadow = n.shadow;
  return header('الأرقام', 'آخر تحديث: دلوقتي') + '<main>' +
    '<div class="tiles">' +
      '<div class="tile"><div class="n">' + n.accounts + '</div><div class="k">حسابات</div></div>' +
      '<div class="tile amber"><div class="n">' + n.open_reports + '</div><div class="k">بلاغات مفتوحة</div></div>' +
      '<div class="tile"><div class="n">' + n.warnings + '</div><div class="k">تحذيرات</div></div>' +
      '<div class="tile bad"><div class="n">' + n.blocked + '</div><div class="k">حساب موقوف</div></div>' +
    '</div>' +
    '<div class="card"><div class="name">الفلتر</div>' +
      '<div class="seg"><div data-act="shadow-on" class="' + (shadow ? 'on' : '') + '">يسجّل بس</div>' +
      '<div data-act="shadow-off" class="' + (!shadow ? 'on' : '') + '">يحذّر ويوقف</div></div>' +
      '<div class="note" style="margin-top:10px">' + (shadow
        ? 'دلوقتي: كل حاجة بتتسجّل، ومفيش تحذير ولا إيقاف تلقائي. القرار من صفحة البلاغات، واحد واحد.'
        : 'دلوقتي: الماسك شغال، والتحذير والإيقاف بياخدوا قرارهم لوحدهم بعد ' + n.warn_after + ' مرة في ' + n.window_days + ' يوم.') +
      '</div></div>' +
    '<div class="card"><div class="label">آخر ٧ أيام</div>' +
      '<div class="rowq"><span>مرات الفلتر</span><span class="v">' + n.screened_7d + '</span></div>' +
      '<div class="rowq"><span>تحذيرات اتبعتت</span><span class="v">' + n.warned_7d + '</span></div>' +
    '</div></main>' + nav('numbers');
}

function notAllowed() {
  return header('مش مسموح') + '<main><div class="card"><div class="note">الحساب ده مش في قايمة الإدارة، أو صلاحيته مش كافية للشاشة دي.</div>' +
    '<div class="act"><button class="b sub" data-act="signout">تسجيل الخروج</button></div></div></main>';
}

async function viewReports() {
  const list = await rpc('admin_reports');
  if (!list) return notAllowed();
  const open = list.filter((r) => !r.handled_at);
  const done = list.filter((r) => r.handled_at);
  const rows = S.tab === 'open' ? open : done;
  const card = (r) => {
    const msg = (r.messages || []).filter((m) => m.from_reported).slice(-1)[0] || {};
    return '<div class="card" data-report="' + r.id + '">' +
      '<div class="head"><div><div class="name">' + who(r.reporter_name, r.reporter_anonymous, r.reporter_id, null) + '</div>' +
      '<div class="meta">' + who(r.reported_name, r.reported_anonymous, r.reported_id, r.reported_email) + ' · ' + when(r.at) + '</div></div>' +
      '<div class="pill ' + (r.handled_at ? 'done' : 'wait') + '">' + (r.handled_at ? 'مقفول' : 'مفتوح') + '</div></div>' +
      '<div class="quote"><div class="t">اللي وصل للطرف التاني</div><div class="m">' + esc(msg.text || '—') + '</div></div></div>';
  };
  return header('البلاغات') + '<main>' +
    '<div class="tabs"><button class="tab ' + (S.tab === 'open' ? 'on' : '') + '" data-act="tab-open">مفتوحة ' + open.length + '</button>' +
    '<button class="tab ' + (S.tab === 'done' ? 'on' : '') + '" data-act="tab-done">مقفولة</button></div>' +
    (rows.length ? rows.map(card).join('')
      : '<div class="empty"><div class="big">مفيش بلاغات هنا</div><div class="note">أي بلاغ جديد بيوصل في التاب التاني على طول.</div></div>') +
    '</main>' + nav('reports');
}

async function viewReport() {
  const r = await rpc('admin_report', { p_report: S.report });
  if (!r) return notAllowed();
  const msgs = (r.messages || []).filter((m) => m.from_reported);
  const m = msgs.slice(-1)[0] || {};
  const cut = removedCount(m.text);
  return '<div class="top" style="display:flex;align-items:center;gap:10px"><button class="back" data-go="reports">›</button>' +
    '<div><h1 style="font-size:20px">بلاغ ' + iso('#' + r.id) + '</h1></div></div><main>' +
    '<div class="card"><div class="label">اللي كتبه' + (cut ? '، واللي اتشال منه ' + cut + ' كلمة' : '') + '</div>' +
      '<div style="font-size:17px;line-height:1.9;margin-top:2px">' + (m.orig ? marked(m.orig, m.text) : esc(m.text || '—')) + '</div>' +
      '<div class="quote" style="margin-top:12px"><div class="t">اللي وصل للطرف التاني</div><div class="m">' + esc(m.text || '—') + '</div></div>' +
      (m.orig ? '' : '<div class="note" style="margin-top:10px">مفيش أصل محفوظ للمرسالة دي، فاللي فوق هو اللي وصل.</div>') +
      '<div class="note" style="margin-top:10px">الأصل مش بيتبعت للطرف التاني ولا بيظهر في الشات. ده سجل الحالة بس.</div></div>' +
    '<div class="card">' +
      '<div class="rowq"><span>المُبلِّغ</span><span class="v">' + who(r.reporter_name, r.reporter_anonymous, r.reporter_id, null) + '</span></div>' +
      '<div class="rowq"><span>على</span><span class="v">' + who(r.reported_name, r.reported_anonymous, r.reported_id, r.reported_email) + '</span></div>' +
      '<div class="rowq"><span>الوقت</span><span class="v">' + when(r.at) + '</span></div>' +
      (m.filter ? '<div class="rowq"><span>الفلتر شاف</span><span class="v">' + esc(m.filter) + '</span></div>' : '') +
      '<div class="rowq"><span>تحذيرات قبل كده</span><span class="v">' + r.reported_warnings + '</span></div>' +
    '</div>' +
    (r.handled_at
      ? '<div class="card"><div class="note">البلاغ اتقفل: ' + esc(r.action || '') + ' · ' + when(r.handled_at) + '</div>' +
        '<div class="act"><button class="b sub" data-go="reports">رجوع للبلاغات</button></div></div>'
      : '<div class="act"><button class="b" data-act="warn">تحذير</button>' +
        '<button class="b stopfill" data-act="block">إيقاف الحساب</button>' +
        '<button class="b sub" data-act="ignore">تجاهل البلاغ</button></div>') +
    '</main>' + nav('reports');
}

async function viewAccounts() {
  const list = await rpc('admin_find_accounts', { p_q: S.q });
  if (!list) return notAllowed();
  const card = (u) => '<div class="card" data-account="' + u.id + '">' +
    '<div class="head"><div><div class="name">' + who(u.name, u.anonymous, u.id, u.email) + '</div>' +
    '<div class="meta">' + (u.warnings ? u.warnings + ' تحذير' : 'من غير تحذيرات') + (u.blocked ? ' · موقوف' : '') + '</div></div>' +
    (u.blocked ? '<div class="pill stop">موقوف</div>' : '') + '</div></div>';
  return header('الحسابات') + '<main>' +
    '<div class="card"><input id="q" placeholder="دوّر بالإيميل أو الاسم" value="' + esc(S.q) + '">' +
    '<button class="b" data-act="search">دوّر</button></div>' +
    (list.length ? list.map(card).join('') : '<div class="empty"><div class="big">مفيش نتايج</div><div class="note">جرّب جزء من الإيميل أو الاسم.</div></div>') +
    '</main>' + nav('accounts');
}

async function viewAccount() {
  const a = await rpc('admin_account', { p_user: S.account });
  if (!a) return notAllowed();
  const w = a.warnings || [];
  return '<div class="top" style="display:flex;align-items:center;gap:10px"><button class="back" data-go="accounts">›</button>' +
    '<div><h1 style="font-size:20px">' + who(a.name, a.anonymous, a.id, a.email) + '</h1>' +
    '<div class="mail">' + esc(a.email || '') + '</div></div></div><main>' +
    '<div class="tiles"><div class="tile amber"><div class="n">' + w.length + '</div><div class="k">تحذيرات</div></div>' +
    '<div class="tile' + (a.blocked ? ' bad' : '') + '"><div class="n">' + (a.blocked ? 'أيوه' : 'لأ') + '</div><div class="k">موقوف</div></div></div>' +
    '<div class="card"><div class="label">آخر التحذيرات</div>' +
      (w.length ? w.slice(0, 8).map((x) => '<div class="rowq"><span>' + when(x.at) + ' · ' +
        (x.removed ? 'اتشال منها ' + x.removed + ' كلمة' : 'تحذير') + '</span>' +
        '<span class="v"><button class="b sub bad" style="padding:0" data-del-warning="' + x.id + '">حذف</button></span></div>').join('')
        : '<div class="note" style="padding:6px 0">مفيش تحذيرات.</div>') + '</div>' +
    '<div class="card"><div class="label">بيانات الحساب</div>' +
      '<div class="rowq"><span>اتعمل</span><span class="v">' + day(a.created_at) + '</span></div>' +
      '<div class="rowq"><span>آخر دخول</span><span class="v">' + (a.last_sign_in_at ? when(a.last_sign_in_at) : '—') + '</span></div>' +
      '<div class="rowq"><span>بلاغات عليه</span><span class="v">' + a.reports_against + '</span></div>' +
      '<div class="rowq"><span>رسايل بعتها</span><span class="v">' + a.messages_sent + '</span></div></div>' +
    '<div class="act">' + (a.blocked
      ? '<button class="b" data-act="lift">رفع الإيقاف</button>'
      : '<button class="b stopfill" data-act="block-user">إيقاف الحساب</button>') +
      '<button class="b sub" data-go="accounts">رجوع</button></div>' +
    '</main>' + nav('accounts');
}

// Every check the server ran on a chat message, pass included. The point of the page is
// that a silent pass is visible: the text that went in, what came back, and the decision.
async function viewChecks() {
  let list;
  try { list = await rpc('admin_checks', { p_q: S.q }); } catch (e) { return failed('سجل الفحص مش راضي يتحمل دلوقتي. جرّب تحدّث الصفحة.'); }
  if (!list) return notAllowed();
  const row = (c) => {
    const decided = c.tier === 'none' ? 'عدّى' : (c.tier === 'escalate' ? 'بيتحسب' : c.tier === 'block' ? 'وقف' : 'تنجيم');
    const tag = c.tier === 'none' ? 'pill' : 'pill stop';
    return '<div class="card">' +
      '<div class="head"><div><div class="meta" dir="ltr" style="text-align:right">' + esc(when(c.at)) + ' · ' + esc(c.who || '') + '</div></div>' +
      '<div class="' + tag + '">' + decided + '</div></div>' +
      '<div style="margin-top:8px;font-size:14px;font-weight:700;color:#22255C">' + esc(c.original) + '</div>' +
      (c.masked !== c.original ? '<div style="margin-top:4px;font-size:13px;color:rgba(34,37,92,.6)">اللي الطرف التاني شافه: ' + esc(c.masked) + '</div>' : '') +
      '<div style="margin-top:6px;font-size:12px;color:rgba(34,37,92,.5)">' +
        (c.term ? 'الكلمة: ' + esc(c.term) + ' · ' : '') + 'المستوى: ' + esc(c.tier) + (c.category ? ' · ' + esc(c.category) : '') + (c.shadow ? ' · shadow' : '') +
      '</div>' +
      '<div class="act" style="margin-top:10px">' + (c.action
        ? '<div class="pill">' + (c.action === 'warned' ? 'اتحذّر' : c.action === 'stopped' ? 'اتوقف' : 'اتجاهل') + '</div>'
        : '<button class="b sub" data-warn="' + c.id + '">تحذير</button>' +
          '<button class="b sub" data-stop="' + c.id + '">إيقاف</button>' +
          '<button class="b sub" data-ignore="' + c.id + '">تجاهل</button>') + '</div>' +
      '</div>';
  };
  return header('سجل الفحص', 'كل رسالة في الشات، واللي الفلتر عمله بيها') + '<main>' +
    '<div class="card"><input id="q" placeholder="دوّر بكلمة من الرسالة" value="' + esc(S.q) + '">' +
    '<button class="b" data-act="checks-search">دوّر</button></div>' +
    (list.length ? list.map(row).join('') : '<div class="empty"><div class="big">مفيش فحوصات</div><div class="note">أول رسالة في الشات هتظهر هنا، عدّت أو اتنجمت.</div></div>') +
    '</main>' + nav('checks');
}

async function viewNotices() {
  let list;
  try { list = await rpc('admin_notices'); } catch (e) { return failed('الرسايل مش راضية تتحمل دلوقتي. جرّب تحدّث الصفحة.'); }
  if (!list) return notAllowed();
  return header('رسالة للناس', 'بتظهر في الجرس عند كل المستخدمين') + '<main>' +
    '<div class="card">' +
      '<div class="label">نوع الرسالة</div>' +
      '<div class="seg"><div data-kind="update" class="' + (S.kind !== 'maintenance' && S.kind !== 'warning' ? 'on' : '') + '">تحديث</div>' +
      '<div data-kind="maintenance" class="' + (S.kind === 'maintenance' ? 'on' : '') + '">صيانة</div>' +
      '<div data-kind="warning" class="' + (S.kind === 'warning' ? 'on' : '') + '">تحذير</div></div>' +
      '<div class="label" style="margin-top:12px">العنوان</div><input id="nt" maxlength="80">' +
      '<div class="label">النص</div><textarea id="nb" maxlength="600"></textarea>' +
      '<button class="b" data-act="send-notice">ابعت للكل</button>' +
      '<div class="note" style="margin-top:10px">مفيش إيميل ومفيش إشعار على الموبايل. الرسالة بتظهر جوه التطبيق في الجرس، وبتفضل هناك لحد ما تتحذف.</div>' +
    '</div>' +
    '<div class="card"><div class="label">الرسايل اللي اتبعتت</div>' +
      (list.length ? list.map((n) => '<div class="rowq"><span>' + esc(n.title) + ' · ' + when(n.at) + '</span>' +
        '<span class="v"><button class="b sub bad" style="padding:0" data-del-notice="' + n.id + '">حذف</button></span></div>').join('')
        : '<div class="note" style="padding:6px 0">مفيش رسايل لسه.</div>') +
      '<div class="note" style="margin-top:10px">الحذف بيشيلها من قايمة الكل، مش من عند حد واحد.</div></div>' +
    '</main>' + nav('notices');
}

/* ---------- render ---------- */
async function render() {
  try {
    if (S.view === 'boot') { app.innerHTML = '<div class="center"><div class="note">لحظة…</div></div>'; return; }
    if (S.view === 'login') { app.innerHTML = viewLogin(S.err, S.note); S.err = ''; S.note = ''; return; }
    let html;
    if (S.view === 'numbers') html = await viewNumbers();
    else if (S.view === 'reports') html = await viewReports();
    else if (S.view === 'report') html = await viewReport();
    else if (S.view === 'accounts') html = await viewAccounts();
    else if (S.view === 'account') html = await viewAccount();
    else if (S.view === 'checks') html = await viewChecks();
    else if (S.view === 'notices') html = await viewNotices();
    else html = viewLogin();
    app.innerHTML = html;
  } catch (e) {
    // Whatever the server said, the page says one plain sentence and offers the two ways out.
    try { console.error('render', S.view, e && e.detail ? e.detail : e); } catch (x) {}
    app.innerHTML = header('حصلت مشكلة') + '<main><div class="card" style="text-align:center;padding:22px">' +
      '<div style="font-size:15px;font-weight:700;color:#22255C">الصفحة دي مش راضية تتحمل دلوقتي. جرّب تاني بعد شوية.</div>' +
      '<div class="act" style="margin-top:14px"><button class="b" data-act="reload">جرّب تاني</button>' +
      '<button class="b sub" data-act="signout">تسجيل الخروج</button></div></div></main>';
  }
}

/* ---------- actions ---------- */
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-go],[data-act],[data-report],[data-account],[data-del-warning],[data-del-notice],[data-kind],[data-warn],[data-stop],[data-ignore]');
  if (!el) return;
  try {

  if (el.dataset.kind) { S.kind = el.dataset.kind; render(); return; }

  if (el.dataset.report) { go('report', { report: Number(el.dataset.report) }); return; }
  if (el.dataset.account) { go('account', { account: el.dataset.account }); return; }

  if (el.dataset.go) { go(el.dataset.go); return; }

  if (el.dataset.delWarning) {
    if (!confirm('تحذف التحذير ده؟')) return;
    await rpc('admin_delete_warning', { p_id: Number(el.dataset.delWarning) });
    toast('التحذير اتشال'); render(); return;
  }
  if (el.dataset.delNotice) {
    if (!confirm('تحذف الرسالة دي من قايمة الكل؟')) return;
    await rpc('admin_notice_delete', { p_id: Number(el.dataset.delNotice) });
    toast('الرسالة اتشالت'); render(); return;
  }

  if (el.dataset.warn) {
    if (!confirm('تحذير الحساب ده على الرسالة دي؟')) return;
    const r = await rpc('admin_warn_check', { p_check: Number(el.dataset.warn) });
    toast(r && r.ok ? 'التحذير راح للحساب' : 'ما نفعش، جرّب تاني'); render(); return;
  }
  if (el.dataset.stop) {
    if (!confirm('إيقاف الحساب ده؟ هيتقفل عليه الشات.')) return;
    const r = await rpc('admin_stop_check', { p_check: Number(el.dataset.stop), p_reason: 'من سجل الفحص' });
    toast(r && r.ok ? 'الحساب اتوقف' : 'ما نفعش، جرّب تاني'); render(); return;
  }
  if (el.dataset.ignore) {
    const r = await rpc('admin_ignore_check', { p_check: Number(el.dataset.ignore) });
    toast(r && r.ok ? 'اتجاهل' : 'ما نفعش، جرّب تاني'); render(); return;
  }
  const act = el.dataset.act;
  if (act === 'login') {
    const email = document.getElementById('email').value.trim();
    const pass = document.getElementById('pass').value;
    el.disabled = true;
    try {
      await signIn(email, pass);
      // أول دخول على الحساب الأساسي بيحط نفسه owner مرة واحدة، وبعدها القايمة هي الحكم.
      await rpc('admin_bootstrap').catch(() => null);
      const me = await rpc('admin_me');
      if (!me) { signOut(); S.err = 'الحساب ده مش في قايمة الإدارة.'; render(); return; }
      S.me = me;
      go(me.role === 'owner' ? 'numbers' : 'reports');
    } catch (e) {
      S.err = authMsg(e); render();
    } finally { el.disabled = false; }
    return;
  }
  if (act === 'signout') { signOut(); return; }
  if (act === 'reload') { render(); return; }
  if (act === 'tab-open') { S.tab = 'open'; render(); return; }
  if (act === 'tab-done') { S.tab = 'done'; render(); return; }
  if (act === 'search') { S.q = document.getElementById('q').value.trim(); render(); return; }
  if (act === 'checks-search') { S.q = document.getElementById('q').value.trim(); render(); return; }

  if (act === 'shadow-on' || act === 'shadow-off') {
    const want = act === 'shadow-on';
    if (!want && !confirm('تشغّل التحذير والإيقاف التلقائي؟ من هنا بيتاخد القرار بدل ما تختاره بنفسك.')) return;
    await rpc('admin_set_shadow', { p_shadow: want });
    toast(want ? 'الفلتر بيسجّل بس' : 'الفلتر بيحذّر ويوقف'); render(); return;
  }

  if (act === 'warn') {
    if (!confirm('تبعت تحذير لصاحب الرسالة؟ بيتسجّل من الرسالة نفسها.')) return;
    await rpc('admin_warn', { p_report: S.report });
    toast('التحذير اتبعت'); go('reports'); return;
  }
  if (act === 'block') {
    if (!confirm('توقف الحساب؟ مش بيتمسح حاجة، والرفع بيرجّعه زي ما كان.')) return;
    await rpc('admin_block', { p_report: S.report, p_reason: 'report' });
    toast('الحساب اتوقف'); go('reports'); return;
  }
  if (act === 'ignore') {
    await rpc('admin_ignore', { p_report: S.report });
    toast('البلاغ اتقفل'); go('reports'); return;
  }
  if (act === 'lift') {
    if (!confirm('ترفع الإيقاف عن الحساب ده؟')) return;
    await rpc('admin_lift', { p_user: S.account });
    toast('الإيقاف اترفع'); render(); return;
  }
  if (act === 'block-user') {
    if (!confirm('توقف الحساب؟ مش بيتمسح حاجة، والرفع بيرجّعه زي ما كان.')) return;
    await rpc('admin_block_user', { p_user: S.account, p_reason: 'manual' });
    toast('الحساب اتوقف'); render(); return;
  }
  if (act === 'send-notice') {
    const title = document.getElementById('nt').value.trim();
    const body = document.getElementById('nb').value.trim();
    if (!title || !body) { toast('اكتب عنوان ونص'); return; }
    if (!confirm('تبعت الرسالة دي لكل المستخدمين؟ بتظهر في الجرس عند الكل.')) return;
    const out = await rpc('admin_notice_send', { p_kind: S.kind || 'update', p_title: title, p_body: body });
    if (!out || !out.ok) { toast('الرسالة ما اتبعتتش'); return; }
    toast('الرسالة اتبعتت للكل'); render(); return;
  }
  } catch (e) {
    try { console.error('action', e && e.detail ? e.detail : e); } catch (x) {}
    toast('ما نفعش. جرّب تاني، ولو كرر معاك قول ليّ.');
  }
});

/* ---------- boot ---------- */
(async function boot() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) S.session = JSON.parse(raw);
  } catch { S.session = null; }
  if (!S.session) {
    if (/[?&]confirmed=1/.test(location.search)) S.note = 'الإيميل اتأكد. سجّل دخول بكلمة السر اللي حفظتها.';
    go('login'); return;
  }
  try {
    await rpc('admin_bootstrap').catch(() => null);
    const me = await rpc('admin_me');
    if (!me) { signOut(); return; }
    S.me = me;
    go(me.role === 'owner' ? 'numbers' : 'reports');
  } catch (e) {
    signOut();
  }
})();
