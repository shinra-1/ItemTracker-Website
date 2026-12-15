const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const PROD = process.env.NODE_ENV === 'production';
if (PROD && !process.env.SESSION_SECRET) { console.error('Set SESSION_SECRET before publishing (any long random text).'); process.exit(1); }
if (!process.env.SESSION_SECRET) console.warn('SESSION_SECRET not set: everyone is signed out whenever the server restarts.');

// XAMPP defaults: user "root", empty password. Change with DB_USER / DB_PASSWORD if yours differ.
// Either one DB_URL (e.g. Railway's MYSQL_PUBLIC_URL: mysql://USER:PASSWORD@HOST:PORT/DATABASE) or separate DB_* values.
// XAMPP defaults: user "root", empty password.
const U = process.env.DB_URL ? new URL(process.env.DB_URL) : null;
const pool = mysql.createPool({
  host: U ? U.hostname : (process.env.DB_HOST || 'localhost'),
  port: U ? Number(U.port) || 3306 : Number(process.env.DB_PORT) || 3306,
  user: U ? decodeURIComponent(U.username) : (process.env.DB_USER || 'root'),
  password: U ? decodeURIComponent(U.password) : (process.env.DB_PASSWORD || ''),
  database: U ? decodeURIComponent(U.pathname.slice(1)) : (process.env.DB_NAME || 'itemtrack'),
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  dateStrings: true, connectionLimit: 10, connectTimeout: 20000
});
pool.query('SELECT 1').catch((e) => {
  console.error('\nCannot connect to MySQL: ' + e.message);
  console.error('1) Start MySQL in the XAMPP Control Panel. 2) Run schema.sql once. 3) Check DB_USER / DB_PASSWORD.\n');
  process.exit(1);
});
const q = async (sql, args) => (await pool.execute(sql, args || []))[0];
const one = async (sql, args) => (await q(sql, args))[0];
async function tx(fn) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; }
  catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}

const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const app = express();
app.use(express.json({ limit: '3mb' }));
app.set('trust proxy', 1);                         // hosts put a proxy in front of Node
app.use(session({ secret: SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 1000 * 60 * 60 * 8 } }));
app.use('/uploads', express.static(uploadDir));
// The site files sit in this same folder. Only these three are public; server.js, schema.sql etc. stay private.
const SITE_FILES = ['log_phase.html', 'log_phase.css', 'app.js'];
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'log_phase.html')));
app.get('/:file', (req, res, next) =>
  SITE_FILES.includes(req.params.file) ? res.sendFile(path.join(__dirname, req.params.file)) : next());

// ---------- helpers ----------
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const publicUser = (u) => ({ id: u.id, idNumber: u.id_number, email: u.email, role: u.role,
  firstName: u.first_name, lastName: u.last_name, contactNo: u.contact_no });
const SEL = `SELECT i.*, CONCAT(u.first_name, ' ', u.last_name) AS reporter FROM items i JOIN users u ON u.id = i.reported_by`;
const itemOut = (i) => ({ id: i.id, code: i.code, type: i.type, category: i.category, name: i.name, color: i.color,
  location: i.location, date: String(i.incident_date).slice(0, 10), description: i.description,
  image: i.image_path ? '/uploads/' + i.image_path : '', status: i.status, by: i.reported_by, reporterName: i.reporter,
  returnedAt: i.returned_at ? String(i.returned_at).slice(0, 16) : '' });
const claimOut = (c) => ({ id: c.id, itemId: c.item_id, by: c.claimant_id, name: c.claimant_name,
  sid: c.student_id, proof: c.proof, status: c.status, date: String(c.created_at).slice(0, 10) });
const logAct = (conn, u, msg) => conn.execute('INSERT INTO activity_log (actor_id, actor_name, message) VALUES (?,?,?)',
  [u ? u.id : null, u ? u.first_name + ' ' + u.last_name : 'System', msg]);

const requireLogin = h(async (req, res, next) => {
  const u = req.session.userId && await one('SELECT * FROM users WHERE id = ?', [req.session.userId]);
  if (!u) return bad(res, 'Please sign in.', 401);
  req.user = u; next();
});
const requireAdmin = (req, res, next) => requireLogin(req, res, () =>
  req.user.role === 'Admin' ? next() : bad(res, 'Administrators only.', 403));

// ---------- Admin portal: served ONLY to a signed-in Admin; everyone else is sent back to the normal site ----------
const adminPage = h(async (req, res, next) => {
  const u = req.session.userId && await one('SELECT role FROM users WHERE id = ?', [req.session.userId]);
  return u && u.role === 'Admin' ? next() : res.redirect('/');
});
app.get('/admin', adminPage, (_req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/admin-assets/:file', adminPage, (req, res, next) =>
  ['admin.js', 'admin.css'].includes(req.params.file) ? res.sendFile(path.join(__dirname, req.params.file)) : next());

function saveImage(dataUrl) {            // browser sends a small JPEG as a data URL
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return '';
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 1.5 * 1024 * 1024) return '';
  const name = crypto.randomBytes(12).toString('hex') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(uploadDir, name), buf);
  return name;
}

// ---------- auth ----------
app.post('/api/auth/signup', h(async (req, res) => {
  const b = req.body || {};
  const f = { id: str(b.idNumber, 40), email: str(b.email, 120).toLowerCase(), fn: str(b.firstName, 60),
    ln: str(b.lastName, 60), tel: str(b.contactNo, 30) };
  const role = b.role === 'Teacher' ? 'Teacher' : 'Student';          // Admin can never be self-assigned
  if (!f.id || !f.email || !f.fn || !f.ln || !f.tel) return bad(res, 'Please fill in all required fields.');
  if (!/^\S+@\S+\.\S+$/.test(f.email)) return bad(res, 'Enter a valid email.');
  if (typeof b.password !== 'string' || b.password.length < 6) return bad(res, 'Password must be at least 6 characters.');
  try {
    await q('INSERT INTO users (id_number,email,password_hash,role,first_name,last_name,contact_no) VALUES (?,?,?,?,?,?,?)',
      [f.id, f.email, bcrypt.hashSync(b.password, 10), role, f.fn, f.ln, f.tel]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return bad(res, 'An account with this ID number or email already exists.', 409);
    throw e;
  }
  await logAct(pool, null, `New ${role} account: ${f.fn} ${f.ln}`);
  res.status(201).json({ ok: true });
}));

const attempts = new Map();
const recent = (ip) => (attempts.get(ip) || []).filter((t) => Date.now() - t < 15 * 60 * 1000);
app.post('/api/auth/login', h(async (req, res) => {
  if (recent(req.ip).length >= 10) return bad(res, 'Too many failed attempts. Try again in 15 minutes.', 429);
  const u = await one('SELECT * FROM users WHERE id_number = ?', [str(req.body && req.body.idNumber, 40)]);
  const hash = u ? u.password_hash : '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid.';
  const ok = bcrypt.compareSync(String((req.body && req.body.password) || ''), hash);   // same timing if no user
  if (!u || !ok) { attempts.set(req.ip, [...recent(req.ip), Date.now()]); return bad(res, 'Invalid ID number or password.', 401); }
  attempts.delete(req.ip);
  req.session.regenerate((err) => {
    if (err) return bad(res, 'Login failed.', 500);
    req.session.userId = u.id;
    res.json({ user: publicUser(u) });
  });
}));
app.post('/api/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/auth/me', requireLogin, (req, res) => res.json({ user: publicUser(req.user) }));

// ---------- items ----------
app.get('/api/items', requireLogin, h(async (_req, res) =>
  res.json({ items: (await q(`${SEL} ORDER BY i.id DESC`)).map(itemOut) })));

app.post('/api/items', requireLogin, h(async (req, res) => {
  const b = req.body || {};
  const type = b.type === 'Found' ? 'Found' : 'Lost';
  const f = { category: str(b.category, 60), name: str(b.name, 100), color: str(b.color, 40), location: str(b.location, 120),
    date: str(b.date, 10), description: str(b.description, 800) };
  if (!f.category || !f.name || !f.color || !f.location || !f.description) return bad(res, 'Please fill in all required fields.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return bad(res, 'Enter a valid date.');
  const image = saveImage(b.image);
  const id = await tx(async (c) => {
    const [r] = await c.execute(`INSERT INTO items (type,category,name,color,location,incident_date,description,image_path,reported_by)
                                 VALUES (?,?,?,?,?,?,?,?,?)`,
      [type, f.category, f.name, f.color, f.location, f.date, f.description, image, req.user.id]);
    await c.execute('UPDATE items SET code = ? WHERE id = ?',
      [`ITM-${new Date().getFullYear()}-${String(r.insertId).padStart(3, '0')}`, r.insertId]);
    await logAct(c, req.user, `New ${type} report: ${f.name}`);
    return r.insertId;
  });
  res.status(201).json({ item: itemOut(await one(`${SEL} WHERE i.id = ?`, [id])) });
}));

app.delete('/api/items/:id', requireLogin, h(async (req, res) => {
  const it = await one('SELECT * FROM items WHERE id = ?', [req.params.id]);
  if (!it) return bad(res, 'Item not found.', 404);
  const mine = it.reported_by === req.user.id && it.status === 'Pending';   // owners: only while still Pending
  if (req.user.role !== 'Admin' && !mine) return bad(res, 'Only an administrator can delete this report.', 403);
  await tx(async (c) => {
    await c.execute('DELETE FROM items WHERE id = ?', [it.id]);            // claims and matches cascade
    await logAct(c, req.user, `Deleted report: ${it.name}`);
  });
  if (it.image_path) fs.unlink(path.join(uploadDir, it.image_path), () => {});
  res.json({ ok: true });
}));

app.patch('/api/items/:id/return', requireAdmin, h(async (req, res) => {
  const it = await one('SELECT * FROM items WHERE id = ?', [req.params.id]);
  if (!it) return bad(res, 'Item not found.', 404);
  if (it.status !== 'Claimed') return bad(res, 'Only an approved (Claimed) item can be marked as returned.', 409);
  await q("UPDATE items SET status = 'Returned', returned_at = NOW() WHERE id = ?", [it.id]);
  await logAct(pool, req.user, `Item returned to owner: ${it.name}`);
  res.json({ ok: true });
}));

app.post('/api/matches/confirm', requireAdmin, h(async (req, res) => {
  const lostId = Number(req.body && req.body.lostId), foundId = Number(req.body && req.body.foundId);
  const l = await one("SELECT * FROM items WHERE id = ? AND type = 'Lost'", [lostId]);
  const f = await one("SELECT * FROM items WHERE id = ? AND type = 'Found'", [foundId]);
  if (!l || !f) return bad(res, 'Both reports must exist (one Lost, one Found).', 404);
  await tx(async (c) => {
    await c.execute("UPDATE items SET status = 'Matched' WHERE id IN (?, ?) AND status = 'Pending'", [l.id, f.id]);
    await c.execute('INSERT IGNORE INTO confirmed_matches (lost_item_id, found_item_id, confirmed_by) VALUES (?,?,?)', [l.id, f.id, req.user.id]);
    await logAct(c, req.user, `Confirmed a match: ${l.name} / ${f.name}`);
  });
  res.json({ ok: true });
}));

// ---------- claims ----------
app.post('/api/items/:id/claims', requireLogin, h(async (req, res) => {
  const it = await one('SELECT * FROM items WHERE id = ?', [req.params.id]);
  if (!it) return bad(res, 'Item not found.', 404);
  if (it.type !== 'Found') return bad(res, 'Only found items can be claimed.', 409);
  if (['Claimed', 'Returned'].includes(it.status)) return bad(res, 'This item was already claimed.', 409);
  if (it.reported_by === req.user.id) return bad(res, 'You cannot claim an item you reported.', 409);
  if (await one("SELECT 1 AS x FROM claims WHERE item_id = ? AND claimant_id = ? AND status = 'Pending'", [it.id, req.user.id]))
    return bad(res, 'You already have a pending claim for this item.', 409);
  const b = req.body || {};
  const f = { name: str(b.name, 120), sid: str(b.sid, 40), proof: str(b.proof, 800) };
  if (!f.name || !f.sid || !f.proof) return bad(res, 'Please fill in all fields.');
  const r = await q('INSERT INTO claims (item_id, claimant_id, claimant_name, student_id, proof) VALUES (?,?,?,?,?)',
    [it.id, req.user.id, f.name, f.sid, f.proof]);
  await logAct(pool, req.user, `Claim submitted for ${it.name}`);
  res.status(201).json({ id: r.insertId });
}));

app.get('/api/claims', requireLogin, h(async (req, res) => {   // admin sees all, everyone else only their own
  const rows = req.user.role === 'Admin'
    ? await q('SELECT * FROM claims ORDER BY id DESC')
    : await q('SELECT * FROM claims WHERE claimant_id = ? ORDER BY id DESC', [req.user.id]);
  res.json({ claims: rows.map(claimOut) });
}));

app.patch('/api/claims/:id', requireAdmin, h(async (req, res) => {
  const action = req.body && req.body.action;
  if (!['approve', 'reject'].includes(action)) return bad(res, 'Invalid action.');
  const c0 = await one('SELECT * FROM claims WHERE id = ?', [req.params.id]);
  if (!c0) return bad(res, 'Claim not found.', 404);
  if (c0.status !== 'Pending') return bad(res, 'This claim was already reviewed.', 409);
  const it = await one('SELECT * FROM items WHERE id = ?', [c0.item_id]);
  await tx(async (c) => {
    await c.execute('UPDATE claims SET status = ?, reviewed_by = ? WHERE id = ?',
      [action === 'approve' ? 'Approved' : 'Rejected', req.user.id, c0.id]);
    if (action === 'approve') await c.execute("UPDATE items SET status = 'Claimed' WHERE id = ?", [c0.item_id]);
    await logAct(c, req.user, `${action === 'approve' ? 'Approved' : 'Rejected'} a claim for ${it ? it.name : 'an item'}`);
  });
  res.json({ ok: true });
}));

// ---------- users (admin only; never includes password hashes) ----------
app.get('/api/admin/users', requireAdmin, h(async (_req, res) =>
  res.json({ users: (await q('SELECT id, id_number, email, role, first_name, last_name, contact_no, created_at FROM users ORDER BY id DESC'))
    .map((u) => ({ ...publicUser(u), createdAt: u.created_at })) })));

// ---------- activity log ----------
app.get('/api/log', requireAdmin, h(async (_req, res) =>
  res.json({ log: (await q('SELECT * FROM activity_log ORDER BY id DESC LIMIT 100'))
    .map((l) => ({ t: l.created_at, who: l.actor_name, text: l.message })) })));

app.use('/api', (_req, res) => bad(res, 'Not found.', 404));
app.use((err, _req, res, _next) => { console.error(err); bad(res, 'Server error.', 500); });
app.listen(PORT, () => console.log(`ItemTrack running at http://localhost:${PORT}`));