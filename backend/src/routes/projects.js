import { Router } from 'express'
import path from 'path'
import multer from 'multer'
import { v4 as uuidv4 } from 'uuid'
import { query, queryOne } from '../db/pool.js'
import { config } from '../config/index.js'
import { asyncHandler, AppError } from '../middleware/errorHandler.js'
import { requireRole } from '../middleware/auth.js'
import {
  assertProjectAccess, assertCanAssignEngineers, isAdmin, isEngineer, seesAllProjects,
} from '../middleware/projectAccess.js'
import {
  buildCursorClause, clampLimit, paginatedResponse, decodeCursor,
} from '../utils/cursor.js'
import {
  cacheGet, cacheSet, listCacheKey, invalidateResource, getGeneration,
} from '../utils/cache.js'
import { ensureModelsProjectFolder, isS3Configured, uploadObject } from '../utils/s3.js'
import { notifyProjectAssignment } from '../utils/notify.js'
import { parseOriginInput } from '../utils/projectOrigin.js'

const router = Router()

const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/^image\/(jpeg|png|webp)$/i.test(file.mimetype || '')) {
      return cb(new AppError('VALIDATION_ERROR', 'Cover must be JPEG, PNG or WebP'))
    }
    return cb(null, true)
  },
})

async function listProjects(req, res) {
  const limit = clampLimit(req.query.limit)
  const {
    status, search, company_group_id, start_date_from, start_date_to,
    end_date_from, end_date_to, attribute_group_id,
  } = req.query
  const cursor = req.query.cursor
  const userId = req.user.sub
  const role = req.user.role

  if (cursor && !decodeCursor(cursor)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid cursor')
  }

  const filters = {
    status, search, company_group_id, start_date_from, start_date_to,
    end_date_from, end_date_to, attribute_group_id, cursor, limit, userId, role,
  }
  const cacheKey = await listCacheKey('projects', filters)
  const cached = await cacheGet(cacheKey)
  if (cached) return res.json(cached)

  const params = []
  let from = 'FROM projects p'
  let where = 'WHERE p.deleted_at IS NULL'

  if (isEngineer(role)) {
    from += ` INNER JOIN (
      SELECT DISTINCT ap.project_id FROM (
        SELECT project_id FROM project_users WHERE user_id = ?
        UNION
        SELECT pcg.project_id FROM project_company_groups pcg
        INNER JOIN users u ON u.company_group_id = pcg.company_group_id AND u.id = ?
      ) ap
    ) access ON access.project_id = p.id`
    params.push(userId, userId)
  }

  if (status) {
    where += ' AND p.status = ?'
    params.push(status)
  }
  if (search) {
    where += ' AND (p.name LIKE ? OR p.address LIKE ?)'
    params.push(`%${search}%`, `%${search}%`)
  }
  if (company_group_id) {
    where += ` AND EXISTS (
      SELECT 1 FROM project_company_groups pcg
      WHERE pcg.project_id = p.id AND pcg.company_group_id = ?
    )`
    params.push(company_group_id)
  }
  if (start_date_from) {
    where += ' AND p.start_date >= ?'
    params.push(start_date_from)
  }
  if (start_date_to) {
    where += ' AND p.start_date <= ?'
    params.push(start_date_to)
  }
  if (end_date_from) {
    where += ' AND p.end_date >= ?'
    params.push(end_date_from)
  }
  if (end_date_to) {
    where += ' AND p.end_date <= ?'
    params.push(end_date_to)
  }
  if (attribute_group_id) {
    where += ` AND EXISTS (
      SELECT 1 FROM project_attribute_group_links pagl
      WHERE pagl.project_id = p.id AND pagl.attribute_group_id = ?
    )`
    params.push(attribute_group_id)
  }

  const { clause, params: cursorParams } = buildCursorClause(cursor, 'p')
  where += clause
  params.push(...cursorParams, limit + 1)

  const rows = await query(
    `SELECT p.id, p.name, p.address, p.status, p.start_date, p.end_date, p.cover_image_url, p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM qr_markers q WHERE q.project_id = p.id AND q.deleted_at IS NULL) AS qr_count,
            (SELECT COUNT(*) FROM bim_models b WHERE b.project_id = p.id AND b.deleted_at IS NULL) AS bim_count,
            (SELECT COUNT(*) FROM feedbacks f
               JOIN bim_models bm ON bm.id = f.models_id
               WHERE bm.project_id = p.id AND f.deleted_at IS NULL
                 AND f.status IN ('open','in_progress','pending')) AS open_feedback_count,
            (SELECT GROUP_CONCAT(cg.name ORDER BY cg.name SEPARATOR ', ')
               FROM project_company_groups pcg
               JOIN company_groups cg ON cg.id = pcg.company_group_id
               WHERE pcg.project_id = p.id) AS assigned_group_names,
            (SELECT GROUP_CONCAT(g.name ORDER BY g.name SEPARATOR ', ')
               FROM project_attribute_group_links pagl
               JOIN project_attribute_groups g ON g.id = pagl.attribute_group_id
               WHERE pagl.project_id = p.id) AS attribute_group_names,
            (SELECT GROUP_CONCAT(pagl.attribute_group_id ORDER BY g.name SEPARATOR ',')
               FROM project_attribute_group_links pagl
               JOIN project_attribute_groups g ON g.id = pagl.attribute_group_id
               WHERE pagl.project_id = p.id) AS attribute_group_ids
     ${from}
     ${where}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ?`,
    params,
  )

  const result = paginatedResponse(rows, limit)
  await cacheSet(cacheKey, result, config.cache.list)
  res.json(result)
}

router.get('/', asyncHandler(listProjects))

router.get('/:id', asyncHandler(async (req, res) => {
  await assertProjectAccess(req.user.sub, req.user.role, req.params.id)

  const cacheKey = `projects:${req.params.id}`
  const cached = await cacheGet(cacheKey)
  if (cached) return res.json(cached)

  const project = await queryOne(
    'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL',
    [req.params.id],
  )
  if (!project) throw new AppError('NOT_FOUND', 'Project not found', 404)

  await cacheSet(cacheKey, project, config.cache.detail)
  res.json(project)
}))

router.get('/:id/stats', asyncHandler(async (req, res) => {
  await assertProjectAccess(req.user.sub, req.user.role, req.params.id)

  const cacheKey = `projects:${req.params.id}:stats:g${await getGeneration('project-stats')}`
  const cached = await cacheGet(cacheKey)
  if (cached) return res.json(cached)

  const stats = {
    bim_models: (await queryOne('SELECT COUNT(*) AS cnt FROM bim_models WHERE project_id = ? AND deleted_at IS NULL', [req.params.id]))?.cnt ?? 0,
    qr_markers: (await queryOne('SELECT COUNT(*) AS cnt FROM qr_markers WHERE project_id = ? AND deleted_at IS NULL', [req.params.id]))?.cnt ?? 0,
    gps_pois: (await queryOne(
      `SELECT COUNT(*) AS cnt FROM gps_pois g
       JOIN bim_models b ON b.id = g.model_id
       WHERE b.project_id = ? AND g.deleted_at IS NULL`,
      [req.params.id],
    ))?.cnt ?? 0,
    open_feedbacks: (await queryOne(
      `SELECT COUNT(*) AS cnt FROM feedbacks f
       JOIN bim_models b ON b.id = f.models_id
       WHERE b.project_id = ? AND f.deleted_at IS NULL AND f.status IN ('open','in_progress','pending')`,
      [req.params.id],
    ))?.cnt ?? 0,
  }

  await cacheSet(cacheKey, stats, config.cache.dashboard)
  res.json(stats)
}))

router.get('/:id/team', asyncHandler(async (req, res) => {
  await assertProjectAccess(req.user.sub, req.user.role, req.params.id)

  const directRows = await query(
    `SELECT u.id, u.email, u.full_name, u.role, cg.name AS company_group_name, pu.created_at AS assigned_at
     FROM project_users pu
     JOIN users u ON u.id = pu.user_id
     LEFT JOIN company_groups cg ON cg.id = u.company_group_id
     WHERE pu.project_id = ? AND u.deleted_at IS NULL`,
    [req.params.id],
  )
  const groupRows = await query(
    `SELECT u.id, u.email, u.full_name, u.role, cg.name AS company_group_name, pcg.created_at AS assigned_at
     FROM project_company_groups pcg
     JOIN company_groups cg ON cg.id = pcg.company_group_id
     JOIN users u ON u.company_group_id = pcg.company_group_id
     WHERE pcg.project_id = ? AND u.deleted_at IS NULL
     ORDER BY u.full_name`,
    [req.params.id],
  )
  const directIds = new Set(directRows.map((u) => u.id))
  const groupMemberIds = new Set(groupRows.map((u) => u.id))
  const rows = [
    ...directRows.map((u) => ({ ...u, source: 'direct', in_group: groupMemberIds.has(u.id) })),
    ...groupRows
      .filter((u) => !directIds.has(u.id))
      .map((u) => ({ ...u, source: 'group', in_group: true })),
  ]
  const groups = await query(
    `SELECT pcg.id, pcg.company_group_id, cg.name, pcg.created_at
     FROM project_company_groups pcg
     JOIN company_groups cg ON cg.id = pcg.company_group_id
     WHERE pcg.project_id = ?`,
    [req.params.id],
  )
  const attribute_groups = await query(
    `SELECT pagl.attribute_group_id AS id, g.name, g.color, pagl.created_at
     FROM project_attribute_group_links pagl
     JOIN project_attribute_groups g ON g.id = pagl.attribute_group_id
     WHERE pagl.project_id = ?`,
    [req.params.id],
  )
  res.json({ data: rows, groups, attribute_groups })
}))

router.post('/', requireRole('admin'), asyncHandler(async (req, res) => {
  const { name, address, status = 'active', start_date, end_date, engineer_ids = [] } = req.body
  if (!name) throw new AppError('VALIDATION_ERROR', 'name is required')

  const id = uuidv4()
  await query(
    `INSERT INTO projects (id, name, address, status, start_date, end_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [id, name, address || null, status, start_date || null, end_date || null],
  )

  for (const engineerId of engineer_ids) {
    await query(
      'INSERT INTO project_users (id, project_id, user_id, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [uuidv4(), id, engineerId],
    )
  }

  if (isS3Configured()) {
    try {
      await ensureModelsProjectFolder(id)
    } catch (err) {
      console.warn('[s3] ensureModelsProjectFolder:', err.message)
    }
  }

  await invalidateResource('projects')
  const project = await queryOne('SELECT * FROM projects WHERE id = ?', [id])
  res.status(201).json(project)
}))

router.patch('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const { name, address, status, start_date, end_date, cover_image_url } = req.body
  const existing = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!existing) throw new AppError('NOT_FOUND', 'Project not found', 404)

  const sets = []
  const params = []
  if (name !== undefined) { sets.push('name = ?'); params.push(String(name).trim() || null) }
  if (address !== undefined) { sets.push('address = ?'); params.push(address ? String(address).trim() : null) }
  if (status !== undefined) {
    if (!['active', 'completed', 'archived'].includes(status)) {
      throw new AppError('VALIDATION_ERROR', 'status must be active or completed')
    }
    sets.push('status = ?')
    params.push(status)
  }
  if (start_date !== undefined) { sets.push('start_date = ?'); params.push(start_date || null) }
  if (end_date !== undefined) { sets.push('end_date = ?'); params.push(end_date || null) }
  if (cover_image_url !== undefined) {
    sets.push('cover_image_url = ?')
    params.push(cover_image_url ? String(cover_image_url).trim() : null)
  }
  if (!sets.length) throw new AppError('VALIDATION_ERROR', 'No fields to update')
  if (name !== undefined && !String(name).trim()) {
    throw new AppError('VALIDATION_ERROR', 'name is required')
  }

  sets.push('updated_at = NOW()')
  params.push(req.params.id)
  await query(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`, params)

  await invalidateResource('projects', req.params.id)
  res.json(await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.id]))
}))

/**
 * Hồ sơ trắc địa RTK của dự án (bảng `project_georef`, do backend app tạo), hoặc
 * null. Bảng chưa có trên CSDL này thì coi như chưa có hồ sơ.
 */
async function findSurveyedGeoref(projectId) {
  try {
    return await queryOne(
      'SELECT id, survey_date, surveyor, fix_quality, updated_at FROM project_georef WHERE project_id = ?',
      [projectId],
    )
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return null
    throw err
  }
}

router.get('/:id/origin', asyncHandler(async (req, res) => {
  await assertProjectAccess(req.user.sub, req.user.role, req.params.id)
  const project = await queryOne(
    `SELECT id, origin_lat, origin_lon, origin_alt, origin_bearing_deg
     FROM projects WHERE id = ? AND deleted_at IS NULL`,
    [req.params.id],
  )
  if (!project) throw new AppError('NOT_FOUND', 'Project not found', 404)
  res.json({ ...project, survey: await findSurveyedGeoref(req.params.id) })
}))

/**
 * Gốc toạ độ ƯỚC LƯỢNG (chấm trên bản đồ) — xem utils/projectOrigin.js.
 *
 * Dự án đã có hồ sơ RTK thì từ chối, trừ khi gửi `override_survey: true`:
 * ghi đè số đo cm bằng một điểm chấm tay là mất độ chính xác mà không ai hay.
 */
router.put('/:id/origin', requireRole('admin'), asyncHandler(async (req, res) => {
  const existing = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!existing) throw new AppError('NOT_FOUND', 'Project not found', 404)

  const { value, errors } = parseOriginInput(req.body)
  if (errors.length) throw new AppError('VALIDATION_ERROR', errors.join('; '), 400, errors)

  if (req.body.override_survey !== true && await findSurveyedGeoref(req.params.id)) {
    throw new AppError('GEOREF_SURVEYED', 'Project already has an RTK survey georeference', 409)
  }

  await query(
    `UPDATE projects
     SET origin_lat = ?, origin_lon = ?, origin_alt = ?, origin_bearing_deg = ?, updated_at = NOW()
     WHERE id = ?`,
    [value.origin_lat, value.origin_lon, value.origin_alt, value.origin_bearing_deg, req.params.id],
  )
  await invalidateResource('projects', req.params.id)
  res.json(await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.id]))
}))

/** Gỡ gốc toạ độ: app quay về trạng thái "chưa có gốc" và không đặt mô hình ngoài trời. */
router.delete('/:id/origin', requireRole('admin'), asyncHandler(async (req, res) => {
  const existing = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!existing) throw new AppError('NOT_FOUND', 'Project not found', 404)

  await query(
    `UPDATE projects
     SET origin_lat = NULL, origin_lon = NULL, origin_alt = NULL, origin_bearing_deg = 0, updated_at = NOW()
     WHERE id = ?`,
    [req.params.id],
  )
  await invalidateResource('projects', req.params.id)
  res.json(await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.id]))
}))

/** Upload cover image via API → S3 (avoids browser CORS / bucket prefix 403 on presigned PUT). */
router.post(
  '/:id/cover',
  requireRole('admin'),
  (req, res, next) => {
    coverUpload.single('cover')(req, res, (err) => {
      if (!err) return next()
      if (err instanceof AppError) return next(err)
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('VALIDATION_ERROR', 'Cover image too large (max 8MB)', 413))
      }
      return next(new AppError('VALIDATION_ERROR', err.message || 'Upload failed', 400))
    })
  },
  asyncHandler(async (req, res) => {
    if (!isS3Configured()) {
      throw new AppError('SERVICE_UNAVAILABLE', 'S3 chưa được cấu hình trên server', 503)
    }
    const existing = await queryOne(
      'SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL',
      [req.params.id],
    )
    if (!existing) throw new AppError('NOT_FOUND', 'Project not found', 404)
    if (!req.file?.buffer?.length) {
      throw new AppError('VALIDATION_ERROR', 'cover file required')
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase()
      || (req.file.mimetype === 'image/png' ? '.png'
        : req.file.mimetype === 'image/webp' ? '.webp' : '.jpg')
    const key = `uploads/project-covers/${req.params.id}/${uuidv4()}${ext}`
    const up = await uploadObject(key, req.file.buffer, req.file.mimetype || 'image/jpeg')

    await query(
      'UPDATE projects SET cover_image_url = ?, updated_at = NOW() WHERE id = ?',
      [up.publicUrl, req.params.id],
    )
    await invalidateResource('projects', req.params.id)
    res.json(await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.id]))
  }),
)

router.post('/:id/team', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)

  const { user_id } = req.body
  if (!user_id) throw new AppError('VALIDATION_ERROR', 'user_id is required')

  const project = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!project) throw new AppError('NOT_FOUND', 'Project not found', 404)

  const target = await queryOne(
    'SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL',
    [user_id],
  )
  if (!target) throw new AppError('NOT_FOUND', 'User not found', 404)
  if (target.role !== 'engineer') {
    throw new AppError('VALIDATION_ERROR', 'Chỉ gán kỹ sư (engineer) vào dự án')
  }

  const exists = await queryOne(
    'SELECT id FROM project_users WHERE project_id = ? AND user_id = ?',
    [req.params.id, user_id],
  )
  if (!exists) {
    await query(
      'INSERT INTO project_users (id, project_id, user_id, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [uuidv4(), req.params.id, user_id],
    )
    const project = await queryOne('SELECT name FROM projects WHERE id = ?', [req.params.id])
    notifyProjectAssignment(user_id, project?.name || req.params.id, req.params.id)
      .catch((err) => console.error('[notify] project assign:', err.message))
  }

  await invalidateResource('projects', req.params.id)
  res.status(201).json({ message: 'User assigned' })
}))

router.delete('/:id/team/:userId', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)
  await query('DELETE FROM project_users WHERE project_id = ? AND user_id = ?', [req.params.id, req.params.userId])
  await invalidateResource('projects', req.params.id)
  res.status(204).send()
}))

router.post('/:id/groups', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)

  const { company_group_id } = req.body
  if (!company_group_id) throw new AppError('VALIDATION_ERROR', 'company_group_id is required')

  const project = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!project) throw new AppError('NOT_FOUND', 'Project not found', 404)

  const group = await queryOne('SELECT id FROM company_groups WHERE id = ?', [company_group_id])
  if (!group) throw new AppError('NOT_FOUND', 'Company group not found', 404)

  const exists = await queryOne(
    'SELECT id FROM project_company_groups WHERE project_id = ? AND company_group_id = ?',
    [req.params.id, company_group_id],
  )
  if (!exists) {
    await query(
      'INSERT INTO project_company_groups (id, project_id, company_group_id, created_at) VALUES (?, ?, ?, NOW())',
      [uuidv4(), req.params.id, company_group_id],
    )
    const project = await queryOne('SELECT name FROM projects WHERE id = ?', [req.params.id])
    const engineers = await query(
      `SELECT id FROM users
       WHERE company_group_id = ? AND role = 'engineer' AND deleted_at IS NULL`,
      [company_group_id],
    )
    for (const eng of engineers) {
      notifyProjectAssignment(eng.id, project?.name || req.params.id, req.params.id)
        .catch((err) => console.error('[notify] project group assign:', err.message))
    }
  }

  await invalidateResource('projects', req.params.id)
  res.status(201).json({ message: 'Group assigned' })
}))

router.post('/:id/attribute-groups', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)

  const { attribute_group_id } = req.body
  if (!attribute_group_id) throw new AppError('VALIDATION_ERROR', 'attribute_group_id is required')

  const project = await queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (!project) throw new AppError('NOT_FOUND', 'Project not found', 404)

  const group = await queryOne('SELECT id FROM project_attribute_groups WHERE id = ?', [attribute_group_id])
  if (!group) throw new AppError('NOT_FOUND', 'Attribute group not found', 404)

  const exists = await queryOne(
    'SELECT id FROM project_attribute_group_links WHERE project_id = ? AND attribute_group_id = ?',
    [req.params.id, attribute_group_id],
  )
  if (!exists) {
    await query(
      'INSERT INTO project_attribute_group_links (id, project_id, attribute_group_id, created_at) VALUES (?, ?, ?, NOW())',
      [uuidv4(), req.params.id, attribute_group_id],
    )
  }

  await invalidateResource('projects', req.params.id)
  res.status(201).json({ message: 'Attribute group assigned' })
}))

router.delete('/:id/attribute-groups/:groupId', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)
  await query(
    'DELETE FROM project_attribute_group_links WHERE project_id = ? AND attribute_group_id = ?',
    [req.params.id, req.params.groupId],
  )
  await invalidateResource('projects', req.params.id)
  res.status(204).send()
}))

router.delete('/:id/groups/:groupId', requireRole('admin', 'bql'), asyncHandler(async (req, res) => {
  await assertCanAssignEngineers(req.user.sub, req.user.role)
  await query(
    'DELETE FROM project_company_groups WHERE project_id = ? AND company_group_id = ?',
    [req.params.id, req.params.groupId],
  )
  await invalidateResource('projects', req.params.id)
  res.status(204).send()
}))

router.delete('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const result = await query('UPDATE projects SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id])
  if (result.affectedRows === 0) throw new AppError('NOT_FOUND', 'Project not found', 404)
  await invalidateResource('projects', req.params.id)
  res.status(204).send()
}))

export default router
