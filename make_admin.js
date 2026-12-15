// Usage: npm run make-admin -- 2026-0001
const mysql = require('mysql2/promise');
(async () => {
  const id = process.argv[2];
  if (!id) { console.log('Usage: npm run make-admin -- <ID number>'); process.exit(1); }
  const c = await mysql.createConnection({ host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'itemtrack' });
  const [r] = await c.execute("UPDATE users SET role = 'Admin' WHERE id_number = ?", [id]);
  console.log(r.affectedRows ? `${id} is now an Admin.` : 'No account with that ID number. Sign up first.');
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });