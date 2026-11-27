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

if (!(await hasColumn('placed_on_site'))) {
  await conn.query(
    'ALTER TABLE qr_markers ADD COLUMN placed_on_site TINYINT(1) NOT NULL DEFAULT 0 AFTER rotation_angle',
  )
  console.log('OK: added placed_on_site')
}
if (!(await hasColumn('pier_id'))) {
  await conn.query(
    'ALTER TABLE qr_markers ADD COLUMN pier_id VARCHAR(100) DEFAULT NULL AFTER placed_on_site',
  )
  console.log('OK: added pier_id')
}
if (!(await hasIndex('idx_qr_markers_pier'))) {
  await conn.query(
    'ALTER TABLE qr_markers ADD INDEX idx_qr_markers_pier (project_id, pier_id)',
  )
  console.log('OK: added idx_qr_markers_pier')
}

await conn.end()
console.log('Migration 010 completed on', process.env.DB_NAME)
