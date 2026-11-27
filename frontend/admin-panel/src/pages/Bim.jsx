import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../context/I18nContext'
import { useApp } from '../context/AppContext'
import Icon from '../components/Icon'
import S3Image from '../components/S3Image'
import { formatDate } from '../utils/helpers'
import { getBimFirstPreviewUrl } from '../utils/bimPreview'
import { fetchBimModels } from '../api/bim'
import { fetchDisciplines } from '../api/disciplines'
import { disciplineLabel, disciplineName } from '../utils/disciplineLabel'

function BimModelCard({ b, t, onOpen }) {
  const preview = getBimFirstPreviewUrl(b)
  const previewFallback = (
    <div className="w-full h-full min-h-[120px] flex items-center justify-center bg-[#F9FAFB]">
      <Icon name="cube" size={32} className="opacity-40 text-text-muted" />
    </div>
  )
  return (
    <div
      role="button"
      tabIndex={0}
      className="card p-0 overflow-hidden cursor-pointer"
      onClick={() => onOpen(b.id)}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(b.id)}
    >
      <div className="aspect-[16/10] relative overflow-hidden bg-border-light">
        <S3Image
          src={preview || ''}
          className="w-full h-full object-cover"
          fallback={previewFallback}
        />
        <div className="absolute top-2.5 left-2.5 flex gap-1.5">
          <span className="chip chip-blue bg-[rgba(227,242,253,.95)]">{disciplineLabel(b, t)}</span>
          <span className="chip chip-green bg-[rgba(220,252,231,.95)]">{b.version}</span>
        </div>
      </div>
      <div className="p-3.5">
        <div className="font-bold text-[13px] mb-0.5">{b.name || '—'}</div>
        <div className="text-xs text-text-muted">{b.version}</div>
        <div className="flex justify-end items-center mt-2 pt-2.5 border-t border-dashed border-border">
          <span className="text-xs text-text-muted">{formatDate(b.uploaded_at || b.created_at)}</span>
        </div>
      </div>
    </div>
  )
}

export default function Bim() {
  const { t } = useI18n()
  const { openModal, dataVersion } = useApp()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [discipline, setDiscipline] = useState('')
  const [disciplines, setDisciplines] = useState([])
  const [openIds, setOpenIds] = useState(() => new Set())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { limit: 100 }
      if (search) params.search = search
      if (discipline) params.discipline = discipline
      const res = await fetchBimModels(params)
      setItems(res.data || [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [search, discipline])

  useEffect(() => { load() }, [load, dataVersion])
  useEffect(() => {
    fetchDisciplines().then((r) => setDisciplines(r.data || [])).catch(() => {})
  }, [dataVersion])

  const groups = useMemo(() => {
    const map = new Map()
    for (const b of items) {
      const id = b.project_id || '_none'
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: b.project_name || t('bim_no_project'),
          models: [],
        })
      }
      map.get(id).models.push(b)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }, [items, t])

  useEffect(() => {
    if (!groups.length) {
      setOpenIds(new Set())
      return
    }
    // Keep open groups that still exist; if none open, open the first.
    setOpenIds((prev) => {
      const next = new Set([...prev].filter((id) => groups.some((g) => g.id === id)))
      if (next.size === 0) next.add(groups[0].id)
      return next
    })
  }, [groups])

  const toggleGroup = (id) => {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openDetail = (id) => openModal('bim-detail', { id })

  return (
    <>
      <div className="page-hd">
        <div>
          <div className="page-title">{t('bim_title')}</div>
          <div className="page-sub">{t('bim_sub')}</div>
        </div>
        <button type="button" className="btn btn-p" onClick={() => openModal('bim-upload')}>
          <Icon name="upload" size={14} /> {t('bim_upload')}
        </button>
      </div>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input
            placeholder={t('bim_search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
        </div>
        <select className="select" value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
          <option value="">{t('bim_all_type')}</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.code}>{disciplineName(d.code, d.name, t)}</option>
          ))}
        </select>
        <button type="button" className="btn" onClick={load}>
          <Icon name="refresh" size={14} /> {t('refresh')}
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-text-muted">{t('loading')}</div>
      ) : groups.length === 0 ? (
        <div className="text-center py-12 text-text-muted">{t('empty_bim')}</div>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => {
            const open = openIds.has(g.id)
            return (
              <div key={g.id} className="card p-0 overflow-hidden">
                <button
                  type="button"
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-left bg-transparent border-0 cursor-pointer hover:bg-border-light transition-colors"
                  onClick={() => toggleGroup(g.id)}
                  aria-expanded={open}
                >
                  <Icon name="building" size={18} className="text-primary-dark shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[14px] truncate">{g.name}</div>
                    <div className="text-xs text-text-muted">
                      {t('bim_group_count').replace('{n}', String(g.models.length))}
                    </div>
                  </div>
                  <span className="chip chip-blue shrink-0">{g.models.length}</span>
                  <Icon
                    name="chevron-down"
                    size={18}
                    className={`text-text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                </button>
                {open && (
                  <div className="px-4 pb-4 pt-1 border-t border-border-light">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {g.models.map((b) => (
                        <BimModelCard key={b.id} b={b} t={t} onOpen={openDetail} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
