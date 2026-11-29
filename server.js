// Paramount — studio order flow. No dependencies: `node server.js`
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const PHOTOS = process.env.PHOTOS_DIR || path.join(ROOT, 'photos', 'incoming');
const OUTPUT = path.join(ROOT, 'output');
const DB = path.join(ROOT, 'data', 'orders.json');
const PACKAGES = path.join(ROOT, 'config', 'packages.json');
const IMG = /\.(jpe?g|png|webp|heic)$/i;

// Order status, in order. Staff/cashier set the first three; the agent sets the rest.
const STATUSES = ['billing', 'billed', 'paid', 'editing', 'printing', 'sent', 'done'];

for (const d of [PHOTOS, OUTPUT, path.dirname(DB)]) fs.mkdirSync(d, { recursive: true });

const load = () => (fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : { seq: 0, orders: [] });
const save = (db) => {
  fs.writeFileSync(DB + '.tmp', JSON.stringify(db, null, 2));
  fs.renameSync(DB + '.tmp', DB);
};
const packages = () => JSON.parse(fs.readFileSync(PACKAGES, 'utf8'));

function listPhotos() {
  const used = new Set(load().orders.flatMap((o) => o.photos));
  return fs
    .readdirSync(PHOTOS)
    .filter((f) => IMG.test(f) && !used.has(f))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(PHOTOS, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function body(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); }
    });
  });
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function file(res, p) {
  fs.readFile(p, (err, data) => {
    if (err) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

function update(id, fn) {
  const db = load();
  const o = db.orders.find((x) => x.id === id);
  if (!o) return null;
  fn(o, db);
  o.updatedAt = new Date().toISOString();
  save(db);
  return o;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (req.method === 'GET' && p === '/api/photos') return send(res, 200, listPhotos());
    if (req.method === 'GET' && p === '/api/packages') return send(res, 200, packages());

    if (req.method === 'GET' && p === '/api/orders') {
      const s = url.searchParams.get('status');
      const orders = load().orders.filter((o) => !s || s.split(',').includes(o.status));
      return send(res, 200, orders);
    }

    // Staff: customer picked photos + package → goes to cashier
    if (req.method === 'POST' && p === '/api/orders') {
      const b = await body(req);
      const pkg = packages().find((x) => x.id === b.packageId);
      if (!pkg) return send(res, 400, { error: 'pick a package' });
      if (!Array.isArray(b.photos) || !b.photos.length) return send(res, 400, { error: 'pick photos' });
      if (b.photos.length > pkg.photos) return send(res, 400, { error: `package allows ${pkg.photos} photos` });
      const c = b.customer || {};
      if (!c.name || !c.phone) return send(res, 400, { error: 'name and WhatsApp number needed' });
      const db = load();
      const now = new Date().toISOString();
      const order = {
        id: 'o' + Date.now().toString(36),
        status: 'billing',
        photos: b.photos.map((f) => path.basename(f)),
        package: pkg,
        customer: { name: c.name, phone: c.phone, email: c.email || '' },
        billNo: null,
        createdAt: now,
        updatedAt: now,
        log: [],
      };
      db.orders.push(order);
      save(db);
      return send(res, 201, order);
    }

    // Cashier: make bill (assigns bill number)
    let m = p.match(/^\/api\/orders\/([\w-]+)\/bill$/);
    if (req.method === 'POST' && m) {
      const o = update(m[1], (o, db) => {
        if (!o.billNo) o.billNo = 'P' + String(++db.seq).padStart(4, '0');
        o.status = 'billed';
      });
      return o ? send(res, 200, o) : send(res, 404, { error: 'no order' });
    }

    // Cashier: customer paid → agent can start
    m = p.match(/^\/api\/orders\/([\w-]+)\/paid$/);
    if (req.method === 'POST' && m) {
      const o = update(m[1], (o) => {
        o.status = 'paid';
        o.paidAt = new Date().toISOString();
      });
      return o ? send(res, 200, o) : send(res, 404, { error: 'no order' });
    }

    // Agent: move order along (editing → printing → sent → done)
    m = p.match(/^\/api\/orders\/([\w-]+)\/status$/);
    if (req.method === 'POST' && m) {
      const b = await body(req);
      if (!STATUSES.includes(b.status)) return send(res, 400, { error: 'bad status', allowed: STATUSES });
      const o = update(m[1], (o) => {
        o.status = b.status;
        o.log.push({ at: new Date().toISOString(), status: b.status, note: b.note || '' });
      });
      return o ? send(res, 200, o) : send(res, 404, { error: 'no order' });
    }

    if (req.method === 'GET' && p.startsWith('/photos/')) {
      return file(res, path.join(PHOTOS, path.basename(decodeURIComponent(p.slice(8)))));
    }

    if (req.method === 'GET') {
      const f = p === '/' ? 'index.html' : path.basename(p);
      return file(res, path.join(ROOT, 'public', f));
    }

    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`Paramount → http://localhost:${PORT}`));
