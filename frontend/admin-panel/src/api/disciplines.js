import { apiFetch } from './client.js'

export function fetchDisciplines() {
  return apiFetch('/disciplines')
}

export function fetchDiscipline(id) {
  return apiFetch(`/disciplines/${id}`)
}

export function createDiscipline(body) {
  return apiFetch('/disciplines', { method: 'POST', body: JSON.stringify(body) })
}

export function updateDiscipline(id, body) {
  return apiFetch(`/disciplines/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
}

export function deleteDiscipline(id) {
  return apiFetch(`/disciplines/${id}`, { method: 'DELETE' })
}
