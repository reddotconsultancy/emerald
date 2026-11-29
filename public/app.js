const $ = (s) => document.querySelector(s);
const api = async (url, opts) => {
  const r = await fetch(url, opts && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'error');
  return j;
};
const post = (url, data = {}) => api(url, data);
const rs = (n) => '₹' + n;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const LABEL = { billing: 'Waiting for bill', billed: 'Awaiting payment', paid: 'Paid', editing: 'Editing', printing: 'Printing', sent: 'Sent', done: 'Done' };

let picked = [];
let pkgs = [];
let pkg = null;
let view = 'select';
let gridKey = null;

// Nav
document.querySelectorAll('nav button').forEach((b) =>
  b.addEventListener('click', () => show(b.dataset.view))
);
function show(v) {
  view = v;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('main > section').forEach((s) => (s.hidden = s.id !== v));
  refresh();
}

// Select
async function loadPhotos() {
  const photos = await api('/api/photos');
  const names = new Set(photos.map((p) => p.name));
  picked = picked.filter((n) => names.has(n));
  const key = photos.map((p) => p.name).join('|');
  if (key === gridKey) return paint();
  gridKey = key;
  $('#grid').innerHTML = photos.length
    ? photos.map((p) => `<div class="ph" data-name="${esc(p.name)}"><img loading="lazy" src="/photos/${encodeURIComponent(p.name)}"><span class="n"></span><span class="zoom">view</span></div>`).join('')
    : '<p class="empty">No new photos yet.</p>';
  paint();
}

$('#grid').addEventListener('click', (e) => {
  const ph = e.target.closest('.ph');
  if (!ph) return;
  if (e.target.classList.contains('zoom')) {
    $('#viewer img').src = ph.querySelector('img').src;
    $('#viewer').hidden = false;
    return;
  }
  const n = ph.dataset.name;
  picked = picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n];
  paint();
});
$('#viewer').addEventListener('click', () => ($('#viewer').hidden = true));
$('#clear').addEventListener('click', () => { picked = []; paint(); });

function paint() {
  document.querySelectorAll('.ph').forEach((el) => {
    const i = picked.indexOf(el.dataset.name);
    el.classList.toggle('sel', i >= 0);
    el.querySelector('.n').textContent = i >= 0 ? i + 1 : '';
  });
  $('#count').textContent = pkg ? `${picked.length} of ${pkg.photos} selected` : `${picked.length} selected`;
  $('#packages').innerHTML = pkgs
    .map((p) => `<button class="pkg ${pkg && pkg.id === p.id ? 'on' : ''}" data-id="${p.id}"><span>${esc(p.name)}</span><span class="price">${rs(p.price)}</span></button>`)
    .join('');
  const over = pkg && picked.length > pkg.photos;
  $('#err').textContent = over ? `This package is for ${pkg.photos} photos.` : '';
  $('#send').disabled = !pkg || !picked.length || over;
}

$('#packages').addEventListener('click', (e) => {
  const b = e.target.closest('.pkg');
  if (!b) return;
  pkg = pkgs.find((p) => p.id === b.dataset.id);
  paint();
});

$('#send').addEventListener('click', async () => {
  try {
    await post('/api/orders', {
      photos: picked,
      packageId: pkg.id,
      customer: { name: $('#name').value.trim(), phone: $('#phone').value.trim(), email: $('#email').value.trim() },
    });
    picked = []; pkg = null;
    ['#name', '#phone', '#email'].forEach((s) => ($(s).value = ''));
    loadPhotos();
  } catch (e) {
    $('#err').textContent = e.message;
  }
});

// Lists
const thumbs = (o) => `<div class="thumbs">${o.photos.slice(0, 4).map((f) => `<img src="/photos/${encodeURIComponent(f)}">`).join('')}</div>`;
const who = (o) => `<div class="who"><b>${esc(o.customer.name)}</b><div class="meta">${esc(o.package.name)} · ${esc(o.customer.phone)}</div></div>`;

async function loadCashier() {
  const orders = await api('/api/orders?status=billing,billed');
  $('#queue').innerHTML = orders.length
    ? orders.map((o) => `
      <div class="row">
        <span class="bill">${o.billNo || '—'}</span>
        ${thumbs(o)}${who(o)}
        <span class="amt">${rs(o.package.price)}</span>
        ${o.status === 'billing'
          ? `<button class="primary" data-act="bill" data-id="${o.id}">Make bill</button>`
          : `<button class="primary" data-act="paid" data-id="${o.id}">Paid</button>`}
      </div>`).join('')
    : '<p class="empty">Nothing to bill.</p>';
}

$('#queue').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  b.disabled = true;
  await post(`/api/orders/${b.dataset.id}/${b.dataset.act}`);
  loadCashier();
});

async function loadOrders() {
  const orders = (await api('/api/orders')).reverse();
  $('#all').innerHTML = orders.length
    ? orders.map((o) => `
      <div class="row">
        <span class="bill">${o.billNo || '—'}</span>
        ${thumbs(o)}${who(o)}
        <span class="amt">${rs(o.package.price)}</span>
        <span class="tag ${o.status}">${LABEL[o.status]}</span>
      </div>`).join('')
    : '<p class="empty">No orders yet.</p>';
}

function refresh() {
  if (view === 'select') loadPhotos();
  if (view === 'cashier') loadCashier();
  if (view === 'orders') loadOrders();
}

(async () => {
  pkgs = await api('/api/packages');
  refresh();
  setInterval(() => { if (view !== 'select' || !document.activeElement.matches('input')) refresh(); }, 5000);
})();
