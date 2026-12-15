// Usage: npm run make-admin -- 2026-0001
const { Pool } = require('pg');
(async () => {
  const id = process.argv[2];
  if (!id) { console.log('Usage: npm run make-admin -- <ID number>'); process.exit(1); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const r = await pool.query("UPDATE users SET role = 'Admin' WHERE LOWER(id_number) = LOWER($1)", [id]);
    console.log(r.rowCount ? `${id} is now an Admin.` : 'No account with that ID number. Sign up first.');
  } finally {
    await pool.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });