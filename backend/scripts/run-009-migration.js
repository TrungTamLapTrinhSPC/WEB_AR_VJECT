import 'dotenv/config'
import fs from 'fs'
import mysql from 'mysql2/promise'

const ssl =
  process.env.DB_SSL === 'true' || process.env.DB_SSL === '1'
    ? { ca: fs.readFileSync(new URL('../certs/global-bundle.pem', import.meta.url)) }
    : undefined

const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USERNAME || process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl,
  connectTimeout: 60_000,
})

async function hasColumn(name) {
  const [rows] = await conn.query('SHOW COLUMNS FROM qr_markers LIKE ?', [name])
  return rows.length > 0
}

async function hasIndex(name) {
  const [rows] = await conn.query('SHOW INDEX FROM qr_markers WHERE Key_name = ?', [name])
  return rows.length > 0
}

if (!(await hasColumn('active_marker_code'))) {
  await conn.query(`ALTER TABLE qr_markers
    ADD COLUMN active_marker_code varchar(255)
      GENERATED ALWAYS AS (IF(deleted_at IS NULL, marker_code, NULL)) STORED`)
  console.log('OK: added active_marker_code')
}
if (!(await hasIndex('uq_qr_markers_active_code'))) {
  await conn.query('ALTER TABLE qr_markers ADD UNIQUE KEY uq_qr_markers_active_code (active_marker_code)')
  console.log('OK: added unique uq_qr_markers_active_code')
}
if (await hasIndex('marker_code')) {
  await conn.query('ALTER TABLE qr_markers DROP INDEX marker_code')
  console.log('OK: dropped unique marker_code')
}
if (!(await hasIndex('idx_qr_markers_marker_code'))) {
  await conn.query('ALTER TABLE qr_markers ADD KEY idx_qr_markers_marker_code (marker_code)')
  console.log('OK: added idx_qr_markers_marker_code')
}

await conn.end()
console.log('Migration 009 completed on', process.env.DB_NAME)
