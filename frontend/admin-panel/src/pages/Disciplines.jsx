import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../context/I18nContext'
import { useApp } from '../context/AppContext'
import Icon from '../components/Icon'
import ResponsiveTable from '../components/ResponsiveTable'
import { formatDateTime } from '../utils/helpers'
import { disciplineName } from '../utils/disciplineLabel'
import {
  createDiscipline,
  deleteDiscipline,
  fetchDisciplines,
  updateDiscipline,
} from '../api/disciplines'

function emptyForm() {
  return { code: '', name: '', description: '' }
}

export default function Disciplines() {
  const { t } = useI18n()
  const { toast, dataVersion, refreshData } = useApp()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(emptyForm())
  const [editingId, setEditingId] = useState(null)
  const [editingLockedCode, setEditingLockedCode] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchDisciplines()
      let list = res.data || []
      const q = search.trim().toLowerCase()
      if (q) {
        list = list.filter((d) =>
          (d.name || '').toLowerCase().includes(q)
          || (d.code || '').toLowerCase().includes(q)
          || (d.description || '').toLowerCase().includes(q),
        )
      }
      setItems(list)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [search])

  useEffect(() => { load() }, [load, dataVersion])

  const resetForm = () => {
    setForm(emptyForm())
    setEditingId(null)
    setEditingLockedCode(false)
  }

  const handleSubmit = async () => {
    const name = form.name.trim()
    if (!name) {
      toast('err', t('disc_name_required'))
      return
    }
    setSaving(true)
    try {
      const body = {
        name,
        description: form.description.trim() || null,
      }
      if (editingId) {
        if (form.code.trim()) body.code = form.code.trim()
        await updateDiscipline(editingId, body)
        toast('success', t('saved'))
      } else {
        body.code = form.code.trim() || undefined
        await createDiscipline(body)
        toast('success', t('created'))
      }
      resetForm()
      refreshData()
      load()
    } catch (err) {
      toast('err', err.message)
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (d) => {
    setEditingId(d.id)
    setEditingLockedCode(Number(d.bim_count) > 0 || d.code === 'other')
    setForm({
      code: d.code || '',
      name: d.name || '',
      description: d.description || '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDelete = async (d) => {
    if (!window.confirm(t('disc_delete_confirm').replace('{name}', disciplineName(d.code, d.name, t)))) return
    try {
      await deleteDiscipline(d.id)
      toast('success', t('deleted'))
      if (editingId === d.id) resetForm()
      refreshData()
      load()
    } catch (err) {
      toast('err', err.message)
    }
  }

  const columns = [
    {
      id: 'name',
      label: t('disc_name'),
      primary: true,
      render: (d) => (
        <div className="td-flex">
          <div className="w-10 h-10 rounded-lg bg-primary-light text-primary-dark flex items-center justify-center shrink-0">
            <Icon name="tag" size={18} />
          </div>
          <div>
            <div className="td-primary">{disciplineName(d.code, d.name, t)}</div>
            <div className="text-xs text-text-muted font-mono">{d.code}</div>
          </div>
        </div>
      ),
    },
    {
      id: 'description',
      label: t('disc_desc'),
      className: 'text-sm text-text-muted',
      hideOnMobile: true,
      render: (d) => d.description || '—',
    },
    {
      id: 'bim',
      label: t('disc_bim_count'),
      render: (d) => <span className="chip chip-blue">{d.bim_count ?? 0}</span>,
    },
    {
      id: 'created',
      label: t('cg_created'),
      className: 'text-xs text-text-muted',
      hideOnMobile: true,
      render: (d) => formatDateTime(d.created_at),
    },
  ]

  return (
    <>
      <div className="page-hd">
        <div>
          <div className="page-title">{t('disc_title')}</div>
          <div className="page-sub">{t('disc_sub')}</div>
        </div>
      </div>

      <div className="card p-4 mb-4">
        <div className="font-semibold text-sm mb-3">
          {editingId ? t('disc_edit') : t('disc_create')}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="form-label">{t('disc_name')} <span className="req">*</span></label>
            <input
              className="form-input"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder={t('disc_name_ph')}
            />
          </div>
          <div>
            <label className="form-label">{t('disc_code')}</label>
            <input
              className="form-input font-mono"
              value={form.code}
              disabled={editingLockedCode}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
              placeholder={t('disc_code_ph')}
            />
            <div className="text-[11px] text-text-muted mt-1">
              {editingLockedCode ? t('disc_code_locked') : t('disc_code_hint')}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="form-label">{t('disc_desc')}</label>
            <textarea
              className="form-input min-h-[72px]"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder={t('disc_desc_ph')}
            />
          </div>
        </div>
        <div className="flex gap-2 mt-3 justify-end">
          {editingId && (
            <button type="button" className="btn" onClick={resetForm}>{t('cancel')}</button>
          )}
          <button
            type="button"
            className="btn btn-p"
            disabled={saving || !form.name.trim()}
            onClick={handleSubmit}
          >
            {saving ? '...' : (editingId ? t('save') : (
              <>
                <Icon name="plus" size={14} /> {t('disc_create')}
              </>
            ))}
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input
            placeholder={t('disc_search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
        </div>
        <button type="button" className="btn" onClick={load}>
          <Icon name="refresh" size={14} /> {t('refresh')}
        </button>
      </div>

      <ResponsiveTable
        columns={columns}
        rows={items}
        rowKey={(d) => d.id}
        loading={loading}
        emptyMessage={t('disc_empty')}
        actions={(d) => (
          <>
            <button
              type="button"
              className="btn-icon"
              onClick={(e) => { e.stopPropagation(); startEdit(d) }}
              title={t('edit')}
            >
              <Icon name="edit" size={16} />
            </button>
            <button
              type="button"
              className="btn-icon text-danger"
              disabled={d.code === 'other' || Number(d.bim_count) > 0}
              onClick={(e) => { e.stopPropagation(); handleDelete(d) }}
              title={t('delete')}
            >
              <Icon name="trash" size={16} />
            </button>
          </>
        )}
      />
    </>
  )
}
