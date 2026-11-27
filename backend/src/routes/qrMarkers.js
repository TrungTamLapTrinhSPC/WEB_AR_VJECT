import { Router } from 'express'
import { v4 as uuidv4 } from 'uuid'
import { query, queryOne } from '../db/pool.js'
import { config } from '../config/index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { requireRole } from '../middleware/auth.js'
import {
  buildCursorClause, clampLimit, paginatedResponse, decodeCursor,
} from '../utils/cursor.js'
import { cacheGet, cacheSet, invalidateResource } from '../utils/cache.js'
import { generateQrPngBuffer, persistQrImage } from '../utils/qrImage.js'

const router = Router()

function numOr(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function bool01(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback
  if (value === true || value === 1 || value === '1' || value === 'true') return 1
  return 0
}

function pierIdOrNull(value) {
  if (value === undefined || value === null) return null
  const s = String(value).trim()
  if (!s) return null
  return s.slice(0, 100)
}

const PATCH_FIELDS = [
  'floor_level', 'physical_width_m', 'bim_pos_x', 'bim_pos_y', 'bim_pos_z', 'rotation_angle',
  'placed_on_site', 'pier_id', 'qr_image_url', 'expires_at',
]

const PATCH_NUMERIC = new Set([
  'physical_width_m', 'bim_pos_x', 'bim_pos_y', 'bim_pos_z', 'rotation_angle',
])

const PATCH_BOOL01 = new Set(['placed_on_site'])

function resolveQrExpiresAt(body) {
  if (body.expires_at) return body.expires_at
  const days = Number(body.valid_days ?? 30)
  const d = Number.isFinite(days) && days > 0 ? days : 30
  return new Date(Date.now() + d * 86400 * 1000)
}

router.get('/', asyncHandler(async (req, res) => {
  const limit = clampLimit(req.query.limit)
  const { project_id, floor_level, pier_id, placed_on_site, search } = req.query
  const cursor = req.query.cursor
  if (cursor && !decodeCursor(cursor)) throw new AppError('VALIDATION_ERROR', 'Invalid cursor')

  const params = []
  let where = 'WHERE q.deleted_at IS NULL'
  if (project_id) { where += ' AND q.project_id = ?'; params.push(project_id) }
  if (floor_level) { where += ' AND q.floor_level = ?'; params.push(floor_level) }
  if (pier_id) { where += ' AND q.pier_id = ?'; params.push(pier_id) }
  if (placed_on_site !== undefined && placed_on_site !== '') {
    where += ' AND q.placed_on_site = ?'
    params.push(bool01(placed_on_site))
  }
  if (search) {
    where += ' AND (q.marker_code LIKE ? OR q.floor_level LIKE ? OR q.pier_id LIKE ?)'
    params.push(`%${search}%`, `%${search}%`, `%${search}%`)
  }

  const { clause, params: cursorParams } = buildCursorClause(cursor, 'q')
  where += clause
  params.push(...cursorParams, limit + 1)

  const rows = await query(
    `SELECT q.*, p.name AS project_name
     FROM qr_markers q JOIN projects p ON p.id = q.project_id
     ${where}
     ORDER BY q.created_at DESC, q.id DESC LIMIT ?`,
    params,
  )

  res.json(paginatedResponse(rows, limit))
}))

router.get('/:id/qr-image', asyncHandler(async (req, res) => {
  const marker = await queryOne(
    'SELECT id, marker_code, qr_image_url FROM qr_markers WHERE id = ? AND deleted_at IS NULL',
    [req.params.id],
  )
  if (!marker) throw new AppError('NOT_FOUND', 'QR marker not found', 404)

  const png = await generateQrPngBuffer(marker.marker_code)
  const safeName = String(marker.marker_code).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'qr'
  res.set('Content-Type', 'image/png')
  res.set('Cache-Control', 'private, max-age=3600')
  res.set(
    'Content-Disposition',
    req.query.download === '1'
      ? `attachment; filename="${safeName}.png"`
      : `inline; filename="${safeName}.png"`,
  )
  res.send(png)
}))

router.post('/:id/generate-qr', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  const marker = await queryOne(
    'SELECT id, project_id, marker_code FROM qr_markers WHERE id = ? AND deleted_at IS NULL',
    [req.params.id],
  )
  if (!marker) throw new AppError('NOT_FOUND', 'QR marker not found', 404)

  await persistQrImage(marker.id, marker.project_id, marker.marker_code)
  await invalidateResource('qr-markers', marker.id)

  res.json(await queryOne(
    'SELECT q.*, p.name AS project_name FROM qr_markers q JOIN projects p ON p.id = q.project_id WHERE q.id = ?',
    [marker.id],
  ))
}))

router.get('/:id', asyncHandler(async (req, res) => {
  const cacheKey = `qr-markers:${req.params.id}`
  const cached = await cacheGet(cacheKey)
  if (cached) return res.json(cached)

  const marker = await queryOne(
    `SELECT q.*, p.name AS project_name FROM qr_markers q
     JOIN projects p ON p.id = q.project_id
     WHERE q.id = ? AND q.deleted_at IS NULL`,
    [req.params.id],
  )
  if (!marker) throw new AppError('NOT_FOUND', 'QR marker not found', 404)

  await cacheSet(cacheKey, marker, config.cache.detail)
  res.json(marker)
}))

router.post('/', requireRole('admin', 'bql', 'engineer'), asyncHandler(async (req, res) => {
  const {
    marker_code, project_id, floor_level, physical_width_m = 0.15,
    bim_pos_x = 0, bim_pos_y = 0, bim_pos_z = 0, rotation_angle = 0,
    placed_on_site = 0, pier_id,
  } = req.body
  if (!marker_code || !project_id) {
    throw new AppError('VALIDATION_ERROR', 'marker_code and project_id required')
  }

  const dup = await queryOne(
    'SELECT id FROM qr_markers WHERE marker_code = ? AND deleted_at IS NULL',
    [marker_code],
  )
  if (dup) throw new AppError('CONFLICT', 'Marker code already exists', 409)

  const id = uuidv4()
  const expiresAt = resolveQrExpiresAt(req.body)
  await query(
    `INSERT INTO qr_markers (
      id, marker_code, project_id, floor_level, physical_width_m,
      bim_pos_x, bim_pos_y, bim_pos_z, rotation_angle,
      placed_on_site, pier_id,
      expires_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      id, marker_code, project_id, floor_level || null, numOr(physical_width_m, 0.15),
      numOr(bim_pos_x, 0), numOr(bim_pos_y, 0), numOr(bim_pos_z, 0), numOr(rotation_angle, 0),
      bool01(placed_on_site, 0), pierIdOrNull(pier_id),
      expiresAt,
    ],
  )

  try {
    await persistQrImage(id, project_id, marker_code)
  } catch (err) {
    console.warn('[qr-markers] QR PNG generate/upload failed:', err.message)
  }

  await invalidateResource('qr-markers')
  res.status(201).json(await queryOne(
    `SELECT q.*, p.name AS project_name FROM qr_markers q
     JOIN projects p ON p.id = q.project_id WHERE q.id = ?`,
    [id],
  ))
}))

router.patch('/:id', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  const sets = []
  const params = []
  if (req.body.valid_days !== undefined && req.body.expires_at === undefined) {
    const days = Number(req.body.valid_days)
    if (Number.isFinite(days) && days > 0) {
      sets.push('expires_at = DATE_ADD(NOW(), INTERVAL ? DAY)')
      params.push(Math.min(Math.floor(days), 3650))
    }
  }
  for (const f of PATCH_FIELDS) {
    if (req.body[f] === undefined) continue
    if (PATCH_NUMERIC.has(f)) {
      sets.push(`${f} = ?`)
      params.push(numOr(req.body[f], null))
      continue
    }
    if (PATCH_BOOL01.has(f)) {
      sets.push(`${f} = ?`)
      params.push(bool01(req.body[f]))
      continue
    }
    if (f === 'pier_id') {
      sets.push('pier_id = ?')
      params.push(pierIdOrNull(req.body[f]))
      continue
    }
    sets.push(`${f} = ?`)
    params.push(req.body[f])
  }
  if (!sets.length) throw new AppError('VALIDATION_ERROR', 'No fields to update')

  params.push(req.params.id)
  await query(`UPDATE qr_markers SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL`, params)
  await invalidateResource('qr-markers', req.params.id)
  res.json(await queryOne(
    `SELECT q.*, p.name AS project_name FROM qr_markers q
     JOIN projects p ON p.id = q.project_id WHERE q.id = ?`,
    [req.params.id],
  ))
}))

router.delete('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  await query('UPDATE qr_markers SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  await invalidateResource('qr-markers', req.params.id)
  res.status(204).send()
}))

export default router
