const $ = s => document.querySelector(s);
const money = n => '৳ ' + Number(n || 0).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const bnDate = d => {
  if (!d) return '—';
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
  return isNaN(dt) ? String(d) : dt.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
};

const cfg = window.APP_CONFIG || {};
let db = null, user = null, currentRole = 'owner', mode = 'local', page = 'dashboard', orgId = null, cart = [];
let data = {
  products: [],
  customers: [],
  sales: [],
  expenses: [],
  incomes: [],
  due_collections: [],
  purchases: [],
  jobs: [],
  legacy_history: [],
  settings: {
    shop_name: 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার',
    phone: '',
    address: '',
    logo_url: '',
    initial_capital: 0
  }
};

const titles = {
  dashboard: 'ড্যাশবোর্ড',
  pos: 'বিক্রয় / POS',
  jobs: 'সার্ভিস / জব খাতা',
  products: 'পণ্য ও স্টক',
  customers: 'কাস্টমার ও বাকি',
  purchases: 'পণ্য ক্রয়',
  accounts: 'আয়-ব্যয় ও হিসাব',
  reports: 'রিপোর্ট',
  settings: 'সেটিংস'
};

const CLOUD_TABLES = ['products', 'customers', 'sales', 'expenses', 'incomes', 'due_collections', 'purchases', 'jobs', 'legacy_history', 'supplier_payments', 'day_closings'];

function esc(v = '') {
  return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(t) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = t;
  $('#toast-root').append(el);
  setTimeout(() => el.remove(), 3200);
}
function norm(t) { return String(t || '').toLowerCase().replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)); }
function id() {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
}
function sum(a, f) {
  return (a || []).reduce((s, x) => s + Number(f(x) || 0), 0);
}
function stat(label, value, icon, sub = '') {
  return `<article class="stat"><div class="stat-head"><span>${label}</span><span class="stat-icon">${icon}</span></div><strong>${value}</strong><small>${sub}</small></article>`;
}
function cleanPhone(p = '') {
  const digits = String(p).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return '88' + digits;
  return digits;
}
function waLink(phone, msg) {
  const clean = cleanPhone(phone);
  if (!clean) return '';
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
}

function persist() {
  if (mode === 'local') localStorage.setItem('humayun_erp_v1', JSON.stringify(data));
}
function readLocal() {
  try {
    const v = JSON.parse(localStorage.getItem('humayun_erp_v1') || 'null');
    if (v) data = { ...data, ...v, settings: { ...data.settings, ...(v.settings || {}) } };
  } catch (e) {
    toast('লোকাল ডেটা পড়া যায়নি; ব্যাকআপ ফাইল পরীক্ষা করুন।');
  }
}

async function resolveOrg() {
  if (!db || !user) return;
  const { data: p, error } = await db.from('profiles').select('org_id,display_name,role').eq('user_id', user.id).single();
  if (error) throw error;
  orgId = p.org_id;
  currentRole = p.role || 'owner';
  if (p.display_name) $('#profile-name').textContent = p.display_name;
}

async function loadCloud() {
  await resolveOrg();
  for (const t of CLOUD_TABLES) {
    let rows = [], error = null;
    for (let from = 0; ; from += 1000) {
      const r = await db.from(t).select('*').eq('org_id', orgId).order('id').range(from, from + 999);
      if (r.error) { error = r.error; break; }
      rows.push(...r.data);
      if (r.data.length < 1000) break;
    }
    if (error) {
      if (['jobs', 'legacy_history', 'supplier_payments', 'day_closings'].includes(t)) {
        data[t] = data[t] || [];
        continue;
      }
      throw error;
    }
    data[t] = rows || [];
  }
  const { data: s } = await db.from('shop_settings').select('*').eq('org_id', orgId).maybeSingle();
  if (s) data.settings = { ...data.settings, ...s };
}

async function saveRow(table, row) {
  const payload = mode === 'cloud' ? { ...row, org_id: orgId } : row;
  if (mode === 'cloud') {
    const { data: saved, error } = await db.from(table).upsert(payload).select();
    if (error) throw error;
    const list = data[table] || (data[table] = []);
    const item = saved?.[0] || payload;
    const at = list.findIndex(x => x.id === item.id);
    if (at >= 0) list[at] = item;
    else list.unshift(item);
  } else {
    data[table] = data[table] || [];
    const i = data[table].findIndex(x => x.id === payload.id);
    if (i >= 0) data[table][i] = payload;
    else data[table].unshift(payload);
    persist();
  }
}

async function removeRow(table, rowId) {
  if (mode === 'cloud') {
    const { error } = await db.from(table).delete().eq('id', rowId);
    if (error) throw error;
  } else {
    data[table] = (data[table] || []).filter(x => x.id !== rowId);
    persist();
  }
}

async function init() {
  const boot = $('#boot');
  $('#year').textContent = new Date().getFullYear();
  $('#today-date').textContent = bnDate(today());
  $('#date-label').textContent = new Date().toLocaleDateString('bn-BD', { weekday: 'long' });

  if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
    try {
      const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      db = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      mode = 'cloud';
      $('#connection-label').textContent = 'ক্লাউড সংযুক্ত';
      $('#auth-note').textContent = 'আপনার Supabase অ্যাকাউন্টের ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।';

      const { data: s } = await db.auth.getSession();
      if (s.session) {
        user = s.session.user;
        try {
          await loadCloud();
          showApp();
        } catch (e) {
          console.error(e);
          showAuth();
          $('#auth-note').textContent = 'অ্যাকাউন্ট/ডেটাবেস সেটআপ অসম্পূর্ণ: ' + e.message;
        }
      } else {
        showAuth();
      }

      db.auth.onAuthStateChange(async (_e, sess) => {
        if (sess && orgId && sess.user.id === user?.id) return;
        if (sess) {
          user = sess.user;
          try {
            await loadCloud();
            showApp();
          } catch (e) {
            console.error(e);
            showAuth();
            $('#auth-note').textContent = 'ডেটাবেস প্রস্তুত নয়: ' + e.message;
          }
        } else {
          user = null;
          orgId = null;
          showAuth();
        }
      });
    } catch (e) {
      console.error(e);
      showAuth();
      $('#auth-note').textContent = 'ক্লাউড সংযোগ হয়নি। ইন্টারনেট দেখে পেজটি রিফ্রেশ দিন।';
    }
  } else {
    readLocal();
    showApp();
  }
  boot.classList.add('hidden');
}

function showAuth() {
  $('#app').classList.add('hidden');
  $('#auth-screen').classList.remove('hidden');
}
function showApp() {
  $('#auth-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#profile-name').textContent = user?.email || 'দোকান মালিক';
  $('#profile-mode').textContent = mode === 'cloud' ? `ক্লাউড • ${currentRole}` : 'এই ডিভাইসের লোকাল ডেটা';
  applyBranding();
  $('.chip-tag').textContent = currentRole.toUpperCase();
  renderAll();
}
function applyBranding() {
  const name = data.settings.shop_name || 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার';
  const logo = data.settings.logo_url || '';
  const b = $('#shop-brand-name'); if (b) b.textContent = name;
  const mark = $('#shop-brand-mark'); if (mark) mark.innerHTML = logo ? `<img src="${esc(logo)}" alt="দোকানের লোগো">` : 'HS';
  const auth = $('#auth-brand-mark'); if (auth) auth.innerHTML = logo ? `<img src="${esc(logo)}" alt="দোকানের লোগো">` : 'HS';
  const authName = $('#auth-shop-name'); if (authName) authName.textContent = name;
}

function sortedSales() {
  return [...(data.sales || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.memo || '').localeCompare(String(a.memo || '')));
}

function renderAll() {
  renderDashboard();
  renderPos();
  renderJobs();
  renderProducts();
  renderCustomers();
  renderPurchases();
  renderAccounts();
  renderReports();
  renderSettings();
}

function nav(p) {
  page = p;
  document.querySelectorAll('.page').forEach(x => x.classList.add('hidden'));
  $('#page-' + p).classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.page === p));
  $('#page-title').textContent = titles[p];
  $('#sidebar').classList.remove('open');
}

function renderDashboard() {
  const t = today();
  const todaySales = (data.sales || []).filter(x => x.date === t);
  const revenue = sum(todaySales, x => x.total);
  const paid = sum(todaySales, x => x.paid) + sum((data.due_collections || []).filter(x => x.date === t), x => x.amount) + sum((data.incomes || []).filter(x => x.date === t), x => x.amount);
  const due = sum(data.customers, x => x.due);
  const cost = sum(todaySales, x => x.cost);
  const expense = sum((data.expenses || []).filter(x => x.date === t), x => x.amount);
  const todayIncome = sum((data.incomes || []).filter(x => x.date === t), x => x.amount);
  const pendingJobs = (data.jobs || []).filter(j => j.status !== 'ডেলিভারি').length;

  const allSales = sum(data.sales, x => x.total);
  const allCogs = sum(data.sales, x => x.cost);
  const allIncome = sum(data.incomes, x => x.amount);
  const allExpense = sum(data.expenses, x => x.amount);
  const netProfit = allSales - allCogs + allIncome - allExpense;

  const stockValue = sum(data.products, x => Number(x.buy_price || 0) * Number(x.stock || 0));
  const initialCapital = Number(data.settings.initial_capital || 0);
  const investment = initialCapital > 0 ? initialCapital : stockValue;
  const hasRoiBase = investment > 0;
  const roi = hasRoiBase ? (netProfit / investment) * 100 : 0;

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      label: d.toLocaleDateString('bn-BD', { weekday: 'short' }),
      val: sum((data.sales || []).filter(x => x.date === ds), x => x.total)
    };
  });
  const maxVal = Math.max(1, ...last7.map(x => x.val));

  $('#page-dashboard').innerHTML = `
    <div class="welcome">
      <div><h2>আসসালামু আলাইকুম 👋</h2><div class="muted small">আপনার ব্যবসার আজকের সারসংক্ষেপ • চলমান কাজ: ${pendingJobs}টি</div></div>
      <button class="btn ghost" data-action="refresh">↻ রিফ্রেশ</button>
    </div>
    <div class="stats">
      ${stat('আজকের বিক্রয়', money(revenue), '৳', 'মোট বিক্রয়')}
      ${stat('আজ আদায়', money(paid), '✓', 'গ্রাহকের কাছ থেকে পাওয়া')}
      ${stat('মোট বাকি', money(due), '◷', 'সব কাস্টমারের বকেয়া')}
      ${stat('আজকের আনুমানিক লাভ', money(revenue - cost - expense + todayIncome), '↗', 'বিক্রয় + অন্যান্য আয় − পণ্যের খরচ − ব্যয়')}
    </div>
    <div class="grid-2">
      <div class="panel">
        <div class="panel-head"><div><h3>বিক্রয়ের প্রবণতা</h3><div class="panel-sub">গত ৭ দিনের বিক্রয়</div></div><span class="pill">শেষ ৭ দিন</span></div>
        <div class="chart">
          ${last7.map(x => `
            <div class="bar-col">
              <span class="bar-val">${x.val > 0 ? Math.round(x.val).toLocaleString('bn-BD') : ''}</span>
              <div class="bar" title="${money(x.val)}" style="height:${Math.max(4, (x.val / maxVal) * 78)}%"></div>
              <span class="bar-label">${x.label}</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>দ্রুত কাজ</h3><span class="panel-sub">Quick actions</span></div>
        <div class="quick-grid">
          <button class="quick-link" data-page="pos"><b>＋ নতুন বিক্রয়</b><small>POS ক্যাশ মেমো</small></button>
          <button class="quick-link" data-action="new-job"><b>✦ নতুন সার্ভিস / জব</b><small>প্রিন্ট / কম্পোজ / আবেদন</small></button>
          <button class="quick-link" data-action="new-product"><b>＋ পণ্য যোগ</b><small>নতুন স্টক</small></button>
          <button class="quick-link" data-action="new-expense"><b>৳ খরচ লিখুন</b><small>দৈনিক ব্যয়</small></button>
        </div>
      </div>
    </div>
    <div class="roi-panel">
      <div class="roi-heading">
        <div><span class="roi-kicker">INVESTMENT PERFORMANCE</span><h3>বিনিয়োগ ও লাভের হার (ROI)</h3><p>দোকানের মূলধন অথবা বর্তমান মজুদ স্টকের ক্রয়মূল্যের বিপরীতে সঞ্চিত লাভ</p></div>
        <span class="roi-icon">◈</span>
      </div>
      <div class="roi-grid">
        <div class="roi-metric"><small>প্রাথমিক বিনিয়োগ</small><strong>${money(initialCapital)}</strong></div>
        <div class="roi-metric"><small>বর্তমান স্টকের ক্রয়মূল্য</small><strong>${money(stockValue)}</strong></div>
        <div class="roi-metric profit"><small>সর্বমোট আনুমানিক নিট লাভ</small><strong>${money(netProfit)}</strong></div>
        <div class="roi-metric roi-result">
          <small>সামগ্রিক ROI হার</small>
          <strong>${hasRoiBase ? (roi < 0 ? '-' : '+') + Math.abs(roi).toLocaleString('bn-BD', { maximumFractionDigits: 1 }) + '%' : 'সেট করুন'}</strong>
          <span>${initialCapital > 0 ? 'প্রাথমিক মূলধনের বিপরীতে' : (stockValue > 0 ? 'বর্তমান স্টক মূল্যের বিপরীতে' : 'বিনিয়োগ বা স্টক নেই')}</span>
        </div>
      </div>
      <div class="roi-foot">হিসাব: (মোট বিক্রয় − বিক্রীত পণ্যের ক্রয়মূল্য + অন্যান্য আয় − পরিচালন ব্যয়) ÷ বিনিয়োগ × ১০০। ${hasRoiBase ? '' : 'সঠিক ROI দেখতে সেটিংসে প্রাথমিক বিনিয়োগ লিখুন।'}</div>
      <button class="btn ghost" data-page="settings">বিনিয়োগের পরিমাণ সেট করুন →</button>
    </div>
    <div class="table-card">
      <div class="table-head"><h3 class="table-title">সাম্প্রতিক বিক্রয়</h3><button class="btn ghost" data-page="reports">সব রিপোর্ট →</button></div>
      ${salesTable(sortedSales().slice(0, 8))}
    </div>
  `;
}

function salesTable(rows) {
  if (!rows || !rows.length) return '<div class="empty">এখনো কোনো বিক্রয় নেই। নতুন বিক্রয় দিয়ে শুরু করুন।</div>';
  return `<div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>মেমো</th><th>কাস্টমার</th><th>মাধ্যম</th><th>মোট</th><th>পরিশোধ</th><th>বাকি</th><th>মেমো</th></tr></thead><tbody>${rows.map(x => `
    <tr>
      <td>${bnDate(x.date)}</td>
      <td>${esc(x.memo || '—')}</td>
      <td>${esc(x.customer_name || 'সাধারণ ক্রেতা')}</td>
      <td>${esc(x.payment_method || 'নগদ')}</td>
      <td>${money(x.total)}</td>
      <td>${money(x.paid)}</td>
      <td><span class="${x.due > 0 ? 'pill warn' : 'pill'}">${money(x.due)}</span></td>
      <td><button class="btn ghost" data-action="print-memo" data-id="${x.id}">প্রিন্ট</button></td>
    </tr>
  `).join('')}</tbody></table></div>`;
}


function renderPos() {
  const total = cartTotalAmount();
  $('#page-pos').innerHTML = `
    <div class="welcome"><div><h2>নতুন বিক্রয় / ক্যাশ মেমো</h2><div class="muted small">পণ্য নির্বাচন করে কার্টে যোগ করুন</div></div><span class="pill">স্টক যাচাই চালু</span></div>
    <div class="grid-2">
      <div class="panel">
        <div class="panel-head"><h3>পণ্য নির্বাচন</h3><span class="panel-sub">${(data.products || []).length} টি পণ্য</span></div>
        <div class="field"><input id="pos-search" placeholder="পণ্যের নাম / কোড দিয়ে খুঁজুন…"></div>
        <div id="pos-products" class="quick-grid">${productTiles()}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>বিক্রয় কার্ট</h3><button class="btn ghost" data-action="clear-cart">খালি করুন</button></div>
        <div id="cart-list">${cartView()}</div>
        <div class="field"><label>কাস্টমার</label><select id="pos-customer"><option value="">সাধারণ ক্রেতা</option>${(data.customers || []).map(c => `<option value="${c.id}">${esc(c.name)} ${c.due > 0 ? '(বাকি ' + money(c.due) + ')' : ''}</option>`).join('')}</select></div>
        <div class="modal-grid">
          <div class="field"><label>পরিশোধ (৳)</label><input id="pos-paid" type="number" min="0" step="0.01" value="${total}"></div>
          <div class="field"><label>পেমেন্ট মাধ্যম</label><select id="pos-method"><option>নগদ</option><option>bKash</option><option>Nagad</option><option>রকেট</option><option>উপায়</option><option>ব্যাংক</option></select></div>
        </div>
        <div class="panel-head"><b>সর্বমোট</b><strong id="cart-total">${money(total)}</strong></div>
        <div class="panel-sub" id="cart-due-preview" style="margin-bottom:10px">বাকি থাকবে: ${money(0)}</div>
        <button class="btn primary full" data-action="complete-sale">বিক্রয় সম্পন্ন করুন</button>
      </div>
    </div>
  `;
  $('#pos-search').addEventListener('input', e => { $('#pos-products').innerHTML = productTiles(e.target.value); });
  const paidInput = $('#pos-paid');
  const updateDuePreview = () => {
    const p = Math.max(0, Number(paidInput.value || 0));
    const dueVal = Math.max(0, cartTotalAmount() - p);
    $('#cart-due-preview').textContent = `বাকি থাকবে: ${money(dueVal)}`;
  };
  paidInput.addEventListener('input', updateDuePreview);
}

function productTiles(q = '') {
  const list = (data.products || []).filter(p => norm(p.name + ' ' + (p.sku || '')).includes(norm(q)));
  if (!list.length) return '<div class="empty">পণ্য পাওয়া যায়নি। আগে পণ্য যোগ করুন।</div>';
  return list.map(p => `
    <button class="quick-link" data-action="cart-add" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>
      <b>${esc(p.name)}</b>
      <small>${money(p.sell_price)} • স্টক ${p.stock}</small>
    </button>
  `).join('');
}

function cartView() {
  if (!cart.length) return '<div class="empty">কার্ট খালি। বাম পাশ থেকে পণ্য নির্বাচন করুন।</div>';
  return cart.map(x => `
    <div class="table-head">
      <div><b>${esc(x.name)}</b><div class="panel-sub">${money(x.price)} × ${x.qty} = ${money(x.price * x.qty)}</div></div>
      <div>
        <button class="icon-btn" data-action="qty-minus" data-id="${x.id}">−</button>
        <button class="icon-btn" data-action="qty-plus" data-id="${x.id}">＋</button>
        <button class="icon-btn" data-action="cart-remove" data-id="${x.id}">×</button>
      </div>
    </div>
  `).join('');
}

function renderJobs() {
  const jobs = [...(data.jobs || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const pendingCount = jobs.filter(j => j.status === 'পেন্ডিং').length;
  const readyCount = jobs.filter(j => j.status === 'রেডি').length;
  const dueSum = sum(jobs.filter(j => j.status !== 'ডেলিভারি'), j => Math.max(0, Number(j.total || 0) - Number(j.advance || 0)));

  $('#page-jobs').innerHTML = `
    <div class="welcome">
      <div><h2>সার্ভিস ও জব খাতা</h2><div class="muted small">প্রিন্টিং, কম্পোজ, গ্রাফিক ডিজাইন ও অনলাইন আবেদনের কাজের হিসাব</div></div>
      <button class="btn primary" data-action="new-job">＋ নতুন কাজ যোগ</button>
    </div>
    <div class="stats">
      ${stat('মোট কাজ', jobs.length, '✦')}
      ${stat('পেন্ডিং কাজ', pendingCount, '◷')}
      ${stat('রেডি (ডেলিভারির জন্য)', readyCount, '✓')}
      ${stat('কাজের বকেয়া পাওনা', money(dueSum), '৳')}
    </div>
    <div class="table-card">
      ${jobs.length ? `<div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>কাস্টমার</th><th>কাজের বিবরণ</th><th>মোট</th><th>অগ্রিম</th><th>বাকি</th><th>স্ট্যাটাস</th><th>অ্যাকশন</th></tr></thead><tbody>${jobs.map(j => {
        const jDue = Math.max(0, Number(j.total || 0) - Number(j.advance || 0));
        const badgeClass = j.status === 'ডেলিভারি' ? 'pill' : (j.status === 'রেডি' ? 'pill warn' : 'pill bad');
        return `
          <tr>
            <td>${bnDate(j.date)}</td>
            <td><b>${esc(j.customer_name || 'সাধারণ')}</b><div class="panel-sub">${esc(j.phone || '')}</div></td>
            <td>${esc(j.title || '')} <span class="panel-sub">(${esc(j.service_type || 'সার্ভিস')})</span></td>
            <td>${money(j.total)}</td>
            <td>${money(j.advance)}</td>
            <td>${money(jDue)}</td>
            <td><span class="${badgeClass}">${esc(j.status || 'পেন্ডিং')}</span></td>
            <td>
              ${j.status !== 'ডেলিভারি' ? `<button class="btn ghost" data-action="deliver-job" data-id="${j.id}">ডেলিভারি</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('')}</tbody></table></div>` : '<div class="empty">এখনো কোনো সার্ভিস বা কাজের এন্ট্রি নেই।</div>'}
    </div>
  `;
}

function jobForm() {
  modal('নতুন সার্ভিস / জব এন্ট্রি', `
    <form id="entity-form">
      <div class="modal-grid">
        <div class="field"><label>কাস্টমারের নাম *</label><input name="customer_name" required placeholder="যেমন: রাকিবুল ইসলাম"></div>
        <div class="field"><label>মোবাইল নম্বর</label><input name="phone" inputmode="tel" placeholder="017XXXXXXXX"></div>
      </div>
      <div class="modal-grid">
        <div class="field"><label>সার্ভিসের ধরন</label><select name="service_type"><option>প্রিন্টিং ও ফটোকপি</option><option>কম্পিউটার কম্পোজ</option><option>গ্রাফিক ডিজাইন</option><option>অনলাইন আবেদন</option><option>অন্যান্য</option></select></div>
        <div class="field"><label>তারিখ</label><input name="date" type="date" value="${today()}" required></div>
      </div>
      <div class="field"><label>কাজের বিবরণ *</label><input name="title" required placeholder="যেমন: ২০ পাতা কম্পোজ + কালার প্রিন্ট বা চাকরির ফরম"></div>
      <div class="modal-grid">
        <div class="field"><label>মোট চার্জ (৳) *</label><input name="total" type="number" min="0" step="0.01" required value="0"></div>
        <div class="field"><label>অগ্রিম জমা (৳)</label><input name="advance" type="number" min="0" step="0.01" value="0"></div>
      </div>
      <div class="field"><label>অবস্থা</label><select name="status"><option>পেন্ডিং</option><option>রেডি</option></select></div>
      <button class="btn primary full">কাজ সেভ করুন</button>
    </form>
  `);

  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const total = Math.max(0, Number(f.total || 0));
    const advance = Math.max(0, Math.min(total, Number(f.advance || 0)));
    const job = {
      id: id(),
      date: f.date || today(),
      customer_name: f.customer_name.trim(),
      phone: (f.phone || '').trim(),
      service_type: f.service_type || 'সার্ভিস',
      title: f.title.trim(),
      total,
      advance,
      status: f.status || 'পেন্ডিং'
    };
    try {
      await saveRow('jobs', job);
      if (advance > 0) {
        await saveRow('incomes', {
          id: id(),
          date: job.date,
          note: `জব অগ্রিম: ${job.title} (${job.customer_name})`,
          category: job.service_type,
          amount: advance
        });
      }
      closeModal();
      renderAll();
      toast('কাজের এন্ট্রি সেভ হয়েছে।');
    } catch (err) {
      toast('সেভ করা যায়নি: ' + err.message);
    }
  });
}

async function deliverJob(jobId) {
  const job = (data.jobs || []).find(j => j.id === jobId);
  if (!job) return;
  const remaining = Math.max(0, Number(job.total || 0) - Number(job.advance || 0));
  try {
    await saveRow('jobs', { ...job, advance: job.total, status: 'ডেলিভারি' });
    if (remaining > 0) {
      await saveRow('incomes', {
        id: id(),
        date: today(),
        note: `জব ডেলিভারি আদায়: ${job.title} (${job.customer_name})`,
        category: job.service_type || 'সার্ভিস',
        amount: remaining
      });
    }
    renderAll();
    toast('কাজ ডেলিভারি সম্পন্ন হয়েছে ও হিসাব আপডেট হয়েছে।');
  } catch (err) {
    toast('আপডেট করা যায়নি: ' + err.message);
  }
}

function renderProducts() {
  const rows = data.products || [];
  $('#page-products').innerHTML = `
    <div class="welcome"><div><h2>পণ্য ও স্টক ব্যবস্থাপনা</h2><div class="muted small">পণ্য, বিক্রয়মূল্য ও বর্তমান মজুদ</div></div><button class="btn primary" data-action="new-product">＋ পণ্য যোগ</button></div>
    <div class="toolbar"><input class="search" id="product-filter" placeholder="পণ্য খুঁজুন…"><span class="pill">মোট ${rows.length} পণ্য</span><span class="pill warn">কম স্টক ${rows.filter(x => x.stock <= x.min_stock).length}</span></div>
    <div class="table-card">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>পণ্য</th><th>ক্রয়মূল্য</th><th>বিক্রয়মূল্য</th><th>স্টক</th><th>অবস্থা</th><th>অ্যাকশন</th></tr></thead><tbody>${rows.map(x => `
      <tr>
        <td><b>${esc(x.name)}</b></td>
        <td>${money(x.buy_price)}</td>
        <td>${money(x.sell_price)}</td>
        <td>${x.stock}</td>
        <td><span class="pill ${x.stock <= x.min_stock ? 'warn' : ''}">${x.stock <= x.min_stock ? 'স্টক কম' : 'মজুদ আছে'}</span></td>
        <td><button class="btn ghost" data-action="edit-product" data-id="${x.id}">সম্পাদনা</button></td>
      </tr>
    `).join('')}</tbody></table></div>` : '<div class="empty">পণ্য যোগ করে ইনভেন্টরি শুরু করুন।</div>'}</div>
  `;
  $('#product-filter').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    document.querySelectorAll('#page-products tbody tr').forEach(tr => {
      tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  });
}

function renderCustomers() {
  const customers = data.customers || [];
  const due = sum(customers, x => x.due);
  const shopName = data.settings.shop_name || 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার';
  $('#page-customers').innerHTML = `
    <div class="welcome"><div><h2>কাস্টমার ও বাকি খাতা</h2><div class="muted small">গ্রাহকের যোগাযোগ ও বকেয়া হিসাব</div></div><button class="btn primary" data-action="new-customer">＋ কাস্টমার যোগ</button></div>
    <div class="stats">${stat('মোট কাস্টমার', customers.length, '♙')}${stat('মোট বকেয়া', money(due), '৳')}${stat('বাকি আছে', customers.filter(x => x.due > 0).length, '◷')}${stat('বাকি নেই', customers.filter(x => x.due <= 0).length, '✓')}</div>
    <div class="table-card"><div class="table-wrap"><table><thead><tr><th>নাম</th><th>মোবাইল</th><th>ঠিকানা</th><th>বকেয়া</th><th>অ্যাকশন</th></tr></thead><tbody>${customers.map(c => {
      const link = c.due > 0 ? waLink(c.phone, `আসসালামু আলাইকুম ${c.name}, ${shopName}-এ আপনার মোট বকেয়া ${money(c.due)}। সুবিধামতো পরিশোধ করার অনুরোধ রইল।`) : '';
      return `
        <tr>
          <td><b>${esc(c.name)}</b></td>
          <td>${esc(c.phone || '—')}</td>
          <td>${esc(c.address || '—')}</td>
          <td>${money(c.due)}</td>
          <td>
            <button class="btn ghost" data-action="collect-due" data-id="${c.id}">বাকি আদায়</button>
            ${link ? `<a class="btn ghost" href="${link}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          </td>
        </tr>
      `;
    }).join('')}</tbody></table></div>${customers.length ? '' : '<div class="empty">কোনো কাস্টমার যোগ করা হয়নি।</div>'}</div>
  `;
}

function renderPurchases() {
  const list = [...(data.purchases || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  $('#page-purchases').innerHTML = `
    <div class="welcome"><div><h2>পণ্য ক্রয় ও স্টক বৃদ্ধি</h2><div class="muted small">সরবরাহকারীর কাছ থেকে পণ্য কেনার রেকর্ড</div></div><button class="btn primary" data-action="new-purchase">＋ ক্রয় এন্ট্রি</button></div>
    <div class="table-card"><div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>পণ্য</th><th>ক্যাটাগরি</th><th>পণ্যের বিবরণ</th><th>পরিমাণ</th><th>একক ক্রয়দর</th><th>মোট খরচ</th><th>সরবরাহকারী</th></tr></thead><tbody>${list.map(x => `
      <tr><td>${bnDate(x.date)}</td><td>${esc(x.product_name)}</td><td>${esc(x.category || '—')}</td><td>${esc(x.description || '—')}</td><td>${x.qty}</td><td>${money(x.unit_cost)}</td><td>${money(x.total)}</td><td>${esc(x.supplier || '—')}</td></tr>
    `).join('')}</tbody></table></div>${list.length ? '' : '<div class="empty">এখনো ক্রয়ের তথ্য নেই।</div>'}</div>
  `;
}

function renderAccounts() {
  const expenses = sum(data.expenses, x => x.amount);
  const sales = sum(data.sales, x => x.total);
  const paid = sum(data.sales, x => x.paid);
  const due = sum(data.customers, x => x.due);
  const otherIncome = sum(data.incomes, x => x.amount);

  const methods = [...new Set(['নগদ', 'bKash', 'Nagad', 'রকেট', 'উপায়', 'ব্যাংক', ...(data.sales || []).map(x => x.payment_method).filter(Boolean)])];
  const methodSummary = methods.map(m => {
    const sPaid = sum((data.sales || []).filter(x => (x.payment_method || 'নগদ') === m), x => x.paid);
    const dPaid = sum((data.due_collections || []).filter(x => (x.method || 'নগদ') === m), x => x.amount);
    return `<span class="pill">${esc(m)}: ${money(sPaid + dPaid)}</span>`;
  }).join(' ');

  $('#page-accounts').innerHTML = `
    <div class="welcome"><div><h2>আয়-ব্যয় ও হিসাব</h2><div class="muted small">বিক্রয়, আদায়, বাকি ও পরিচালন ব্যয়ের সারাংশ</div></div><div class="toolbar"><button class="btn ghost" data-action="new-income">＋ আয় যোগ</button><button class="btn primary" data-action="new-expense">＋ খরচ যোগ</button></div></div>
    <div class="stats">${stat('মোট বিক্রয়', money(sales), '↗')}${stat('বিক্রয় থেকে আদায়', money(paid), '৳')}${stat('বিক্রয়ের বাকি', money(due), '◷')}${stat('মোট খরচ', money(expenses), '−')}${stat('অতিরিক্ত আয়', money(otherIncome), '＋')}</div>
    <div class="panel" style="margin-bottom:14px"><div class="panel-head" style="margin-bottom:8px"><h3>পেমেন্ট মাধ্যম অনুযায়ী মোট আদায়</h3></div><div class="toolbar" style="margin-bottom:0">${methodSummary}</div></div>
    <div class="table-card"><div class="table-head"><h3 class="table-title">খরচের খাতা</h3></div><div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>খরচের বিবরণ</th><th>ক্যাটাগরি</th><th>পরিমাণ</th></tr></thead><tbody>${(data.expenses || []).map(x => `
      <tr><td>${bnDate(x.date)}</td><td>${esc(x.note)}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td></tr>
    `).join('')}</tbody></table></div>${(data.expenses || []).length ? '' : '<div class="empty">এখনো খরচের এন্ট্রি নেই।</div>'}</div>
    <div class="grid-2">
      <div class="table-card"><div class="table-head"><h3 class="table-title">অন্যান্য আয়ের খাতা</h3></div><div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>বিবরণ</th><th>ক্যাটাগরি</th><th>পরিমাণ</th></tr></thead><tbody>${(data.incomes || []).map(x => `
        <tr><td>${bnDate(x.date)}</td><td>${esc(x.note)}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td></tr>
      `).join('')}</tbody></table></div>${(data.incomes || []).length ? '' : '<div class="empty">অতিরিক্ত আয়ের এন্ট্রি নেই।</div>'}</div>
      <div class="table-card"><div class="table-head"><h3 class="table-title">বাকি আদায়ের খাতা</h3></div><div class="table-wrap"><table><thead><tr><th>তারিখ</th><th>কাস্টমার</th><th>মাধ্যম</th><th>আদায়</th></tr></thead><tbody>${(data.due_collections || []).map(x => `
        <tr><td>${bnDate(x.date)}</td><td>${esc(x.customer_name)}</td><td>${esc(x.method || 'নগদ')}</td><td>${money(x.amount)}</td></tr>
      `).join('')}</tbody></table></div>${(data.due_collections || []).length ? '' : '<div class="empty">আদায়ের রেকর্ড নেই।</div>'}</div>
    </div>
  `;
}

function renderReports() {
  const rev = sum(data.sales, x => x.total);
  const cost = sum(data.sales, x => x.cost);
  const exp = sum(data.expenses, x => x.amount);
  const otherIncome = sum(data.incomes, x => x.amount);
  $('#page-reports').innerHTML = `
    <div class="welcome"><div><h2>ব্যবসার রিপোর্ট</h2><div class="muted small">সঞ্চিত তথ্যের ভিত্তিতে সারসংক্ষেপ</div></div><button class="btn ghost" data-action="export-csv">↓ CSV ডাউনলোড</button></div>
    <div class="stats">${stat('মোট বিক্রয়', money(rev), '↗')}${stat('বিক্রীত পণ্যের ক্রয়মূল্য', money(cost), '▤')}${stat('পরিচালন ব্যয়', money(exp), '−')}${stat('আনুমানিক নিট লাভ', money(rev - cost - exp + otherIncome), '৳')}</div>
    <div class="panel"><h3>হিসাবের সংজ্ঞা</h3><p class="muted small">আনুমানিক নিট লাভ = বিক্রয়ের মোট মূল্য + অন্যান্য আয় − বিক্রিত পণ্যের সংরক্ষিত ক্রয়মূল্য − রেকর্ডকৃত পরিচালন ব্যয়। কর, মালিকের উত্তোলন, অবচয় বা অন্যান্য সমন্বয় এখানে অন্তর্ভুক্ত নয়।</p></div>
    <div class="table-card"><div class="table-head"><h3 class="table-title">সব বিক্রয়</h3></div>${salesTable(sortedSales())}</div>
  `;
}

function renderSettings() {
  $('#page-settings').innerHTML = `
    <div class="welcome"><div><h2>দোকান ও সিস্টেম সেটিংস</h2><div class="muted small">দোকানের পরিচিতি, লোগো এবং ডেটা ব্যবস্থাপনা</div></div></div>
    <div class="panel"><form id="settings-form">
      <div class="logo-setting">
        <div class="logo-preview" id="logo-preview">${data.settings.logo_url ? `<img src="${esc(data.settings.logo_url)}" alt="বর্তমান লোগো">` : 'HS'}</div>
        <div class="logo-controls"><b>দোকানের লোগো</b><p class="muted small">PNG, JPG, WEBP • সর্বোচ্চ ২ MB</p><label class="btn ghost">লোগো আপলোড / পরিবর্তন<input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn ghost" id="remove-logo">লোগো সরান</button></div>
      </div>
      <div class="modal-grid">
        <div class="field"><label>দোকানের নাম</label><input name="shop_name" required value="${esc(data.settings.shop_name || 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার')}"></div>
        <div class="field"><label>মোবাইল</label><input name="phone" value="${esc(data.settings.phone || '')}"></div>
      </div>
      <div class="field"><label>ঠিকানা</label><input name="address" value="${esc(data.settings.address || '')}"></div>
      <div class="field"><label>দোকানের প্রাথমিক বিনিয়োগ / মূলধন (৳)</label><input name="initial_capital" type="number" min="0" step="0.01" value="${Number(data.settings.initial_capital || 0)}" placeholder="যেমন: ২০০০০০"><small class="muted">এটি ROI হিসাবের ভিত্তি হবে। ০ রাখলে বর্তমান স্টকের ক্রয়মূল্য ব্যবহার হবে।</small></div>
      <button class="btn primary">সেটিংস সেভ করুন</button>
    </form></div>
    <div class="panel" style="margin-top:14px"><h3>ডেটা ও ব্যাকআপ</h3><p class="muted small">${mode === 'cloud' ? 'আপনার ডেটা Supabase-এ সংরক্ষিত হচ্ছে। নিয়মিত ব্যাকআপ ডাউনলোড করুন।' : 'এই ডিভাইসের ব্রাউজারে ডেটা রাখা হচ্ছে। ব্রাউজার ডেটা মুছলে তথ্য হারাতে পারে।'}</p><div class="toolbar"><button class="btn ghost" data-action="backup">JSON ব্যাকআপ</button><label class="btn ghost">ব্যাকআপ ইমপোর্ট<input type="file" id="import-file" accept="application/json" hidden></label></div></div>
  `;

  let pendingLogo = data.settings.logo_url || '';
  $('#logo-file').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast('PNG/JPG/WEBP ছবি দিন; সর্বোচ্চ ২ MB।');
      e.target.value = '';
      return;
    }
    try {
      if (mode === 'cloud') {
        if (!orgId) throw Error('দোকানের অ্যাকাউন্ট পাওয়া যায়নি');
        const ext = file.type === 'image/png' ? 'png' : (file.type === 'image/webp' ? 'webp' : 'jpg');
        const path = `${orgId}/logo-${Date.now()}.${ext}`;
        const { error } = await db.storage.from('shop-logos').upload(path, file, { upsert: true, contentType: file.type, cacheControl: '3600' });
        if (error) throw error;
        pendingLogo = db.storage.from('shop-logos').getPublicUrl(path).data.publicUrl;
      } else {
        pendingLogo = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
      }
      $('#logo-preview').innerHTML = `<img src="${esc(pendingLogo)}" alt="নতুন লোগো">`;
      toast('লোগো প্রস্তুত। সেটিংস সেভ করুন।');
    } catch (err) {
      toast('লোগো আপলোড হয়নি: ' + err.message);
    }
  });

  $('#remove-logo').addEventListener('click', () => {
    pendingLogo = '';
    $('#logo-preview').textContent = 'HS';
  });

  $('#settings-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const next = {
      ...data.settings,
      ...f,
      shop_name: f.shop_name.trim(),
      initial_capital: Math.max(0, Number(f.initial_capital || 0)),
      logo_url: pendingLogo
    };
    try {
      if (mode === 'cloud') {
        if (!orgId) throw Error('দোকানের অ্যাকাউন্ট পাওয়া যায়নি');
        const { error } = await db.from('shop_settings').upsert({ org_id: orgId, ...next }, { onConflict: 'org_id' });
        if (error) throw error;
      } else {
        data.settings = next;
        persist();
      }
      data.settings = next;
      applyBranding();
      renderDashboard();
      toast('দোকানের তথ্য ও লোগো সেভ হয়েছে।');
    } catch (err) {
      toast('ক্লাউডে সেভ হয়নি: ' + err.message);
    }
  });

  $('#import-file').addEventListener('change', importBackup);
}

function printMemoModal(saleId) {
  const s = (data.sales || []).find(x => x.id === saleId);
  if (!s) return;
  const itemsHtml = (s.items || []).length
    ? s.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${money(i.price)}</td><td>${money(i.qty * i.price)}</td></tr>`).join('')
    : `<tr><td colspan="4">বিক্রয় বিবরণ</td></tr>`;

  modal('ক্যাশ মেমো প্রিভিউ', `
    <div id="printable-memo">
      <div style="text-align:center;border-bottom:1px dashed #cbd3df;padding-bottom:10px;margin-bottom:12px">
        <b style="font-size:17px">${esc(data.settings.shop_name || 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার')}</b><br>
        <small class="muted">${esc(data.settings.address || '')} ${data.settings.phone ? '• ' + esc(data.settings.phone) : ''}</small><br>
        <small>মেমো: <b>${esc(s.memo || '—')}</b> • তারিখ: ${bnDate(s.date)}</small>
      </div>
      <div class="panel-sub" style="margin-bottom:8px">কাস্টমার: <b>${esc(s.customer_name || 'সাধারণ ক্রেতা')}</b> • মাধ্যম: ${esc(s.payment_method || 'নগদ')}</div>
      <table style="min-width:100%"><thead><tr><th>পণ্য</th><th>পরিমাণ</th><th>দর</th><th>মোট</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      <div style="margin-top:12px;border-top:1px dashed #cbd3df;padding-top:10px;font-size:13px">
        <div>মোট বিল: <b>${money(s.total)}</b></div>
        <div>পরিশোধ: <b>${money(s.paid)}</b></div>
        <div>বাকি: <b>${money(s.due)}</b></div>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn primary" onclick="window.print()">প্রিন্ট করুন</button>
    </div>
  `);
}

function modal(title, body) {
  $('#modal-root').innerHTML = `<div class="modal-backdrop" data-action="modal-close"><div class="modal"><h2>${title}</h2>${body}<div class="modal-actions"><button class="btn ghost" data-action="modal-close">বাতিল</button></div></div></div>`;
}
function closeModal() {
  $('#modal-root').innerHTML = '';
}

function productForm(p = {}) {
  modal(p.id ? 'পণ্য সম্পাদনা' : 'নতুন পণ্য যোগ', `
    <form id="entity-form">
      <div class="field"><label>পণ্যের নাম *</label><input name="name" required value="${esc(p.name || '')}"></div>
      <div class="modal-grid">
        <div class="field"><label>ক্যাটাগরি</label><input name="category" value="${esc(p.category || '')}"></div>
        <div class="field"><label>ক্রয়মূল্য (৳) *</label><input name="buy_price" type="number" min="0" step=".01" required value="${p.buy_price || 0}"></div>
        <div class="field"><label>বিক্রয়মূল্য (৳) *</label><input name="sell_price" type="number" min="0" step=".01" required value="${p.sell_price || 0}"></div>
        <div class="field"><label>বর্তমান স্টক</label><input name="stock" type="number" min="0" step="1" value="${p.stock || 0}"></div>
        <div class="field"><label>সর্বনিম্ন স্টক সতর্কতা</label><input name="min_stock" type="number" min="0" value="${p.min_stock ?? 5}"></div>
      </div>
      <button class="btn primary full">সেভ করুন</button>
    </form>
  `);
  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = { ...p, ...f, id: p.id || id(), buy_price: +f.buy_price, sell_price: +f.sell_price, stock: Math.max(0, Math.floor(+f.stock || 0)), min_stock: +f.min_stock };
    try {
      if (!p.id && data.products.some(x => norm(x.name) === norm(row.name)) && !confirm('এই নামে একটি পণ্য আগেই আছে। তবুও নতুন পণ্য যোগ করবেন?')) return;
      await saveRow('products', row);
      closeModal();
      renderAll();
      toast('পণ্য সেভ হয়েছে।');
    } catch (err) {
      toast('সেভ করা যায়নি: ' + err.message);
    }
  });
}

function customerForm() {
  modal('নতুন কাস্টমার', `
    <form id="entity-form">
      <div class="field"><label>কাস্টমারের নাম *</label><input name="name" required></div>
      <div class="modal-grid">
        <div class="field"><label>মোবাইল</label><input name="phone" inputmode="tel"></div>
        <div class="field"><label>প্রাথমিক বকেয়া (৳)</label><input name="due" type="number" min="0" step=".01" value="0"></div>
      </div>
      <div class="field"><label>ঠিকানা</label><input name="address"></div>
      <button class="btn primary full">কাস্টমার সেভ</button>
    </form>
  `);
  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = { id: id(), ...f, due: +f.due };
    try {
      await saveRow('customers', row);
      closeModal();
      renderAll();
      toast('কাস্টমার যোগ হয়েছে।');
    } catch (err) {
      toast(err.message);
    }
  });
}

function expenseForm() {
  modal('নতুন খরচ এন্ট্রি', `
    <form id="entity-form">
      <div class="field"><label>বিবরণ *</label><input name="note" required placeholder="যেমন: দোকান ভাড়া"></div>
      <div class="modal-grid">
        <div class="field"><label>ক্যাটাগরি</label><select name="category"><option>দোকান ভাড়া</option><option>বিদ্যুৎ বিল</option><option>পরিবহন</option><option>বেতন</option><option>অন্যান্য</option></select></div>
        <div class="field"><label>তারিখ</label><input name="date" type="date" value="${today()}"></div>
      </div>
      <div class="field"><label>পরিমাণ (৳) *</label><input name="amount" type="number" min=".01" step=".01" required></div>
      <button class="btn primary full">খরচ সেভ করুন</button>
    </form>
  `);
  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = { id: id(), ...f, amount: +f.amount };
    try {
      await saveRow('expenses', row);
      closeModal();
      renderAll();
      toast('খরচ সেভ হয়েছে।');
    } catch (err) {
      toast(err.message);
    }
  });
}

function incomeForm() {
  modal('নতুন আয় এন্ট্রি', `
    <form id="entity-form">
      <div class="field"><label>আয়ের বিবরণ *</label><input name="note" required placeholder="যেমন: ফটোকপি / অনলাইন আবেদন"></div>
      <div class="modal-grid">
        <div class="field"><label>ক্যাটাগরি</label><select name="category"><option>ফটোকপি ও প্রিন্ট</option><option>অনলাইন আবেদন ও স্ক্যান</option><option>কম্পিউটার কম্পোজ ও ডিজাইন</option><option>অন্যান্য আয়</option></select></div>
        <div class="field"><label>তারিখ</label><input name="date" type="date" value="${today()}"></div>
      </div>
      <div class="field"><label>পরিমাণ (৳) *</label><input name="amount" type="number" min=".01" step=".01" required></div>
      <button class="btn primary full">আয় সেভ করুন</button>
    </form>
  `);
  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = { id: id(), ...f, amount: +f.amount };
    try {
      await saveRow('incomes', row);
      closeModal();
      renderAll();
      toast('আয় সেভ হয়েছে।');
    } catch (err) {
      toast(err.message);
    }
  });
}

function purchaseForm() {
  modal('পণ্য ক্রয় এন্ট্রি', `
    <form id="entity-form">
      <div class="field"><label>পণ্য *</label><select name="product_id" id="purchase-product" required><option value="">পণ্য নির্বাচন</option>${(data.products || []).map(p => `<option value="${p.id}">${esc(p.name)} — ${money(p.buy_price)}</option>`).join('')}</select></div>
      <div class="modal-grid">
        <div class="field"><label>পণ্যের ক্যাটাগরি *</label><input name="category" id="purchase-category" required list="purchase-categories" placeholder="যেমন: স্টেশনারি"><datalist id="purchase-categories">${[...new Set((data.products || []).map(p => p.category).filter(Boolean))].map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist></div>
        <div class="field"><label>পরিমাণ *</label><input name="qty" type="number" min="1" step="1" required></div>
      </div>
      <div class="field"><label>পণ্যের বিবরণ</label><textarea name="description" rows="2" placeholder="পণ্যের ধরন, ব্র্যান্ড, সাইজ বা অতিরিক্ত তথ্য লিখুন"></textarea></div>
      <div class="modal-grid">
        <div class="field"><label>প্রতি পিস ক্রয়মূল্য (৳) *</label><input name="unit_cost" type="number" min="0" step=".01" required></div>
        <div class="field"><label>সরবরাহকারী</label><input name="supplier" placeholder="সরবরাহকারীর নাম"></div>
      </div>
      <div class="field"><label>ক্রয়ের তারিখ</label><input name="date" type="date" value="${today()}" required></div>
      <div class="field"><label>এখন কত টাকা দিলেন (৳)</label><input name="paid" type="number" min="0" step=".01" placeholder="ফাঁকা = পুরো টাকা দিয়েছেন"><div class="panel-sub" id="p-due"></div></div>
      <label style="display:flex;gap:8px;margin:8px 0"><input type="checkbox" name="upd" checked> পণ্যের ক্রয়মূল্য এই দামে হালনাগাদ করুন</label>
      <button class="btn primary full">ক্রয় সেভ ও স্টক বৃদ্ধি</button>
    </form>
  `);
  const form = $('#entity-form'), productSelect = $('#purchase-product'), categoryInput = $('#purchase-category'), costInput = form.elements.unit_cost;
  const upd9 = () => { const t = (+form.elements.qty.value || 0) * (+costInput.value || 0), pd = form.elements.paid.value === '' ? t : +form.elements.paid.value; $('#p-due').textContent = t ? (pd < t ? 'বাকি থাকবে: ' + money(t - pd) : 'মোট: ' + money(t)) : ''; };
  ['qty', 'unit_cost', 'paid'].forEach(n => form.elements[n].addEventListener('input', upd9));
  productSelect.addEventListener('change', () => {
    const p = (data.products || []).find(x => x.id === productSelect.value);
    if (p) {
      if (!categoryInput.value) categoryInput.value = p.category || '';
      if (!costInput.value) costInput.value = p.buy_price || 0;
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const p = (data.products || []).find(x => x.id === f.product_id);
    const qty = Number(f.qty), cost = Number(f.unit_cost);
    if (!p || !Number.isInteger(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) return toast('সঠিক পণ্য, পরিমাণ ও ক্রয়মূল্য দিন।');
    const tot9 = qty * cost, paid = f.paid === '' ? tot9 : Math.round(Number(f.paid) * 100) / 100;
    if (!(paid >= 0) || paid > tot9) return toast('পরিশোধ ০ থেকে মোট টাকার মধ্যে হতে হবে।');
    if (paid < tot9 && !f.supplier.trim()) return toast('বাকিতে কিনলে সরবরাহকারীর নাম লিখুন।');
    const purchase = {
      id: id(),
      date: f.date || today(),
      product_id: p.id,
      product_name: p.name,
      category: f.category.trim(),
      description: f.description.trim(),
      qty,
      unit_cost: cost,
      total: qty * cost,
      supplier: f.supplier.trim(),
      paid
    };
    try {
      if (mode === 'cloud') {
        const { error } = await db.rpc('record_purchase', { p_purchase: { ...purchase, org_id: orgId } });
        if (error) throw error;
        await loadCloud();
      } else {
        data.purchases.unshift(purchase);
        data.products = data.products.map(x => x.id === p.id ? { ...x, stock: Number(x.stock || 0) + qty } : x);
        persist();
      }
      if (f.upd) { const q = (data.products || []).find(x => x.id === p.id); if (q) await saveRow('products', { ...q, buy_price: cost }); }
      closeModal();
      renderAll();
      toast('ক্রয় রেকর্ড হয়েছে; স্টক বেড়েছে।');
    } catch (err) {
      toast('ক্রয় সেভ হয়নি: ' + err.message);
    }
  });
}

async function completeSale() {
  if (!cart.length) return toast('কার্টে পণ্য যোগ করুন।');
  for (const c of cart) {
    const p = (data.products || []).find(x => x.id === c.id);
    if (!c.service && (!p || p.stock < c.qty)) return toast(`${c.name}: পর্যাপ্ত স্টক নেই।`);
  }
  const total = cartTotalAmount();
  const paid = Number($('#pos-paid')?.value || 0);
  if (paid < 0 || paid > total) return toast('পরিশোধের পরিমাণ মোট বিলের বেশি বা ঋণাত্মক হতে পারে না।');
  const customerId = $('#pos-customer')?.value || null;
  const customer = (data.customers || []).find(x => x.id === customerId);
  const sale = {
    id: id(),
    memo: 'HS-' + Date.now().toString().slice(-7),
    date: today(),
    customer_id: customerId,
    customer_name: customer?.name || 'সাধারণ ক্রেতা',
    items: cart.map(x => ({ ...x })),
    total,
    paid,
    due: Math.round((total - paid) * 100) / 100,
    cost: cart.reduce((s, x) => s + x.qty * x.buy_price, 0),
    payment_method: $('#pos-method')?.value || 'নগদ'
  };
  try {
    if (mode === 'cloud') {
      const { error } = await db.rpc('complete_sale', { p_sale: { ...sale, org_id: orgId } });
      if (error) throw error;
      await loadCloud();
    } else {
      await saveRow('sales', sale);
      for (const c of cart.filter(x => !x.service)) {
        const p = data.products.find(x => x.id === c.id);
        await saveRow('products', { ...p, stock: p.stock - c.qty });
      }
      if (customer && sale.due > 0) await saveRow('customers', { ...customer, due: Number(customer.due || 0) + sale.due });
    }
    cart = [];
    renderAll();
    nav('pos');
    toast('বিক্রয় সম্পন্ন হয়েছে। মেমো: ' + sale.memo);
    printMemoModal(sale.id);
  } catch (e) {
    toast('বিক্রয় সম্পন্ন হয়নি: ' + e.message);
  }
}

async function collectDue(cid) {
  const c = (data.customers || []).find(x => x.id === cid);
  if (!c) return;
  modal('বাকি আদায় — ' + esc(c.name), `
    <p class="muted small">বর্তমান বকেয়া: <b>${money(c.due)}</b></p>
    <form id="entity-form">
      <div class="field"><label>আদায়ের পরিমাণ (৳)</label><input name="amount" type="number" min=".01" max="${c.due}" step=".01" required></div>
      <div class="field"><label>পেমেন্ট মাধ্যম</label><select name="method"><option>নগদ</option><option>bKash</option><option>Nagad</option><option>রকেট</option><option>উপায়</option><option>ব্যাংক</option></select></div>
      <button class="btn primary full">আদায় সেভ করুন</button>
    </form>
  `);
  $('#entity-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const a = Number(f.amount);
    const method = f.method || 'নগদ';
    if (a <= 0 || a > c.due) return toast('আদায়ের পরিমাণ বকেয়ার মধ্যে হতে হবে।');
    try {
      const rec = { id: id(), customer_id: c.id, customer_name: c.name, date: today(), amount: a, method };
      if (mode === 'cloud') {
        const { error } = await db.rpc('collect_customer_due', { p_customer_id: c.id, p_amount: a, p_method: method });
        if (error) throw error;
        await loadCloud();
      } else {
        await saveRow('customers', { ...c, due: Number(c.due || 0) - a });
        await saveRow('due_collections', rec);
      }
      closeModal();
      renderAll();
      toast('বাকি আদায় রেকর্ড হয়েছে।');
    } catch (err) {
      toast(err.message);
    }
  });
}

document.addEventListener('click', async e => {
  const p = e.target.closest('[data-page]');
  if (p) { nav(p.dataset.page); return; }
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const a = b.dataset.action, oid = b.dataset.id;

  if (a === 'modal-close' && (b === e.target || b.tagName === 'BUTTON')) closeModal();
  if (a === 'refresh') {
    try { if (mode === 'cloud') await loadCloud(); } catch (err) { return toast(err.message); }
    renderAll();
    toast('তথ্য রিফ্রেশ হয়েছে।');
  }
  if (a === 'new-product') productForm();
  if (a === 'edit-product') productForm((data.products || []).find(x => x.id === oid));
  if (a === 'new-customer') customerForm();
  if (a === 'new-expense') expenseForm();
  if (a === 'new-income') incomeForm();
  if (a === 'new-purchase') purchaseForm();
  if (a === 'new-job') jobForm();
  if (a === 'deliver-job') deliverJob(oid);
  if (a === 'print-memo') printMemoModal(oid);

  if (a === 'cart-add') {
    const p = (data.products || []).find(x => x.id === oid);
    const c = cart.find(x => x.id === oid);
    if (p && p.stock > (c?.qty || 0)) {
      if (c) c.qty++;
      else cart.push({ id: p.id, name: p.name, price: Number(p.sell_price), buy_price: Number(p.buy_price), qty: 1 });
      renderPos();
    } else {
      toast('পর্যাপ্ত স্টক নেই।');
    }
  }
  if (a === 'cart-remove') { cart = cart.filter(x => x.id !== oid); renderPos(); }
  if (a === 'qty-plus' || a === 'qty-minus') {
    const c = cart.find(x => x.id === oid);
    const p = (data.products || []).find(x => x.id === oid);
    if (c) {
      if (a === 'qty-plus' && (c.service || (p && c.qty < p.stock))) c.qty++;
      else if (a === 'qty-plus') toast('স্টক শেষ।');
      else c.qty--;
      if (c.qty <= 0) cart = cart.filter(x => x.id !== oid);
      renderPos();
    }
  }
  if (a === 'clear-cart') { cart = []; renderPos(); }
  if (a === 'complete-sale') completeSale();
  if (a === 'collect-due') collectDue(oid);
  if (a === 'backup' || a === 'backup-btn') downloadBackup();
  if (a === 'export-csv') downloadCSV();
});

function downloadBackup() {
  const blob = new Blob([JSON.stringify({ version: 2, exported_at: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
  download(blob, 'humayun-smart-shop-backup-' + today() + '.json');
  toast('ব্যাকআপ ডাউনলোড শুরু হয়েছে।');
}
function downloadCSV() {
  const rows = [['date', 'memo', 'customer', 'method', 'total', 'paid', 'due'], ...(data.sales || []).map(x => [x.date, x.memo, x.customer_name, x.payment_method || 'নগদ', x.total, x.paid, x.due])];
  const csv = '\ufeff' + rows.map(r => r.map(v => '"' + (/^[=+\-@]/.test(String(v ?? '')) ? "'" : '') + String(v ?? '').replaceAll('"', '""') + '"').join(',')).join('\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'sales-report-' + today() + '.csv');
}
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}

function convertLegacyBackup(d) {
  const pm = new Map(), cm = new Map();
  const products = (d.products || []).map(p => {
    const nid = id();
    pm.set(String(p.id), nid);
    return { id: nid, name: p.name || 'নামহীন পণ্য', sku: p.sku || '', category: p.category || '', buy_price: +(p.buy_price ?? p.buyPrice ?? 0), sell_price: +(p.sell_price ?? p.sellPrice ?? 0), stock: Math.max(0, Math.floor(+(p.stock || 0))), min_stock: +(p.min_stock ?? p.minStock ?? 5) };
  });
  const customers = (d.customers || []).map(c => {
    const nid = id();
    cm.set(String(c.id), nid);
    return { id: nid, name: c.name || 'নামহীন কাস্টমার', phone: c.phone || '', address: c.address || '', due: Math.max(0, +(c.due ?? c.totalDue ?? 0)) };
  });
  const sales = [], expenses = [], incomes = [], due_collections = [], purchases = [], jobs = d.jobs || [], legacy_history = [];
  for (const t of (d.transactions || [])) {
    if (t.type === 'sale') {
      const items = (t.items || []).map(i => ({ id: pm.get(String(i.productId || i.id)) || '', name: i.name || i.productName || 'পণ্য', qty: +i.qty || 0, price: +(i.sellPrice ?? i.price ?? 0), buy_price: +(i.buyPrice ?? i.buy_price ?? 0) }));
      const total = Math.max(0, Number(t.netTotal ?? t.total ?? 0) || 0);
      const paid = Math.max(0, Math.min(total, Number(t.paidAmount ?? t.paid ?? 0) || 0));
      sales.push({ id: id(), memo: t.id || 'LEGACY', date: t.date || today(), customer_id: cm.get(String(t.customerId)) || null, customer_name: t.customerName || 'সাধারণ ক্রেতা', items, total, paid, due: Math.max(0, total - paid), cost: Math.max(0, Number(t.totalCost ?? 0) || 0), payment_method: t.method || 'নগদ' });
    } else if (t.type === 'expense') {
      expenses.push({ id: id(), date: t.date || today(), note: t.description || t.category || 'পুরোনো খরচ', category: t.category || 'অন্যান্য', amount: +t.amount || 0 });
    } else if (t.type === 'purchase') {
      purchases.push({ id: id(), date: t.date || today(), product_id: pm.get(String(t.productId)) || null, product_name: products.find(p => p.id === pm.get(String(t.productId)))?.name || 'পুরোনো পণ্য', qty: +t.qty || 1, unit_cost: (+t.amount || 0) / (+t.qty || 1), total: +t.amount || 0, supplier: 'পুরোনো রেকর্ড' });
    } else if (t.type === 'income') {
      incomes.push({ id: id(), date: t.date || today(), note: t.description || t.category || 'পুরোনো আয়', category: t.category || 'অন্যান্য আয়', amount: +t.amount || 0 });
    } else if (t.type === 'due_collection') {
      due_collections.push({ id: id(), customer_id: cm.get(String(t.customerId)) || null, customer_name: t.customerName || '', date: t.date || today(), amount: +t.amount || 0, method: t.method || 'নগদ' });
    } else {
      legacy_history.push({ id: id(), payload: t });
    }
  }
  return {
    products,
    customers,
    sales,
    expenses: expenses.filter(x => x.amount > 0),
    incomes: incomes.filter(x => x.amount > 0),
    due_collections: due_collections.filter(x => x.amount > 0),
    purchases: purchases.filter(x => x.qty > 0),
    jobs,
    legacy_history,
    settings: { shop_name: d.shop?.name || 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার', phone: d.shop?.phone || '', address: d.shop?.address || '', initial_capital: d.settings?.initial_capital || 0, logo_url: d.settings?.logo_url || '' }
  };
}

async function importBackup(e) {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text()), d = parsed.data || parsed;
    if (!Array.isArray(d.products) || !Array.isArray(d.customers) || (!Array.isArray(d.sales) && !Array.isArray(d.transactions))) throw Error('ব্যাকআপ ফরম্যাট সঠিক নয়');
    if (!confirm('বর্তমান ডেটার সঙ্গে ব্যাকআপের তথ্য যোগ হবে। একই ব্যাকআপ একাধিকবার ইমপোর্ট করবেন না। এগোবেন?')) return;
    const converted = convertLegacyBackup(d);
    if (mode === 'cloud') {
      for (const table of ['products', 'customers', 'sales', 'expenses', 'incomes', 'due_collections', 'purchases', 'jobs', 'legacy_history']) {
        const rows = (converted[table] || []).map(r => ({ ...r, org_id: orgId }));
        if (rows.length) {
          const { error } = await db.from(table).upsert(rows);
          if (error) throw error;
        }
      }
      const { error: se } = await db.from('shop_settings').upsert({ org_id: orgId, ...converted.settings }, { onConflict: 'org_id' });
      if (se) throw se;
      await loadCloud();
    } else {
      for (const k of Object.keys(converted)) if (Array.isArray(converted[k])) data[k] = [...(data[k] || []), ...converted[k]];
      persist();
    }
    renderAll();
    toast('ব্যাকআপ নতুন ফরম্যাটে ইমপোর্ট হয়েছে।');
  } catch (err) {
    toast('ইমপোর্ট ব্যর্থ: ' + err.message);
  }
}

$('#navigation').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) nav(b.dataset.page); });
$('#menu-btn').onclick = () => $('#sidebar').classList.add('open');
$('#sidebar-close').onclick = () => $('#sidebar').classList.remove('open');
$('#quick-sale-btn').onclick = () => nav('pos');
$('#backup-btn').onclick = downloadBackup;
$('#logout-btn').onclick = async () => { if (mode === 'cloud') await db.auth.signOut(); else toast('লোকাল মোডে লগইন নেই।'); };
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!db) return;
  const { error } = await db.auth.signInWithPassword({ email: $('#login-email').value, password: $('#login-password').value });
  if (error) $('#auth-note').textContent = 'লগইন ব্যর্থ: ' + error.message;
});

// ===== চূড়ান্ত আপডেট =====
document.head.insertAdjacentHTML('beforeend', `<style>#print-area{display:none}.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 10px}#bnav{display:none}
@media print{body>*:not(#print-area){display:none!important}#print-area{display:block;color:#000;font-size:12px}#print-area table{width:100%;min-width:0!important}}
@media screen{html.dark{filter:invert(.9) hue-rotate(180deg);background:#fff}html.dark img{filter:invert(1) hue-rotate(180deg)}}
@media screen and (max-width:760px){#bnav{display:flex;position:fixed;left:6px;right:6px;bottom:6px;z-index:20;background:#101c35;border-radius:14px}#bnav button{flex:1;background:none;border:0;color:#fff;padding:12px 0}#app{padding-bottom:64px}}</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="print-area"></div>');
$('#app').insertAdjacentHTML('beforeend', `<nav id="bnav">${[['dashboard','হোম'],['pos','বিক্রয়'],['products','স্টক'],['customers','বাকি'],['reports','রিপোর্ট']].map(([p,l]) => `<button data-page="${p}">${l}</button>`).join('')}</nav>`);
$('#backup-btn').insertAdjacentHTML('beforebegin', '<button class="btn ghost" id="dark-btn">🌙</button>');
$('#dark-btn').onclick = () => localStorage.setItem('hs_dark', document.documentElement.classList.toggle('dark') ? '1' : '0');
if (localStorage.getItem('hs_dark') === '1') document.documentElement.classList.add('dark');

function printHtml(html, size = 'a4') {
  $('#print-area').innerHTML = `<style>@page{size:${size === 'a4' ? 'A4' : size + 'mm auto'};margin:${size === 'a4' ? '12mm' : '2mm'}}</style><div style="${size === 'a4' ? '' : `width:${size - 8}mm`}">${html}</div>`;
  window.print();
}
function memoCore(s, size = 'a4') {
  s = memoView(s);
  const th = size !== 'a4', fs = size === '58' ? 11 : size === '80' ? 12 : 14;
  const items = s.items || [], cu = (data.customers || []).find(x => x.id === s.customer_id);
  const st = data.settings || {}, due = Number(s.due) || 0;
  const logo = /^(https?:|data:image)/.test(st.logo_url || '') ? `<img src="${esc(st.logo_url)}" alt="" style="max-height:${th ? 38 : 60}px;display:block;margin:0 auto 6px">` : '';
  const line = (a, b, strong) => `<tr><td style="padding:3px 0;${strong ? 'font-weight:700' : ''}">${a}</td><td style="text-align:right;${strong ? 'font-weight:700' : ''}">${b}</td></tr>`;
  const totals = `<table style="width:100%;border-collapse:collapse;font-size:${fs}px">${s._disc ? line('উপমোট', money(s._sub)) + line('ডিসকাউন্ট', '− ' + money(s._disc)) : ''}${line('মোট', money(s.total), true)}${line('পরিশোধ' + (s.payment_method ? ` (${esc(s.payment_method)})` : ''), money(s.paid))}${due > 0 ? line('<span style="color:#b42318">বাকি</span>', `<b style="color:#b42318">${money(due)}</b>`) : ''}</table>`;
  const stamp = due > 0 ? `<div style="border:1.5px solid #b42318;color:#b42318;border-radius:8px;padding:4px 10px;display:inline-block;font-weight:700">বাকি ${money(due)}</div>` : `<div style="border:1.5px solid #067647;color:#067647;border-radius:8px;padding:4px 10px;display:inline-block;font-weight:700">✔ পরিশোধিত</div>`;
  const foot = `<div style="text-align:center;margin-top:${th ? 8 : 18}px">${stamp}<div style="margin-top:8px;font-weight:700">ধন্যবাদ, আবার আসবেন 🙏</div><div style="font-size:${fs - 2}px;color:#667085">${esc(st.shop_name || '')}</div></div>`;
  if (th) {
    return `<div style="font-size:${fs}px;line-height:1.45;color:#000;font-family:inherit">${logo}<div style="text-align:center"><div style="font-size:${fs + 3}px;font-weight:800">${esc(st.shop_name || '')}</div>${esc(st.address || '')}${st.phone ? '<br>📞 ' + esc(st.phone) : ''}</div><div style="border-top:1px dashed #000;border-bottom:1px dashed #000;margin:6px 0;padding:4px 0;text-align:center;font-weight:700">ক্যাশ মেমো</div><div>মেমো: ${esc(s.memo)}<br>তারিখ: ${bnDate(s.date)}<br>ক্রেতা: ${esc(s.customer_name || 'সাধারণ ক্রেতা')}${cu?.phone ? ' (' + esc(cu.phone) + ')' : ''}</div><table style="width:100%;border-collapse:collapse;margin-top:6px;border-top:1px dashed #000">${items.map(i => `<tr><td colspan="2" style="padding-top:4px"><b>${esc(i.name)}</b></td></tr><tr><td style="color:#333">${bnQ(i.qty)} × ${money(i.price)}</td><td style="text-align:right">${money(i.qty * i.price)}</td></tr>`).join('')}</table><div style="border-top:1px dashed #000;margin-top:6px;padding-top:4px">${totals}</div>${foot}</div>`;
  }
  return `<div style="font-size:${fs}px;color:#101828;border:1px solid #d0d5dd;border-radius:14px;overflow:hidden;font-family:inherit"><div style="background:#101c35;color:#fff;padding:18px 22px;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact">${logo}<div style="font-size:22px;font-weight:800;color:#f2c14e">${esc(st.shop_name || '')}</div><div style="opacity:.9">${esc(st.address || '')}${st.phone ? ' • 📞 ' + esc(st.phone) : ''}</div></div><div style="padding:18px 22px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px"><div><div style="color:#667085;font-size:12px">ক্রেতা</div><b style="font-size:16px">${esc(s.customer_name || 'সাধারণ ক্রেতা')}</b>${cu?.phone ? '<div>' + esc(cu.phone) + '</div>' : ''}</div><div style="text-align:right"><div style="color:#667085;font-size:12px">ক্যাশ মেমো</div><b style="font-size:16px">${esc(s.memo)}</b><div>${bnDate(s.date)}</div></div></div><table style="width:100%;border-collapse:collapse;border:1px solid #eaecf0"><thead><tr style="background:#f2f4f7;-webkit-print-color-adjust:exact;print-color-adjust:exact"><th style="padding:8px 10px;text-align:left;width:34px">#</th><th style="text-align:left">বিবরণ</th><th>সংখ্যা</th><th style="text-align:right">দর</th><th style="text-align:right;padding-right:10px">টাকা</th></tr></thead><tbody>${items.map((i, n) => `<tr style="border-top:1px solid #eaecf0"><td style="padding:8px 10px">${n + 1}</td><td>${esc(i.name)}</td><td align="center">${bnQ(i.qty)}</td><td align="right">${money(i.price)}</td><td align="right" style="padding-right:10px"><b>${money(i.qty * i.price)}</b></td></tr>`).join('')}</tbody></table><div style="width:min(290px,100%);margin:14px 0 0 auto">${totals}</div>${foot}</div></div>`;
}
const bnQ = n => Number(n).toLocaleString('bn-BD');
function memoHtml(s, size = 'a4') {
  return `<style>.mm table{min-width:0!important;width:100%;border-collapse:collapse}.mm th,.mm td{font-size:inherit;color:inherit;background:none;border:0;padding:3px 0;font-weight:inherit}.mm th{font-weight:700;color:#475467}.mm [align=right]{text-align:right}.mm [align=center]{text-align:center}</style><div class="mm">${memoCore(s, size)}</div>`;
}
function showMemo(s) {
  s = memoView(s);
  const wrap = z => z === 'a4' ? '' : `width:${z === '80' ? 72 : 48}mm;margin:0 auto;`;
  modal('ক্যাশ মেমো', `<div class="field"><label>কাগজের মাপ</label><select id="m-size"><option value="a4">A4</option><option value="80">৮০ মিমি</option><option value="58">৫৮ মিমি</option></select></div><div id="m-prev" style="max-height:55vh;overflow:auto;background:#fff;border-radius:12px;padding:8px"></div><div class="chips" style="margin-top:12px"><button class="btn primary" id="m-print">🖨️ প্রিন্ট</button><button class="btn ghost" id="m-wa">WhatsApp</button></div>`);
  const draw = () => { const z = $('#m-size').value; $('#m-prev').innerHTML = `<div style="${wrap(z)}">${memoHtml(s, z)}</div>`; };
  $('#m-size').value = localStorage.getItem('hs_size') || 'a4';
  $('#m-size').onchange = draw; draw();
  $('#m-print').onclick = () => { const z = $('#m-size').value; localStorage.setItem('hs_size', z); printHtml(memoHtml(s, z), z); };
  $('#m-wa').onclick = () => {
    const phone = cleanPhone((data.customers || []).find(c => c.id === s.customer_id)?.phone);
    const text = [`*${data.settings.shop_name}*`, `মেমো: ${s.memo} | ${bnDate(s.date)}`, '', ...(s.items || []).map(i => `• ${i.name} — ${i.qty} × ${money(i.price)} = ${money(i.qty * i.price)}`), '', ...(s._disc ? [`উপমোট: ${money(s._sub)}`, `ডিসকাউন্ট: − ${money(s._disc)}`] : []), `মোট: ${money(s.total)}`, `পরিশোধ: ${money(s.paid)}`, Number(s.due) > 0 ? `বাকি: ${money(s.due)}` : '✔ পরিশোধিত', '', 'ধন্যবাদ, আবার আসবেন 🙏'].join('\n');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  };
}
printMemoModal = sid => { const s = data.sales.find(x => x.id === sid); if (s) showMemo(s); };

const SERVICES = ['ফটোকপি', 'সাদা-কালো প্রিন্ট', 'রঙিন প্রিন্ট', 'অনলাইন আবেদন', 'কম্পিউটার কম্পোজ', 'ভূমি সেবা', 'বিকাশ কমিশন', 'নগদ কমিশন', 'রকেট কমিশন', 'উপায় কমিশন', 'অন্যান্য সেবা'];
function serviceForm(name) {
  modal(name, `<form id="entity-form"><div class="field"><label>সংখ্যা</label><input name="qty" type="number" min="1" value="1" required></div><div class="field"><label>দর / কমিশন (৳)</label><input name="rate" type="number" min=".01" step=".01" required></div><button class="btn primary full">সেভ করুন</button></form>`);
  $('#entity-form').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button'), qty = +e.target.elements.qty.value, rate = +e.target.elements.rate.value;
    btn.disabled = true;
    try {
      await saveRow('incomes', { id: id(), date: today(), note: `${name} × ${qty}`, category: 'সেবা', amount: qty * rate });
      if (mode === 'cloud') await loadCloud();
      renderAll();
      showMemo({ memo: 'SV-' + Date.now().toString().slice(-7), date: today(), items: [{ name, qty, price: rate }], total: qty * rate, paid: qty * rate, due: 0 });
    } catch (err) { btn.disabled = false; toast('সেভ হয়নি: ' + err.message); }
  };
}

let paidTyped = false;
const basePos = renderPos;
renderPos = function () {
  const c = $('#pos-customer')?.value, m = $('#pos-method')?.value, paid = $('#pos-paid')?.value;
  basePos();
  if (!cart.length) paidTyped = false;
  else {
    if (c) $('#pos-customer').value = c;
    if (m) $('#pos-method').value = m;
    if (paidTyped) $('#pos-paid').value = paid;
  }
  $('#pos-paid').dispatchEvent(new Event('input'));
  $('#pos-paid').addEventListener('input', () => paidTyped = true);
  $('#page-pos').insertAdjacentHTML('afterbegin', `<div class="panel" style="margin-bottom:14px"><b>সেবার দ্রুত বাটন</b><div class="chips">${SERVICES.map(n => `<button class="btn ghost" data-svc="${n}">${n}</button>`).join('')}</div></div>`);
  document.querySelectorAll('[data-svc]').forEach(b => b.onclick = () => serviceForm(b.dataset.svc));
};
const baseSale = completeSale;
completeSale = async function () {
  if (cart.length && !$('#pos-customer').value && Number($('#pos-paid').value) < cartTotalAmount()) return toast('বাকিতে বিক্রি করতে কাস্টমার বাছুন।');
  await baseSale();
};

async function erase(table, row) {
  if (!row || !confirm('এই রেকর্ডটি স্থায়ীভাবে মুছবেন?')) return;
  if (table === 'customers' && row.due > 0) return toast('বাকি থাকা কাস্টমার মোছা যাবে না।');
  try {
    if (mode === 'cloud') {
      if (table === 'sales') {
        const { error } = await db.rpc('delete_sale', { p_id: row.id });
        if (error) throw error;
      } else {
        const { data: gone, error } = await db.from(table).delete().eq('id', row.id).select();
        if (error) throw error;
        if (!gone.length) throw Error('মোছার অনুমতি নেই');
      }
      await loadCloud();
    } else {
      if (table === 'sales') {
        for (const i of row.items || []) { const p = data.products.find(x => x.id === i.id); if (p) p.stock = Number(p.stock) + i.qty; }
        const c = data.customers.find(x => x.id === row.customer_id); if (c) c.due = Math.max(0, c.due - row.due);
      }
      await removeRow(table, row.id);
    }
    renderAll(); toast('মুছে ফেলা হয়েছে।');
  } catch (err) { toast('মোছা যায়নি: ' + err.message); }
}
function addDelete(selector, table, list) {
  document.querySelectorAll(selector).forEach((tr, i) => {
    const b = document.createElement('button');
    b.className = 'btn ghost'; b.textContent = '🗑️'; b.title = 'মুছুন';
    b.onclick = () => erase(table, list[i]);
    tr.insertCell().append(b);
  });
  const head = document.querySelector(selector)?.closest('table').querySelector('thead tr');
  if (head) head.insertAdjacentHTML('beforeend', '<th>মুছুন</th>');
}
const bd = renderDashboard, br = renderReports, bp = renderProducts, bc = renderCustomers, ba = renderAccounts, bj = renderJobs;
renderDashboard = () => { bd(); addDelete('#page-dashboard tbody tr', 'sales', sortedSales()); };
renderProducts = () => { bp(); addDelete('#page-products tbody tr', 'products', data.products); };
renderCustomers = () => { bc(); addDelete('#page-customers tbody tr', 'customers', data.customers); };
renderJobs = () => { bj(); addDelete('#page-jobs tbody tr', 'jobs', [...data.jobs].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))); };
renderAccounts = () => {
  ba();
  const bodies = document.querySelectorAll('#page-accounts tbody');
  bodies[0].id = 'exp-rows'; bodies[1].id = 'inc-rows';
  addDelete('#exp-rows tr', 'expenses', data.expenses); addDelete('#inc-rows tr', 'incomes', data.incomes);
};
renderReports = () => {
  br(); addDelete('#page-reports tbody tr', 'sales', sortedSales());
  $('#page-reports').insertAdjacentHTML('afterbegin', `<div class="panel" style="margin-bottom:14px"><h3>তারিখ অনুযায়ী রিপোর্ট</h3><div class="chips"><input type="date" id="r-from" value="${today().slice(0, 8)}01"><input type="date" id="r-to" value="${today()}"><button class="btn ghost" id="r-print">প্রিন্ট</button></div><div id="r-out"></div></div>`);
  const run = () => {
    const f = $('#r-from').value, t = $('#r-to').value, inRange = a => a.filter(x => x.date >= f && x.date <= t);
    const s = inRange(data.sales), total = sum(s, x => x.total), cost = sum(s, x => x.cost), inc = sum(inRange(data.incomes), x => x.amount), exp = sum(inRange(data.expenses), x => x.amount);
    $('#r-out').innerHTML = `${bnDate(f)} – ${bnDate(t)}<br>বিক্রয়: ${money(total)}<br>পণ্যের ক্রয়মূল্য: ${money(cost)}<br>সেবা ও অন্যান্য আয়: ${money(inc)}<br>খরচ: ${money(exp)}<br><b>নিট লাভ: ${money(total - cost + inc - exp)}</b>`;
  };
  $('#r-from').onchange = $('#r-to').onchange = run;
  $('#r-print').onclick = () => printHtml(`<h3>${esc(data.settings.shop_name)}</h3>${$('#r-out').innerHTML}`);
  run();
};

const legacyImport = importBackup;
importBackup = async function (e) {
  try {
    const parsed = JSON.parse(await e.target.files[0].text()), d = parsed.data || parsed;
    if (!Array.isArray(d.sales)) return legacyImport(e);
    if (!confirm('ব্যাকআপের যে রেকর্ডগুলো নেই সেগুলো যোগ হবে। এগোবেন?')) return;
    for (const t of CLOUD_TABLES) {
      const rows = d[t] || [];
      if (!rows.length) continue;
      if (mode === 'cloud') {
        const { error } = await db.from(t).upsert(rows.map(r => ({ ...r, org_id: orgId })), { ignoreDuplicates: true });
        if (error) throw error;
      } else {
        const have = new Set((data[t] || []).map(x => x.id));
        data[t] = [...(data[t] || []), ...rows.filter(r => !have.has(r.id))];
      }
    }
    if (mode === 'cloud') await loadCloud(); else persist();
    renderAll(); toast('ব্যাকআপ ফেরত আনা হয়েছে।');
  } catch (err) { toast('ইমপোর্ট ব্যর্থ: ' + err.message); }
};

// ===== আপডেট ২ =====
document.head.insertAdjacentHTML('beforeend', '<style>.sidebar{overflow-y:auto;overscroll-behavior:contain;z-index:30}.sidebar>*{flex-shrink:0}#svc-panel .btn{flex:1 1 160px;padding:16px;font-size:15px}</style>');
const GROUPS = {
  '🖨️ ফটোকপি · প্রিন্ট · কম্পোজ': ['ফটোকপি', 'সাদা-কালো প্রিন্ট', 'রঙিন প্রিন্ট', 'কম্পিউটার কম্পোজ'],
  '🌐 অনলাইন সেবা': ['অনলাইন আবেদন', 'ভূমি সেবা'],
  '➕ অন্যান্য সেবা': ['বিকাশ কমিশন', 'নগদ কমিশন', 'রকেট কমিশন', 'উপায় কমিশন', 'অন্যান্য সেবা']
};
function openGroup(title, buttons) {
  modal(title, `<div class="chips">${buttons.map((b, i) => `<button type="button" class="btn ghost" data-pick="${i}">${esc(b)}</button>`).join('') || 'স্টেশনারি ক্যাটাগরির কোনো পণ্য নেই।'}</div>`);
}
const prevPos = renderPos;
renderPos = function () {
  prevPos();
  const panel = document.querySelector('#page-pos [data-svc]').closest('.panel');
  panel.id = 'svc-panel';
  panel.innerHTML = `<b>দ্রুত সেবা</b><div class="chips">${[...Object.keys(GROUPS), '📚 স্টেশনারি পণ্য'].map(n => `<button type="button" class="btn ghost">${n}</button>`).join('')}</div>`;
  panel.querySelectorAll('button').forEach(btn => btn.onclick = () => {
    const title = btn.textContent, list = GROUPS[title];
    if (list) {
      openGroup(title, list);
      document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => serviceForm(list[b.dataset.pick]));
    } else {
      const items = data.products.filter(p => p.category === 'স্টেশনারি');
      openGroup(title, items.map(p => `${p.name} — ${money(p.sell_price)} (স্টক ${p.stock})`));
      document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
        const p = items[b.dataset.pick], c = cart.find(x => x.id === p.id);
        if (p.stock <= (c?.qty || 0)) return toast('পর্যাপ্ত স্টক নেই।');
        if (c) c.qty++; else cart.push({ id: p.id, name: p.name, price: Number(p.sell_price), buy_price: Number(p.buy_price), qty: 1 });
        closeModal(); renderPos();
      });
    }
  });
};
// দুইবার চাপলে একই হিসাব দুইবার সেভ হওয়া বন্ধ
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.dataset.busy) { e.preventDefault(); e.stopPropagation(); return; }
  f.dataset.busy = '1'; setTimeout(() => delete f.dataset.busy, 450);
}, true);
const prevSale = completeSale;
let selling = false;
completeSale = async function () {
  if (selling) return;
  selling = true;
  try { await prevSale(); } finally { selling = false; }
};
// নতুন তারিখের হিসাব উপরে
const prevAll = renderAll;
renderAll = function () {
  for (const t of ['expenses', 'incomes', 'due_collections']) data[t].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  prevAll();
};
const prevForm = productForm;
productForm = function (p = {}) {
  prevForm(p);
  const list = [...new Set(['স্টেশনারি', ...data.products.map(x => x.category).filter(Boolean)])];
  $('#entity-form [name=category]').outerHTML = `<input name="category" required list="cat-list" autocomplete="off" placeholder="বাছুন বা নতুন লিখুন" value="${esc(p.category || '')}"><datalist id="cat-list">${list.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
};

// ===== আপডেট ৩: সেবা কার্টে, সরাসরি প্রিন্ট =====
serviceForm = function (name) {
  modal(name, `<form id="entity-form"><div class="field"><label>সংখ্যা</label><input name="qty" type="number" min="1" step="1" value="1" required></div><div class="field"><label>দর / কমিশন (৳)</label><input name="rate" type="number" min=".01" step=".01" required value="${localStorage.getItem('hs_rate_' + name) || ''}"></div><button class="btn primary full">কার্টে যোগ করুন</button></form>`);
  const f = $('#entity-form');
  f.elements.qty.select();
  f.onsubmit = e => {
    e.preventDefault();
    const qty = Math.floor(+f.elements.qty.value), price = +f.elements.rate.value;
    if (!(qty > 0) || !(price > 0)) return;
    localStorage.setItem('hs_rate_' + name, price);
    const sid = `svc:${name}:${price}`, c = cart.find(x => x.id === sid);
    if (c) c.qty += qty; else cart.push({ id: sid, name, price, buy_price: 0, qty, service: true });
    closeModal(); renderPos(); toast(name + ' কার্টে যোগ হয়েছে।');
  };
};
let autoPrint = false;
const prevMemo = printMemoModal;
printMemoModal = sid => { prevMemo(sid); if (autoPrint) { autoPrint = false; $('#m-print')?.click(); } };
const prevPos3 = renderPos;
renderPos = function () {
  const given = $('#pos-given')?.value;
  prevPos3();
  const done = $('#page-pos [data-action="complete-sale"]');
  done.insertAdjacentHTML('beforebegin', `<div class="field"><label>ক্রেতা হাতে দিলেন (৳)</label><input id="pos-given" type="number" min="0" step=".01"><div class="panel-sub" id="pos-change"></div></div><button type="button" class="btn primary full" id="sale-print" style="margin-bottom:8px">🖨️ বিক্রয় সম্পন্ন ও প্রিন্ট</button>`);
  const change = () => { const g = +$('#pos-given').value; $('#pos-change').textContent = g ? (g >= cartTotalAmount() ? 'ফেরত দিন: ' + money(g - cartTotalAmount()) : 'কম আছে: ' + money(cartTotalAmount() - g)) : ''; };
  if (cart.length && given) $('#pos-given').value = given;
  $('#pos-given').oninput = change; change();
  $('#sale-print').onclick = async () => { autoPrint = true; await completeSale(); autoPrint = false; };
};
const prevDeliver = deliverJob, delivering = new Set();
deliverJob = async function (jid) {
  if (delivering.has(jid)) return;
  delivering.add(jid);
  try { await prevDeliver(jid); } finally { delivering.delete(jid); }
};

// ===== আপডেট ৪: বিবরণ, ব্যাংকিং সেবা, কাস্টমার =====
const BANKS = ['বিকাশ', 'নগদ', 'রকেট', 'উপায়', 'অন্যান্য ব্যাংকিং'];
GROUPS['➕ অন্যান্য সেবা'] = [...BANKS, 'অন্যান্য সেবা'];
serviceForm = function (name) {
  const bank = BANKS.includes(name);
  modal(name, `<form id="entity-form">${bank ? `<div class="field"><label>লেনদেনের ধরন</label><select name="kind"><option>সেন্ড মানি</option><option>রিসিভ মানি</option><option>ক্যাশ ইন</option><option>ক্যাশ আউট</option></select></div><div class="modal-grid"><div class="field"><label>লেনদেনের টাকা (৳)</label><input name="amt" type="number" min="1" step=".01" required></div><div class="field"><label>গ্রাহকের মোবাইল</label><input name="mobile" inputmode="tel"></div></div>` : `<div class="field"><label>সংখ্যা</label><input name="qty" type="number" min="1" step="1" value="1" required></div>`}<div class="field"><label>বিবরণ</label><input name="desc" maxlength="120" placeholder="যেমন: চাকরির আবেদন, খতিয়ান"></div><div class="field"><label>${bank ? 'কমিশন / চার্জ (৳)' : 'দর (৳)'}</label><input name="rate" type="number" min="0" step=".01" required value="${bank ? '' : localStorage.getItem('hs_rate_' + name) || ''}"></div><button class="btn primary full">কার্টে যোগ করুন</button></form>`);
  const f = $('#entity-form');
  f.onsubmit = e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), qty = bank ? 1 : Math.floor(+v.qty), price = +v.rate;
    if (!(qty > 0) || !(price >= 0)) return;
    if (!bank) localStorage.setItem('hs_rate_' + name, price);
    const label = [name, bank ? `${v.kind} ${money(v.amt)}` : '', (v.mobile || '').trim(), v.desc.trim()].filter(Boolean).join(' • ');
    cart.push({ id: 'svc:' + id(), name: label, price, buy_price: 0, qty, service: true });
    closeModal(); renderPos(); toast(name + ' কার্টে যোগ হয়েছে।');
  };
};
const prevPos4 = renderPos;
renderPos = function () {
  prevPos4();
  $('#pos-customer').insertAdjacentHTML('afterend', '<button type="button" class="btn ghost" data-action="new-customer" style="margin-top:8px">＋ নতুন কাস্টমার</button>');
};

// ===== আপডেট ৫: পূর্ণ যাচাই ও সংশোধন =====
const prevAll5 = renderAll;
renderAll = function () {
  data.products.sort((a, b) => String(a.name).localeCompare(b.name, 'bn'));
  data.customers.sort((a, b) => String(a.name).localeCompare(b.name, 'bn'));
  data.purchases.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  prevAll5();
};
const prevProd5 = renderProducts;
renderProducts = function () {
  prevProd5();
  document.querySelectorAll('#page-products tbody tr').forEach((tr, i) => {
    const b = document.createElement('button');
    b.className = 'btn primary'; b.textContent = '+ স্টক';
    b.onclick = () => { purchaseForm(); $('#purchase-product').value = data.products[i].id; $('#purchase-product').dispatchEvent(new Event('change')); };
    tr.cells[tr.cells.length - 2].prepend(b, ' ');
  });
};
const prevDash5 = renderDashboard;
renderDashboard = function () {
  prevDash5();
  const low = data.products.filter(p => p.stock <= p.min_stock);
  if (low.length) $('#page-dashboard .grid-2').insertAdjacentHTML('afterend', `<div class="panel" style="margin-bottom:14px"><h3>⚠️ কম স্টক (${low.length}টি)</h3><div class="chips">${low.map(p => `<button class="btn ghost" data-low="${p.id}">${esc(p.name)} (${p.stock}) + স্টক</button>`).join('')}</div></div>`);
  document.querySelectorAll('[data-low]').forEach(b => b.onclick = () => { purchaseForm(); $('#purchase-product').value = b.dataset.low; $('#purchase-product').dispatchEvent(new Event('change')); });
};
const prevJobs5 = renderJobs;
renderJobs = function () {
  prevJobs5();
  const sorted = [...data.jobs].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  document.querySelectorAll('#page-jobs tbody tr').forEach((tr, i) => {
    const j = sorted[i];
    if (j?.status !== 'পেন্ডিং') return;
    const b = document.createElement('button');
    b.className = 'btn ghost'; b.textContent = 'রেডি';
    b.onclick = async () => { try { await saveRow('jobs', { ...j, status: 'রেডি' }); renderAll(); } catch (e) { toast(e.message); } };
    tr.cells[7].prepend(b, ' ');
  });
};
function editCustomer(c) {
  modal('কাস্টমার সম্পাদনা', `<form id="entity-form"><div class="field"><label>নাম *</label><input name="name" required value="${esc(c.name)}"></div><div class="field"><label>মোবাইল</label><input name="phone" value="${esc(c.phone || '')}"></div><div class="field"><label>ঠিকানা</label><input name="address" value="${esc(c.address || '')}"></div><button class="btn primary full">সেভ করুন</button></form>`);
  $('#entity-form').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await saveRow('customers', { ...c, ...f }); closeModal(); renderAll(); toast('কাস্টমারের তথ্য সেভ হয়েছে।'); } catch (err) { toast(err.message); }
  };
}
const prevCust5 = renderCustomers;
renderCustomers = function () {
  prevCust5();
  document.querySelectorAll('#page-customers tbody tr').forEach((tr, i) => {
    const b = document.createElement('button');
    b.className = 'btn ghost'; b.textContent = '✏️'; b.title = 'সম্পাদনা';
    b.onclick = () => editCustomer(data.customers[i]);
    tr.cells[4].append(' ', b);
  });
};

// ===== শুভেচ্ছা বার্তা =====
const GREET_NAME = 'হুমায়ুন ভাই'; // এখানে নাম বদলানো যাবে
const GREETINGS = {
  'সকাল': ['শুভ সকাল', '☀️', 'নতুন দিনের শুভেচ্ছা। আজকের ব্যবসা সফল ও বরকতময় হোক।'],
  'দুপুর': ['শুভ দুপুর', '🌤️', 'ব্যস্ততার মাঝেও একটু বিশ্রাম আর খাবার ভুলবেন না।'],
  'বিকাল': ['শুভ বিকাল', '🌇', 'দিনের বাকি সময়টাতেও বিক্রি ভালো হোক, শুভকামনা রইল।'],
  'সন্ধ্যা': ['শুভ সন্ধ্যা', '🌆', 'দিনভরের পরিশ্রমের জন্য ধন্যবাদ। আজকের হিসাবটা একবার মিলিয়ে নিন।'],
  'রাত': ['শুভ রাত্রি', '🌙', 'আজকের কাজ শেষে একটু বিশ্রাম নিন, কাল আবার নতুন দিন।']
};
document.head.insertAdjacentHTML('beforeend', '<style>#greet{position:fixed;top:78px;right:14px;z-index:60;max-width:290px;background:#fff;border:1px solid #e3e8f2;border-left:4px solid #d4af37;border-radius:14px;padding:12px 34px 12px 14px;box-shadow:0 10px 30px #0b153325;font-size:13px;line-height:1.5;animation:gin .4s}#greet b{display:block;font-size:15px;color:#101c35}#greet button{position:absolute;top:6px;right:8px;border:0;background:none;font-size:15px;cursor:pointer;color:#667}@keyframes gin{from{opacity:0;transform:translateY(-10px)}}@media(max-width:760px){#greet{top:64px;right:8px;max-width:calc(100vw - 16px)}}</style>');
function greetSlot(h) { return h >= 5 && h < 12 ? 'সকাল' : h >= 12 && h < 16 ? 'দুপুর' : h >= 16 && h < 18 ? 'বিকাল' : h >= 18 && h < 20 ? 'সন্ধ্যা' : 'রাত'; }
function greet() {
  if ($('#app').classList.contains('hidden') || $('#greet')) return;
  const now = new Date(), slot = greetSlot(now.getHours()), key = now.toLocaleDateString('en-CA') + '|' + slot;
  let seen = null;
  try { seen = localStorage.getItem('hs_greet'); localStorage.setItem('hs_greet', key); } catch (e) {}
  if (seen === key) return;
  const [title, icon, text] = GREETINGS[slot];
  document.body.insertAdjacentHTML('beforeend', `<div id="greet" role="status"><b>${title}, ${esc(GREET_NAME)}! ${icon}</b>${text}<button type="button" aria-label="বন্ধ করুন">✕</button></div>`);
  const close = () => $('#greet')?.remove();
  $('#greet button').onclick = close;
  setTimeout(close, 7000);
}
const prevAllG = renderAll;
renderAll = function () { prevAllG(); greet(); };

// ===== বাংলায় ত্রুটির কারণ =====
function friendly(m) {
  const t = String(m);
  if (/products_org_sku_unique|duplicate key/i.test(t)) return 'এই পণ্য কোড (SKU) আগে অন্য পণ্যে ব্যবহার হয়েছে। অন্য কোড দিন, অথবা কোডের ঘরটি ফাঁকা রাখুন।';
  if (/row-level security|permission denied/i.test(t)) return 'এই কাজের অনুমতি আপনার নেই (শুধু মালিক বা ম্যানেজার করতে পারেন)।';
  if (/failed to fetch|networkerror|load failed/i.test(t)) return 'ইন্টারনেট সংযোগ নেই বা দুর্বল। সংযোগ দেখে আবার চেষ্টা করুন।';
  if (/supplier_payments|day_closings|schema cache|does not exist/i.test(t)) return 'ডেটাবেসে নতুন টেবিল নেই। Supabase-এ 04_supplier_cash.sql চালান।';
  if (/jwt|not authenticated/i.test(t)) return 'লগইনের সময় শেষ হয়েছে। পেজ রিফ্রেশ করে আবার লগইন করুন।';
  return t;
}
const baseToast = toast;
toast = function (m, ...a) { return baseToast(friendly(m), ...a); };
// ===== আরও মসৃণ ও স্মার্ট =====
document.head.insertAdjacentHTML('beforeend', '<style>.panel{min-width:0}.chart{gap:6px}.bar-col{min-width:0}.bar-val{font-size:9px;white-space:nowrap}.cat-hide{display:none!important}.chipbar{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.chipbar button{border:1px solid #d0d5dd;background:#fff;border-radius:999px;padding:6px 12px;cursor:pointer;font-size:12px}.chipbar button.on{background:#101c35;color:#fff;border-color:#101c35}</style>');
let catFilter = '', lowOnly = false, debtOnly = false;
function chipRow(items, current, onPick) {
  const bar = document.createElement('div');
  bar.className = 'chipbar';
  items.forEach(([key, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.className = key === current ? 'on' : '';
    b.onclick = () => onPick(key);
    bar.append(b);
  });
  return bar;
}
function manageCategories() {
  const counts = {};
  data.products.forEach(p => { const c = p.category || ''; counts[c] = (counts[c] || 0) + 1; });
  const cats = Object.keys(counts).sort((a, b) => a.localeCompare(b, 'bn'));
  modal('ক্যাটাগরি পরিচালনা', `<p class="muted small">নাম বদলালে ওই ক্যাটাগরির সব পণ্য নতুন নামে যাবে। দুটি ক্যাটাগরিকে একই নাম দিলে মিলে এক হয়ে যাবে।</p><form id="entity-form">${cats.map((c, i) => `<div class="field"><label>${esc(c || 'ক্যাটাগরি ছাড়া')} — ${counts[c]}টি পণ্য</label><input name="c${i}" value="${esc(c)}" placeholder="ক্যাটাগরির নাম"></div>`).join('')}<button class="btn primary full">সেভ করুন</button></form>`);
  $('#entity-form').onsubmit = async e => {
    e.preventDefault();
    const map = {}; cats.forEach((c, i) => map[c] = e.target.elements['c' + i].value.trim());
    const changed = data.products.filter(p => (map[p.category || ''] ?? p.category) !== (p.category || '')).map(p => ({ ...p, category: map[p.category || ''] }));
    if (!changed.length) return closeModal();
    try {
      if (mode === 'cloud') {
        const { error } = await db.from('products').upsert(changed.map(p => ({ ...p, org_id: orgId })));
        if (error) throw error;
        await loadCloud();
      } else {
        changed.forEach(n => { const i = data.products.findIndex(p => p.id === n.id); data.products[i] = n; });
        persist();
      }
      closeModal(); renderAll(); toast(`${changed.length}টি পণ্যের ক্যাটাগরি হালনাগাদ হয়েছে।`);
    } catch (err) { toast(err.message); }
  };
}
const prevProd6 = renderProducts;
renderProducts = function () {
  prevProd6();
  const cats = [...new Set(data.products.map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'bn'));
  const card = $('#page-products .table-card');
  if (!card) return;
  const apply = () => document.querySelectorAll('#page-products tbody tr').forEach((tr, i) => {
    const p = data.products[i];
    tr.classList.toggle('cat-hide', !p || (catFilter && p.category !== catFilter) || (lowOnly && !(p.stock <= p.min_stock)));
  });
  const bar = chipRow([['', 'সব'], ...cats.map(c => [c, c]), ['__low', '⚠️ কম স্টক']], lowOnly ? '__low' : catFilter, k => { lowOnly = k === '__low'; catFilter = lowOnly ? '' : k; renderProducts(); });
  const manage = document.createElement('button');
  manage.type = 'button'; manage.textContent = '⚙️ ক্যাটাগরি পরিচালনা'; manage.onclick = manageCategories;
  bar.append(manage);
  card.before(bar); apply();
  $('#product-filter').addEventListener('input', e => {
    const q = norm(e.target.value.trim());
    document.querySelectorAll('#page-products tbody tr').forEach(tr => { tr.style.display = norm(tr.textContent).includes(q) ? '' : 'none'; });
  });
};
const prevCust6 = renderCustomers;
renderCustomers = function () {
  prevCust6();
  const card = $('#page-customers .table-card');
  if (!card) return;
  const box = document.createElement('div');
  box.className = 'toolbar';
  box.innerHTML = '<input class="search" id="cust-filter" placeholder="নাম বা মোবাইল দিয়ে খুঁজুন…"><button type="button" class="btn ghost" id="cust-debt">শুধু বাকি আছে</button>';
  card.before(box);
  const apply = () => {
    const q = norm($('#cust-filter').value.trim());
    document.querySelectorAll('#page-customers tbody tr').forEach((tr, i) => {
      const c = data.customers[i];
      tr.style.display = c && norm(c.name + ' ' + (c.phone || '')).includes(q) && (!debtOnly || c.due > 0) ? '' : 'none';
    });
    $('#cust-debt').classList.toggle('primary', debtOnly);
  };
  $('#cust-filter').oninput = apply;
  $('#cust-debt').onclick = () => { debtOnly = !debtOnly; apply(); };
  apply();
};
const prevPos6 = renderPos;
renderPos = function () {
  prevPos6();
  const s = $('#pos-search');
  if (s && innerWidth > 760 && !document.querySelector('.modal-backdrop')) s.focus();
  s?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); document.querySelector('#page-pos [data-action="cart-add"]:not([disabled])')?.click(); }
  });
};
// ===== ডিসকাউন্ট =====
let discVal = 0, discType = 'tk';
function subTotalRaw() { return Math.round(cart.reduce((s, x) => s + Number(x.qty) * Number(x.price), 0) * 100) / 100; }
function discountAmt(sub) {
  const v = Math.max(0, Number(discVal) || 0), d = discType === 'pct' ? sub * Math.min(v, 100) / 100 : v;
  return Math.round(Math.min(d, Math.max(0, sub)) * 100) / 100;
}
function cartTotalAmount() {
  const sub = subTotalRaw();
  return cart.some(x => x.id === 'svc:discount') ? sub : Math.round((sub - discountAmt(sub)) * 100) / 100;
}
const prevPos7 = renderPos;
renderPos = function () {
  prevPos7();
  if (!cart.length) { discVal = 0; discType = 'tk'; }
  const grid = $('#pos-paid')?.closest('.field')?.parentElement;
  if (!grid) return;
  grid.insertAdjacentHTML('beforebegin', `<div class="field"><label>ডিসকাউন্ট / ছাড়</label><div style="display:flex;gap:8px"><input id="pos-disc" type="number" min="0" step="0.01" placeholder="০" style="flex:1;min-width:0"><select id="pos-disc-type" style="width:96px;flex:none"><option value="tk">৳ টাকা</option><option value="pct">%</option></select></div><div class="panel-sub" id="pos-disc-note"></div></div>`);
  $('#pos-disc').value = discVal || ''; $('#pos-disc-type').value = discType;
  const refresh = () => {
    const sub = subTotalRaw(), d = discountAmt(sub), t = cartTotalAmount();
    $('#pos-disc-note').textContent = d > 0 ? `উপমোট ${money(sub)} − ছাড় ${money(d)}` : '';
    $('#cart-total').textContent = money(t);
    if (!paidTyped) $('#pos-paid').value = t;
    $('#cart-due-preview').textContent = `বাকি থাকবে: ${money(Math.max(0, t - Number($('#pos-paid').value || 0)))}`;
    $('#pos-given')?.dispatchEvent(new Event('input'));
  };
  $('#pos-disc').oninput = e => { discVal = e.target.value; refresh(); };
  $('#pos-disc-type').onchange = e => { discType = e.target.value; refresh(); };
  refresh();
};
const prevSale7 = completeSale;
completeSale = async function () {
  const d = discountAmt(subTotalRaw());
  if (cart.length && d > 0) cart.push({ id: 'svc:discount', name: 'ডিসকাউন্ট' + (discType === 'pct' ? ` (${bnQ(discVal)}%)` : ''), price: -d, buy_price: 0, qty: 1, service: true });
  try { await prevSale7(); }
  finally {
    const i = cart.findIndex(x => x.id === 'svc:discount');
    if (i >= 0) cart.splice(i, 1); else { discVal = 0; discType = 'tk'; }
  }
};
function memoView(s) {
  if (s._v) return s;
  const it = s.items || [], d = it.find(x => x.id === 'svc:discount');
  if (!d) return { ...s, _v: 1 };
  const items = it.filter(x => x !== d);
  return { ...s, items, _v: 1, _disc: Math.abs(d.price * d.qty), _sub: items.reduce((a, x) => a + x.qty * x.price, 0) };
}
// ===== সারাংশ প্রিন্ট (আজ বা যেকোনো সময়কাল) =====
function summaryData(from, to) {
  const inR = a => (a || []).filter(x => x.date >= from && x.date <= to);
  const sales = inR(data.sales), cols = inR(data.due_collections), inc = inR(data.incomes), exps = inR(data.expenses);
  const isDisc = i => i.id === 'svc:discount';
  const disc = sum(sales, s => sum((s.items || []).filter(isDisc), i => Math.abs(i.price * i.qty)));
  const methods = {}, add = (m, v) => { m = m || 'নগদ'; methods[m] = (methods[m] || 0) + Number(v || 0); };
  sales.forEach(s => add(s.payment_method, s.paid)); cols.forEach(c => add(c.method, c.amount));
  const items = {};
  sales.forEach(s => (s.items || []).filter(i => !isDisc(i)).forEach(i => { const k = i.name; items[k] = items[k] || { qty: 0, amt: 0 }; items[k].qty += i.qty; items[k].amt += i.qty * i.price; }));
  const cats = {}; exps.forEach(e => { const k = e.category || 'অন্যান্য'; cats[k] = (cats[k] || 0) + Number(e.amount); });
  const total = sum(sales, x => x.total), cost = sum(sales, x => x.cost), expT = sum(exps, x => x.amount), incT = sum(inc, x => x.amount), colT = sum(cols, x => x.amount), paid = sum(sales, x => x.paid);
  return { n: sales.length, total, disc, paid, newDue: sum(sales, x => x.due), colT, incT, expT, cats, methods, items,
    cashIn: paid + colT + incT, net: total - cost + incT - expT, due: sum(data.customers, c => c.due) };
}
function summaryHtml(from, to, size = 'a4') {
  const d = summaryData(from, to), th = size !== 'a4', fs = size === '58' ? 11 : size === '80' ? 12 : 14, st = data.settings || {};
  const row = (a, b, o = {}) => `<tr><td style="${o.b ? 'font-weight:700;' : ''}${o.c ? 'color:' + o.c + ';' : ''}">${a}</td><td style="text-align:right;${o.b ? 'font-weight:700;' : ''}${o.c ? 'color:' + o.c + ';' : ''}">${b}</td></tr>`;
  const sec = (t, rows) => `<div style="margin-top:${th ? 8 : 16}px;font-weight:700;${th ? 'border-top:1px dashed #000;padding-top:4px' : 'color:#101c35;border-bottom:2px solid #f2c14e;padding-bottom:3px'}">${t}</div><table>${rows}</table>`;
  const top = Object.entries(d.items).sort((a, b) => b[1].amt - a[1].amt).slice(0, 5).map(([n, v]) => row(`${esc(n)} × ${bnQ(v.qty)}`, money(v.amt))).join('');
  const range = from === to ? bnDate(from) : `${bnDate(from)} – ${bnDate(to)}`;
  return `<style>.mm table{min-width:0!important;width:100%;border-collapse:collapse}.mm td{font-size:inherit;color:inherit;background:none;border:0;padding:${th ? 2 : 4}px 0}</style><div class="mm" style="font-size:${fs}px;color:#101828;${th ? 'line-height:1.45' : ''}">
  <div style="text-align:center;${th ? '' : 'background:#101c35;color:#fff;padding:16px;border-radius:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact'}"><div style="font-size:${fs + 6}px;font-weight:800;${th ? '' : 'color:#f2c14e'}">${esc(st.shop_name || '')}</div><div>${th ? '' : 'দৈনিক '}হিসাবের সারাংশ</div><div style="font-weight:700">${range}</div></div>
  ${sec('বিক্রয়', row(`বিক্রয়ের সংখ্যা`, bnQ(d.n) + 'টি') + row('মোট বিক্রয়', money(d.total), { b: 1 }) + (d.disc ? row('এর মধ্যে ছাড় দেওয়া হয়েছে', money(d.disc)) : '') + row('নগদ/মাধ্যমে পরিশোধ', money(d.paid)) + row('নতুন বাকি', money(d.newDue), { c: d.newDue ? '#b42318' : '' }))}
  ${sec('আদায় ও আয়', row('বাকি আদায়', money(d.colT)) + row('সেবা ও অন্যান্য আয়', money(d.incT)) + row('মোট আদায় ও আয়', money(d.cashIn), { b: 1 }) + Object.entries(d.methods).filter(([, v]) => v).map(([m, v]) => row('• ' + esc(m), money(v))).join(''))}
  ${sec('খরচ', row('মোট খরচ', money(d.expT), { b: 1, c: '#b42318' }) + Object.entries(d.cats).map(([c, v]) => row('• ' + esc(c), money(v))).join(''))}
  ${sec('ফলাফল', row('আয় − খরচ (আদায় ভিত্তিক)', money(d.cashIn - d.expT), { b: 1 }) + row('আনুমানিক নিট লাভ', money(d.net), { b: 1, c: d.net < 0 ? '#b42318' : '#067647' }) + row('বর্তমান মোট বাকি (সব কাস্টমার)', money(d.due)))}
  ${top ? sec('সর্বাধিক বিক্রিত', top) : ''}
  <div style="margin-top:${th ? 8 : 18}px;text-align:center;color:#667085;font-size:${fs - 2}px">প্রিন্টের সময়: ${new Date().toLocaleString('bn-BD')}</div></div>`;
}
function showSummary(from, to) {
  const wrap = z => z === 'a4' ? '' : `width:${z === '80' ? 72 : 48}mm;margin:0 auto;`;
  modal('হিসাবের সারাংশ', `<div class="modal-grid"><div class="field"><label>থেকে</label><input type="date" id="sm-from" value="${from}"></div><div class="field"><label>পর্যন্ত</label><input type="date" id="sm-to" value="${to}"></div></div><div class="field"><label>কাগজের মাপ</label><select id="sm-size"><option value="a4">A4</option><option value="80">৮০ মিমি</option><option value="58">৫৮ মিমি</option></select></div><div id="sm-prev" style="max-height:50vh;overflow:auto;background:#fff;border-radius:12px;padding:10px"></div><div class="chips" style="margin-top:12px"><button class="btn primary" id="sm-print">🖨️ প্রিন্ট</button></div>`);
  $('#sm-size').value = localStorage.getItem('hs_size') || 'a4';
  const draw = () => { const f = $('#sm-from').value || from, t = $('#sm-to').value || to, z = $('#sm-size').value; $('#sm-prev').innerHTML = `<div style="${wrap(z)}">${summaryHtml(f, t < f ? f : t, z)}</div>`; };
  ['#sm-from', '#sm-to', '#sm-size'].forEach(q => $(q).onchange = draw); draw();
  $('#sm-print').onclick = () => { const f = $('#sm-from').value || from, t = $('#sm-to').value || to, z = $('#sm-size').value; printHtml(summaryHtml(f, t < f ? f : t, z), z); };
}
const prevDash8 = renderDashboard;
renderDashboard = function () {
  prevDash8();
  const b = document.createElement('button');
  b.className = 'btn ghost'; b.textContent = '🖨️ আজকের সারাংশ'; b.onclick = () => showSummary(today(), today());
  $('#page-dashboard .welcome')?.append(b);
};
const prevReports8 = renderReports;
renderReports = function () {
  prevReports8();
  const b = $('#r-print');
  if (b) { b.textContent = '🖨️ সারাংশ প্রিন্ট'; b.onclick = () => showSummary($('#r-from').value, $('#r-to').value); }
};
// ===== সরবরাহকারীর বাকি · হিসাব সম্পাদনা ও তারিখ ফিল্টার · দিনশেষ ক্যাশ মিলানো =====
const prevAll9 = renderAll;
renderAll = function () { ['supplier_payments', 'day_closings'].forEach(t => data[t] = data[t] || []); prevAll9(); };
const paidOf = p => p.paid == null ? Number(p.total) : Number(p.paid);
const r2 = n => Math.round(n * 100) / 100;
function supplierDues() {
  const m = {};
  (data.purchases || []).forEach(p => { const k = String(p.supplier || '').trim(); if (k) m[k] = (m[k] || 0) + Number(p.total) - paidOf(p); });
  (data.supplier_payments || []).forEach(x => { const k = String(x.supplier || '').trim(); m[k] = (m[k] || 0) - Number(x.amount); });
  return Object.entries(m).map(([name, due]) => ({ name, due: r2(due) })).filter(x => x.due > 0).sort((a, b) => b.due - a.due);
}
function paySupplier(name, due) {
  modal('সরবরাহকারীকে টাকা দিলাম', `<form id="entity-form"><p><b>${esc(name)}</b> — বর্তমান বাকি ${money(due)}</p><div class="field"><label>কত টাকা দিলেন (৳) *</label><input name="amount" type="number" min=".01" max="${due}" step=".01" value="${due}" required></div><div class="modal-grid"><div class="field"><label>তারিখ</label><input name="date" type="date" value="${today()}"></div><div class="field"><label>মাধ্যম</label><select name="method"><option>নগদ</option><option>bKash</option><option>Nagad</option><option>ব্যাংক</option></select></div></div><button class="btn primary full">সেভ করুন</button></form>`);
  $('#entity-form').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), amount = r2(+f.amount);
    if (!(amount > 0) || amount > due + 0.001) return toast('টাকা ০-এর বেশি এবং বাকির বেশি হবে না।');
    try { await saveRow('supplier_payments', { id: id(), date: f.date || today(), supplier: name, amount, method: f.method }); closeModal(); renderAll(); toast('সরবরাহকারীর পরিশোধ সেভ হয়েছে।'); } catch (err) { toast(err.message); }
  };
}
const prevPur9 = renderPurchases;
renderPurchases = function () {
  prevPur9();
  const list = [...(data.purchases || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const th = document.querySelector('#page-purchases thead tr'); if (th) th.insertAdjacentHTML('beforeend', '<th>বাকি</th>');
  document.querySelectorAll('#page-purchases tbody tr').forEach((tr, i) => { const d = r2(Number(list[i].total) - paidOf(list[i])); tr.insertAdjacentHTML('beforeend', `<td style="${d > 0 ? 'color:#b42318;font-weight:700' : ''}">${d > 0 ? money(d) : '—'}</td>`); });
  const dues = supplierDues(), pays = [...(data.supplier_payments || [])].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
  $('#page-purchases .table-card').insertAdjacentHTML('beforebegin', `<div class="panel" style="margin-bottom:14px"><h3>সরবরাহকারীর বাকি — মোট ${money(sum(dues, x => x.due))}</h3>${dues.length ? dues.map((x, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f0f2f6"><span>${esc(x.name)}</span><span><b style="color:#b42318">${money(x.due)}</b> <button class="btn primary" data-sup="${i}">টাকা দিলাম</button></span></div>`).join('') : '<div class="muted small">কোনো সরবরাহকারীর বাকি নেই।</div>'}${pays.length ? `<div class="muted small" style="margin-top:10px">সাম্প্রতিক পরিশোধ:</div>${pays.map((p, i) => `<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0"><span>${bnDate(p.date)} • ${esc(p.supplier)} • ${esc(p.method || 'নগদ')}</span><span>${money(p.amount)} <button class="btn ghost" data-spdel="${p.id}" title="মুছুন">🗑️</button></span></div>`).join('')}` : ''}</div>`);
  document.querySelectorAll('[data-sup]').forEach(b => b.onclick = () => paySupplier(dues[b.dataset.sup].name, dues[b.dataset.sup].due));
  document.querySelectorAll('[data-spdel]').forEach(b => b.onclick = () => erase('supplier_payments', data.supplier_payments.find(x => x.id === b.dataset.spdel)));
};

let accFrom = '', accTo = '';
function editEntry(table, row) {
  const cats = [...new Set([...(data[table] || []).map(x => x.category).filter(Boolean), 'অন্যান্য'])];
  modal(table === 'expenses' ? 'খরচ সম্পাদনা' : 'আয় সম্পাদনা', `<form id="entity-form"><div class="field"><label>বিবরণ *</label><input name="note" required value="${esc(row.note || '')}"></div><div class="modal-grid"><div class="field"><label>ক্যাটাগরি</label><input name="category" list="ee-cats" value="${esc(row.category || '')}"><datalist id="ee-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div><div class="field"><label>তারিখ</label><input name="date" type="date" value="${esc(row.date || today())}"></div></div><div class="field"><label>পরিমাণ (৳) *</label><input name="amount" type="number" min=".01" step=".01" required value="${row.amount}"></div><button class="btn primary full">সেভ করুন</button></form>`);
  $('#entity-form').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await saveRow(table, { ...row, ...f, amount: +f.amount }); closeModal(); renderAll(); toast('সংশোধন সেভ হয়েছে।'); } catch (err) { toast(err.message); }
  };
}
const prevAcc9 = renderAccounts;
renderAccounts = function () {
  prevAcc9();
  [['#exp-rows tr', 'expenses'], ['#inc-rows tr', 'incomes']].forEach(([sel, t]) => document.querySelectorAll(sel).forEach((tr, i) => {
    const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = '✏️'; b.title = 'সম্পাদনা';
    b.onclick = () => editEntry(t, data[t][i]); tr.lastElementChild.prepend(b, ' ');
  }));
  $('#page-accounts').insertAdjacentHTML('afterbegin', `<div class="panel" style="margin-bottom:14px"><div class="chips"><input type="date" id="af-from" value="${accFrom}"><input type="date" id="af-to" value="${accTo}"><button class="btn ghost" data-q="today">আজ</button><button class="btn ghost" data-q="month">এই মাস</button><button class="btn ghost" data-q="all">সব</button></div><div id="af-note" class="muted small"></div></div>`);
  const apply = () => {
    accFrom = $('#af-from').value; accTo = $('#af-to').value;
    const inR = x => (!accFrom || x.date >= accFrom) && (!accTo || x.date <= accTo), bodies = document.querySelectorAll('#page-accounts tbody');
    [[bodies[0], data.expenses], [bodies[1], data.incomes], [bodies[2], data.due_collections]].forEach(([tb, list]) => tb && [...tb.rows].forEach((tr, i) => tr.classList.toggle('cat-hide', !(list[i] && inR(list[i])))));
    $('#af-note').textContent = accFrom || accTo ? `এই সময়ে: খরচ ${money(sum(data.expenses.filter(inR), x => x.amount))} • অন্যান্য আয় ${money(sum(data.incomes.filter(inR), x => x.amount))} • বাকি আদায় ${money(sum(data.due_collections.filter(inR), x => x.amount))}` : '';
  };
  $('#af-from').onchange = $('#af-to').onchange = apply;
  document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const t = today(), q = b.dataset.q;
    $('#af-from').value = q === 'today' ? t : q === 'month' ? t.slice(0, 8) + '01' : ''; $('#af-to').value = q === 'all' ? '' : t; apply();
  });
  apply();
};

function closingCalc(date, opening) {
  const on = a => (a || []).filter(x => x.date === date), cash = m => !m || m === 'নগদ';
  const v = { opening, cashSales: sum(on(data.sales).filter(s => cash(s.payment_method)), s => s.paid), cashCols: sum(on(data.due_collections).filter(c => cash(c.method)), c => c.amount),
    inc: sum(on(data.incomes), x => x.amount), exp: sum(on(data.expenses), x => x.amount), buy: sum(on(data.purchases), p => paidOf(p)), sup: sum(on(data.supplier_payments).filter(x => cash(x.method)), x => x.amount) };
  v.expected = r2(v.opening + v.cashSales + v.cashCols + v.inc - v.exp - v.buy - v.sup); return v;
}
function showClosing(date = today()) {
  const prev = [...data.day_closings].filter(c => c.date < date).sort((a, b) => b.date.localeCompare(a.date))[0], saved = data.day_closings.find(c => c.date === date);
  const open0 = saved ? saved.opening : (prev ? prev.counted : 0), hist = [...data.day_closings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  modal('দিনশেষ ক্যাশ মিলান', `<form id="entity-form"><div class="field"><label>তারিখ</label><input type="date" name="date" value="${date}"></div><div class="field"><label>দিনের শুরুতে ক্যাশ বাক্সে ছিল (৳)</label><input name="opening" type="number" step=".01" value="${open0}"></div><div id="cl-lines" style="margin:8px 0"></div><div class="field"><label>এখন বাক্সে আসলে কত টাকা আছে (গুনে লিখুন) *</label><input name="counted" type="number" step=".01" required value="${saved ? saved.counted : ''}"></div><div id="cl-diff" style="font-weight:700;margin-bottom:8px"></div><div class="field"><label>নোট</label><input name="note" value="${esc(saved?.note || '')}"></div><div class="chips"><button class="btn primary">সেভ করুন</button><button type="button" class="btn ghost" id="cl-print">🖨️ প্রিন্ট</button></div></form>${hist.length ? `<div class="muted small">আগের মিলান:</div>${hist.map(c => `<div style="font-size:12px;display:flex;justify-content:space-between"><span>${bnDate(c.date)}</span><span>গোনা ${money(c.counted)} • ${c.diff === 0 ? 'মিলেছে' : (c.diff > 0 ? 'বেশি ' : 'কম ') + money(Math.abs(c.diff))}</span></div>`).join('')}` : ''}`);
  const f = $('#entity-form'), calc = () => closingCalc(f.elements.date.value || date, +f.elements.opening.value || 0);
  const draw = () => {
    const v = calc(), c = f.elements.counted.value === '' ? null : +f.elements.counted.value, ln = (a, b, o) => `<div style="display:flex;justify-content:space-between;${o || ''}"><span>${a}</span><span>${b}</span></div>`;
    $('#cl-lines').innerHTML = ln('শুরুর ক্যাশ', money(v.opening)) + ln('+ নগদ বিক্রয়ের আদায়', money(v.cashSales)) + ln('+ নগদ বাকি আদায়', money(v.cashCols)) + ln('+ অন্যান্য আয়', money(v.inc)) + ln('− খরচ', money(v.exp)) + ln('− পণ্য কেনায় দেওয়া', money(v.buy)) + ln('− সরবরাহকারীকে দেওয়া', money(v.sup)) + ln('বাক্সে থাকার কথা', money(v.expected), 'font-weight:700;border-top:1px solid #d0d5dd;margin-top:4px;padding-top:4px');
    $('#cl-diff').innerHTML = c == null ? '' : r2(c - v.expected) === 0 ? '<span style="color:#067647">✔ ক্যাশ মিলেছে</span>' : `<span style="color:#b42318">${c > v.expected ? 'বেশি আছে' : 'কম আছে'}: ${money(Math.abs(r2(c - v.expected)))}</span>`;
  };
  f.oninput = draw; draw();
  f.onsubmit = async e => {
    e.preventDefault();
    const v = calc(), d = f.elements.date.value || date, ex = data.day_closings.find(c => c.date === d), counted = +f.elements.counted.value;
    try { await saveRow('day_closings', { id: ex?.id || id(), date: d, opening: v.opening, expected: v.expected, counted, diff: r2(counted - v.expected), note: f.elements.note.value.trim() }); closeModal(); renderAll(); toast('দিনশেষ হিসাব সেভ হয়েছে।'); } catch (err) { toast(err.message); }
  };
  $('#cl-print').onclick = () => { const v = calc(), c = +f.elements.counted.value || 0, z = localStorage.getItem('hs_size') || 'a4', L = (a, b, s = '') => `<tr><td style="${s}">${a}</td><td style="text-align:right;${s}">${b}</td></tr>`;
    printHtml(`<style>.mm table{min-width:0!important;width:100%;border-collapse:collapse}.mm td{font-size:inherit;color:inherit;border:0;padding:3px 0}</style><div class="mm" style="font-size:${z === 'a4' ? 14 : 12}px"><div style="text-align:center"><b style="font-size:18px">${esc(data.settings.shop_name || '')}</b><br>দিনশেষ ক্যাশ মিলান — ${bnDate(f.elements.date.value || date)}</div><table style="margin-top:10px">${L('শুরুর ক্যাশ', money(v.opening))}${L('+ নগদ বিক্রয়ের আদায়', money(v.cashSales))}${L('+ নগদ বাকি আদায়', money(v.cashCols))}${L('+ অন্যান্য আয়', money(v.inc))}${L('− খরচ', money(v.exp))}${L('− পণ্য কেনায় দেওয়া', money(v.buy))}${L('− সরবরাহকারীকে দেওয়া', money(v.sup))}${L('বাক্সে থাকার কথা', money(v.expected), 'font-weight:700;border-top:1px solid #000')}${L('আসলে আছে (গোনা)', money(c), 'font-weight:700')}${L(r2(c - v.expected) === 0 ? '✔ মিলেছে' : c > v.expected ? 'বেশি' : 'কম', money(Math.abs(r2(c - v.expected))), 'font-weight:700')}</table></div>`, z); };
}
const prevDash9 = renderDashboard;
renderDashboard = function () {
  prevDash9();
  const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = '🧮 দিনশেষ ক্যাশ মিলান'; b.onclick = () => showClosing();
  $('#page-dashboard .welcome')?.append(b);
};
// ===== আপডেট ১০: আধুনিক আইকন, স্মার্ট সতর্কতা, দ্রুত খোঁজ =====
const ICONS = {
  dashboard: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', pos: 'M3 4h2l2 12h11l2-8H6M9 20h.01M17 20h.01',
  jobs: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5', products: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  customers: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 7M18 15c3 1 4 3 4 6',
  purchases: 'M12 3v12M7 10l5 5 5-5M4 21h16', accounts: 'M3 6h18v13H3zM3 10h18M16 15h2', reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'
};
const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
document.querySelectorAll('.nav-item').forEach(b => b.querySelector('span').outerHTML = icon(b.dataset.page));
document.querySelectorAll('#bnav button').forEach(b => b.innerHTML = icon(b.dataset.page) + b.textContent);
const baseNav = nav;
nav = function (p) {
  baseNav(p);
  document.querySelectorAll('#bnav button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  window.scrollTo(0, 0);
};
nav(page);

// গত ৩০ দিনের বিক্রির গতিতে কোন পণ্য ৭ দিনের মধ্যে ফুরাবে
function runningOut() {
  const d = new Date(); d.setDate(d.getDate() - 29);
  const from = d.toLocaleDateString('en-CA'), sold = {};
  data.sales.filter(s => s.date >= from).forEach(s => (s.items || []).forEach(i => sold[i.id] = (sold[i.id] || 0) + Number(i.qty)));
  return data.products.filter(p => sold[p.id] && p.stock / (sold[p.id] / 30) <= 7);
}
const prevDash10 = renderDashboard;
renderDashboard = function () {
  prevDash10();
  const soon = runningOut(), ready = data.jobs.filter(j => j.status === 'রেডি'), debt = data.customers.filter(c => c.due > 0);
  const items = [
    soon.length && ['products', `${bnQ(soon.length)}টি পণ্য ৭ দিনে ফুরাতে পারে: ${soon.slice(0, 3).map(p => esc(p.name)).join(', ')}`],
    ready.length && ['jobs', `${bnQ(ready.length)}টি কাজ ডেলিভারির জন্য রেডি`],
    debt.length && ['customers', `${bnQ(debt.length)} জনের কাছে বাকি ${money(sum(debt, c => c.due))}`]
  ].filter(Boolean);
  if (items.length) $('#page-dashboard .welcome').insertAdjacentHTML('afterend', `<div class="attention">${items.map(([p, t]) => `<button data-page="${p}">${t}</button>`).join('')}</div>`);
};

// রেডি কাজের কাস্টমারকে WhatsApp বার্তা
const prevJobs10 = renderJobs;
renderJobs = function () {
  prevJobs10();
  const sorted = [...data.jobs].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  document.querySelectorAll('#page-jobs tbody tr').forEach((tr, i) => {
    const j = sorted[i], link = j?.status === 'রেডি' && waLink(j.phone, `আসসালামু আলাইকুম ${j.customer_name}, আপনার কাজ "${j.title}" রেডি। ${data.settings.shop_name}`);
    if (link) tr.cells[7].insertAdjacentHTML('beforeend', ` <a class="btn ghost" target="_blank" rel="noopener" href="${esc(link)}">জানান</a>`);
  });
};

// পণ্যে কোড (SKU) ঘর
const prevForm10 = productForm;
productForm = function (p = {}) {
  prevForm10(p);
  $('#entity-form .modal-grid').insertAdjacentHTML('beforeend', `<div class="field"><label>পণ্য কোড / বারকোড</label><input name="sku" value="${esc(p.sku || '')}"></div>`);
};

// কার্টে যোগ করলে খোঁজার লেখা যেন মুছে না যায়
const prevPos10 = renderPos;
renderPos = function () {
  const q = $('#pos-search')?.value;
  prevPos10();
  if (q) { $('#pos-search').value = q; $('#pos-products').innerHTML = productTiles(q); }
};

function palette() {
  if (!user && mode === 'cloud') return;
  modal('দ্রুত খুঁজুন', '<input id="palette-q" style="width:100%" placeholder="পেজ, পণ্য বা কাস্টমারের নাম…"><div id="palette-list"></div>');
  const all = [
    ...Object.entries(titles).map(([p, t]) => [t, 'পেজ', () => nav(p)]),
    ...data.products.map(p => [p.name, `${money(p.sell_price)} · স্টক ${p.stock}`, () => productForm(p)]),
    ...data.customers.map(c => [c.name, 'বাকি ' + money(c.due), () => c.due > 0 ? collectDue(c.id) : editCustomer(c)])
  ];
  const draw = () => {
    const q = norm($('#palette-q').value), found = all.filter(x => norm(x[0]).includes(q)).slice(0, 12);
    $('#palette-list').innerHTML = found.map(x => `<button type="button" class="btn ghost"><span>${esc(x[0])}</span><small>${esc(x[1])}</small></button>`).join('') || 'কিছু পাওয়া যায়নি।';
    [...$('#palette-list').children].forEach((b, i) => b.onclick = () => { closeModal(); found[i][2](); });
  };
  $('#palette-q').oninput = draw;
  $('#palette-q').onkeydown = e => { if (e.key === 'Enter') $('#palette-list button')?.click(); };
  draw(); $('#palette-q').focus();
}
$('#backup-btn').insertAdjacentHTML('beforebegin', '<button class="btn ghost" id="find-btn" title="Ctrl+K">🔍 <span class="desktop-only">খুঁজুন</span></button>');
$('#find-btn').onclick = palette;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#app').classList.contains('hidden')) { e.preventDefault(); palette(); }
});

init();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    const swUrl = new URL('../sw.js', import.meta.url);
    const scope = new URL('../', import.meta.url).pathname;
    navigator.serviceWorker.register(swUrl, { scope }).catch(console.warn);
  });
}
