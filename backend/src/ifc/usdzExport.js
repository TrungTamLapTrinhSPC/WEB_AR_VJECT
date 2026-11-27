import fs from 'fs/promises'
import path from 'path'
import { createWriteStream } from 'fs'
import { sanitizeUsdName } from './utils.js'
import { create64ByteAlignedUsdzFromFile } from './usdzAlignedZip.js'

const FLUSH_BYTES = 1 << 20 // 1 MiB

function fmtNum(n) {
  if (!Number.isFinite(n)) return '0'
  // Compact float — cuts USDA size vs full float32 decimal dump
  const t = Math.round(n * 1e5) / 1e5
  return Object.is(t, -0) ? '0' : String(t)
}

function usdaHeader(discipline) {
  const root = sanitizeUsdName(`discipline_${discipline}`)
  return `#usda 1.0
(
    defaultPrim = "${root}"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "${root}" (
    kind = "component"
)
{
`
}

function materialBlock(root, matName, color, opacity = 1.0) {
  const [r, g, b] = color
  const isTrans = opacity < 0.99
  const roughness = isTrans ? 0.1 : 0.35
  const opacityField = isTrans ? `\n                float inputs:opacity = ${opacity}` : ''
  return `        def Material "${matName}"
        {
            token outputs:surface.connect = </${root}/Looks/${matName}/PBRShader.outputs:surface>
            def Shader "PBRShader"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (${fmtNum(r)}, ${fmtNum(g)}, ${fmtNum(b)})${opacityField}
                float inputs:roughness = ${roughness}
                float inputs:metallic = 0.0
                token outputs:surface
            }
        }
`
}

class UsdaWriter {
  constructor(filePath) {
    this.ws = createWriteStream(filePath)
    this.buf = ''
    this.closed = false
    this._error = null
    this.ws.on('error', (err) => {
      this._error = err
    })
  }

  async push(chunk) {
    if (this._error) throw this._error
    this.buf += chunk
    if (this.buf.length >= FLUSH_BYTES) await this.flush()
  }

  async flush() {
    if (!this.buf) return
    if (this._error) throw this._error
    const chunk = this.buf
    this.buf = ''
    await new Promise((resolve, reject) => {
      this.ws.write(chunk, (err) => (err ? reject(err) : resolve()))
    })
  }

  async end() {
    if (this.closed) return
    this.closed = true
    await this.flush()
    await new Promise((resolve, reject) => {
      this.ws.end((err) => (err ? reject(err) : resolve()))
    })
  }
}

async function writePoints(writer, positions) {
  await writer.push('        point3f[] points = [')
  const len = positions.length
  let first = true
  let batch = ''
  for (let i = 0; i < len; i += 3) {
    const piece = `(${fmtNum(positions[i])}, ${fmtNum(positions[i + 1])}, ${fmtNum(positions[i + 2])})`
    batch += first ? piece : `, ${piece}`
    first = false
    if (batch.length >= 65536) {
      await writer.push(batch)
      batch = ''
    }
  }
  if (batch) await writer.push(batch)
  await writer.push(']\n')
}

async function writeFaceCounts(writer, triangleCount) {
  await writer.push('        int[] faceVertexCounts = [')
  let batch = ''
  let first = true
  for (let i = 0; i < triangleCount; i += 1) {
    batch += first ? '3' : ', 3'
    first = false
    if (batch.length >= 65536) {
      await writer.push(batch)
      batch = ''
    }
  }
  if (batch) await writer.push(batch)
  await writer.push(']\n')
}

async function writeFaceIndices(writer, indices) {
  await writer.push('        int[] faceVertexIndices = [')
  const len = indices.length
  let batch = ''
  let first = true
  for (let i = 0; i < len; i += 1) {
    batch += first ? String(indices[i]) : `, ${indices[i]}`
    first = false
    if (batch.length >= 65536) {
      await writer.push(batch)
      batch = ''
    }
  }
  if (batch) await writer.push(batch)
  await writer.push(']\n')
}

async function writeMesh(writer, meshName, matPath, positions, indices, color, opacity = 1.0) {
  const [r, g, b] = color
  const doubleSidedAttr = opacity < 0.99 ? '\n        uniform bool doubleSided = 1' : ''
  const triCount = Math.floor(indices.length / 3)
  await writer.push(`
    def Mesh "${sanitizeUsdName(meshName)}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        rel material:binding = <${matPath}>
        uniform token subdivisionScheme = "none"${doubleSidedAttr}
`)
  await writePoints(writer, positions)
  await writeFaceCounts(writer, triCount)
  await writeFaceIndices(writer, indices)
  await writer.push(`        color3f[] displayColor = [(${fmtNum(r)}, ${fmtNum(g)}, ${fmtNum(b)})] (interpolation = "constant")
    }
`)
}

/**
 * Stream USDA to disk then pack 64-byte-aligned USDZ — avoids Invalid string length / OOM
 * on large merged meshes (bridge IFCs).
 * @param {Array<{ key, name, positions, indices, color, opacity? }>} groups
 */
export async function writeMeshesToUsdz(groups, usdzPath, options = {}) {
  const discipline = options.discipline ?? 'other'
  const root = sanitizeUsdName(`discipline_${discipline}`)
  const usdaName = path.basename(usdzPath).replace(/\.usdz$/i, '.usda')
  const usdaPath = path.join(path.dirname(usdzPath), usdaName)

  const writer = new UsdaWriter(usdaPath)
  try {
    await writer.push(usdaHeader(discipline))
    await writer.push('    def Scope "Looks"\n    {\n')

    const matMap = new Map()
    for (const m of groups) {
      const matName = sanitizeUsdName(`mat_${m.key || m.name}`)
      if (!matMap.has(matName)) {
        matMap.set(matName, `/${root}/Looks/${matName}`)
        await writer.push(materialBlock(root, matName, m.color, m.opacity ?? 1.0))
      }
    }
    await writer.push('    }\n')

    const used = new Set()
    for (const m of groups) {
      let name = m.key || m.name
      let n = 1
      while (used.has(name)) {
        name = `${m.key || m.name}_${n}`
        n += 1
      }
      used.add(name)
      const matName = sanitizeUsdName(`mat_${m.key || m.name}`)
      const matPath = matMap.get(matName)
      await writeMesh(writer, name, matPath, m.positions, m.indices, m.color, m.opacity ?? 1.0)
    }
    await writer.push('}\n')
    await writer.end()

    await create64ByteAlignedUsdzFromFile(usdaName, usdaPath, usdzPath)
  } catch (err) {
    await writer.end().catch(() => {})
    await fs.rm(usdzPath, { force: true }).catch(() => {})
    throw err
  } finally {
    await fs.rm(usdaPath, { force: true }).catch(() => {})
  }
}
