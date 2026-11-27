import { Router } from 'express'
import { query, queryOne } from '../db/pool.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { requireRole } from '../middleware/auth.js'
import { cacheGet, cacheSet, invalidateResource } from '../utils/cache.js'
import { config } from '../config/index.js'

const router = Router()

const CODE_RE = /^[a-z][a-z0-9_]{0,49}$/

function normalizeCode(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
}

async function fetchDisciplineRow(id) {
  return queryOne(
    `SELECT d.id, d.code, d.name, d.description, d.created_at, d.updated_at,
            (SELECT COUNT(*) FROM bim_models b
              WHERE b.discipline_id = d.id AND b.deleted_at IS NULL) AS bim_count
     FROM disciplines d WHERE d.id = ?`,
    [id],
  )
}

router.get('/', asyncHandler(async (_req, res) => {
  const cacheKey = 'disciplines:list'
  const cached = await cacheGet(cacheKey)
  if (cached) return res.json(cached)

  const rows = await query(
    `SELECT d.id, d.code, d.name, d.description, d.created_at, d.updated_at,
            (SELECT COUNT(*) FROM bim_models b
              WHERE b.discipline_id = d.id AND b.deleted_at IS NULL) AS bim_count
     FROM disciplines d
     ORDER BY d.id ASC`,
  )
  const result = { data: rows }
  await cacheSet(cacheKey, result, config.cache.list)
  res.json(result)
}))

router.get('/:id', asyncHandler(async (req, res) => {
  const row = await fetchDisciplineRow(req.params.id)
  if (!row) throw new AppError('NOT_FOUND', 'Discipline not found', 404)
  res.json(row)
}))

router.post('/', requireRole('admin'), asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim()
  const description = req.body.description != null ? String(req.body.description).trim() || null : null
  let code = normalizeCode(req.body.code || name)

  if (!name) throw new AppError('VALIDATION_ERROR', 'name is required')
  if (!code || !CODE_RE.test(code)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid discipline code')
  }

  const dupCode = await queryOne('SELECT id FROM disciplines WHERE code = ?', [code])
  if (dupCode) throw new AppError('CONFLICT', 'Discipline code already exists', 409)

  const dupName = await queryOne('SELECT id FROM disciplines WHERE name = ?', [name])
  if (dupName) throw new AppError('CONFLICT', 'Discipline name already exists', 409)

  const result = await query(
    'INSERT INTO disciplines (code, name, description, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
    [code, name, description],
  )
  await invalidateResource('disciplines')
  res.status(201).json(await fetchDisciplineRow(result.insertId))
}))

router.patch('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const existing = await queryOne('SELECT id, code FROM disciplines WHERE id = ?', [req.params.id])
  if (!existing) throw new AppError('NOT_FOUND', 'Discipline not found', 404)

  const sets = []
  const params = []

  if (req.body.name !== undefined) {
    const name = String(req.body.name || '').trim()
    if (!name) throw new AppError('VALIDATION_ERROR', 'name is required')
    const dupName = await queryOne(
      'SELECT id FROM disciplines WHERE name = ? AND id <> ?',
      [name, req.params.id],
    )
    if (dupName) throw new AppError('CONFLICT', 'Discipline name already exists', 409)
    sets.push('name = ?')
    params.push(name)
  }

  if (req.body.description !== undefined) {
    sets.push('description = ?')
    params.push(String(req.body.description || '').trim() || null)
  }

  if (req.body.code !== undefined) {
    const code = normalizeCode(req.body.code)
    if (!code || !CODE_RE.test(code)) {
      throw new AppError('VALIDATION_ERROR', 'Invalid discipline code')
    }
    if (code !== existing.code) {
      const inUse = await queryOne(
        'SELECT COUNT(*) AS c FROM bim_models WHERE discipline_id = ? AND deleted_at IS NULL',
        [req.params.id],
      )
      if (inUse?.c > 0) {
        throw new AppError('CONFLICT', 'Cannot change code while models use this discipline', 409)
      }
      const dupCode = await queryOne(
        'SELECT id FROM disciplines WHERE code = ? AND id <> ?',
        [code, req.params.id],
      )
      if (dupCode) throw new AppError('CONFLICT', 'Discipline code already exists', 409)
      sets.push('code = ?')
      params.push(code)
    }
  }

  if (!sets.length) throw new AppError('VALIDATION_ERROR', 'No fields to update')

  params.push(req.params.id)
  await query(
    `UPDATE disciplines SET ${sets.join(', ')}, updated_at = NOW() WHERE id = ?`,
    params,
  )
  await invalidateResource('disciplines')
  res.json(await fetchDisciplineRow(req.params.id))
}))

router.delete('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const existing = await queryOne('SELECT id, code FROM disciplines WHERE id = ?', [req.params.id])
  if (!existing) throw new AppError('NOT_FOUND', 'Discipline not found', 404)

  if (existing.code === 'other') {
    throw new AppError('CONFLICT', 'Cannot delete the default discipline', 409)
  }

  const inUse = await queryOne(
    'SELECT COUNT(*) AS c FROM bim_models WHERE discipline_id = ? AND deleted_at IS NULL',
    [req.params.id],
  )
  if (inUse?.c > 0) {
    throw new AppError('CONFLICT', 'Discipline still has linked BIM models', 409)
  }

  await query('DELETE FROM disciplines WHERE id = ?', [req.params.id])
  await invalidateResource('disciplines')
  res.status(204).send()
}))

export default router
