import { authApi as api } from './authApi'
import { buildApiUrl } from './apiBase'

export const getThreePlDashboard = () =>
  api.get('/executive/3pl/dashboard').then((r) => r.data)

export const generateThreePlDispatch = (date) =>
  api.post('/executive/3pl/generate', null, { params: date ? { date } : {} }).then((r) => r.data)

export const getThreePlZones = () =>
  api.get('/executive/3pl/zones').then((r) => r.data)

export const saveThreePlZone = (itemName, zone) =>
  api.post('/executive/3pl/zones', { itemName, zone }).then((r) => r.data)

export const deleteThreePlZone = (id) =>
  api.delete(`/executive/3pl/zones/${id}`).then((r) => r.data)

/** 출고 파일 내려받기. 쿠키 인증을 그대로 쓰려고 링크 대신 fetch 로 받는다. */
export const downloadThreePlFile = async (id, fileName) => {
  const res = await api.get(`/executive/3pl/download/${id}`, { responseType: 'blob' })
  const url = window.URL.createObjectURL(new Blob([res.data]))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || '3PL_출고.xlsx'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}

export const threePlDownloadUrl = (id) => buildApiUrl(`/executive/3pl/download/${id}`)

// ===== 발주처 명단 (12/16) =====

export const getPoPartners = () =>
  api.get('/executive/3pl/partners').then((r) => r.data)

export const savePoPartner = (brand, email, note) =>
  api.post('/executive/3pl/partners', { brand, email, note }).then((r) => r.data)

export const deletePoPartner = (id) =>
  api.delete(`/executive/3pl/partners/${id}`).then((r) => r.data)

export const setPoPartnerActive = (id, active) =>
  api.post(`/executive/3pl/partners/${id}/active`, { active }).then((r) => r.data)
