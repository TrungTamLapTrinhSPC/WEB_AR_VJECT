export function prioClass(p) {
  if (p === 'high' || p === 'hi') return 'hi'
  if (p === 'low') return 'low'
  if (p === 'critical' || p === 'cr') return 'cr'
  return 'med'
}

const PRIO_LABEL = { hi: 'prio_high', low: 'prio_low', cr: 'prio_critical', med: 'prio_medium' }

export function prioLabelKey(p) {
  return PRIO_LABEL[prioClass(p)]
}

const STATUS_META = {
  open: { key: 'fb_open', chip: 'chip-red' },
  pending: { key: 'fb_open', chip: 'chip-red' },
  in_progress: { key: 'fb_inprogress', chip: 'chip-yellow' },
  resolved: { key: 'fb_resolved', chip: 'chip-green' },
  closed: { key: 'fb_closed', chip: 'chip-gray' },
}

export function feedbackStatusMeta(status) {
  return STATUS_META[status] || STATUS_META.open
}
