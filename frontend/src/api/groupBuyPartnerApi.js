import axios from 'axios'
import { authApi as api } from './authApi'
import { buildApiUrl } from './apiBase'

// ── 내부용(로그인 필요) ──────────────────────────────────────────────
export const getPartners = () => api.get('/group-buy-partners').then((r) => r.data)
export const createPartner = (body) => api.post('/group-buy-partners', body).then((r) => r.data)
export const updatePartner = (id, body) => api.put(`/group-buy-partners/${id}`, body).then((r) => r.data)
export const regenerateToken = (id) => api.post(`/group-buy-partners/${id}/token`).then((r) => r.data)

export const syncPartner = (id, from, to) =>
  api.post(`/group-buy-partners/${id}/sync`, null, { params: { from, to } }).then((r) => r.data)
export const getPartnerOrders = (id, from, to) =>
  api.get(`/group-buy-partners/${id}/orders`, { params: { from, to } }).then((r) => r.data)
export const getRateChanges = (id) =>
  api.get(`/group-buy-partners/${id}/rate-changes`).then((r) => r.data)

export const getCommissions = (id) => api.get(`/group-buy-partners/${id}/commissions`).then((r) => r.data)
export const addCommission = (id, body) => api.post(`/group-buy-partners/${id}/commissions`, body).then((r) => r.data)
export const setCommissionStatus = (commissionId, status) =>
  api.patch(`/group-buy-partners/commissions/${commissionId}`, { status }).then((r) => r.data)
export const deleteCommission = (commissionId) =>
  api.delete(`/group-buy-partners/commissions/${commissionId}`).then((r) => r.data)

export const getPayouts = (status) =>
  api.get('/group-buy-partners/payouts', { params: status ? { status } : {} }).then((r) => r.data)
export const setPayoutStatus = (payoutId, status, note) =>
  api.patch(`/group-buy-partners/payouts/${payoutId}`, { status, note }).then((r) => r.data)

/** 내부 화면에서 외부용 페이지를 그대로 미리 본다. */
export const previewPortal = (id) => api.get(`/group-buy-partners/${id}/preview`).then((r) => r.data)

// ── 외부용(로그인 없음) ──────────────────────────────────────────────
// 토큰 주소로만 열리므로 인증 헤더를 붙이지 않는 별도 호출을 쓴다.
export const getPortal = (token) =>
  axios.get(buildApiUrl(`/public/partner/${encodeURIComponent(token)}`)).then((r) => r.data)

export const requestPayout = (token) =>
  axios.post(buildApiUrl(`/public/partner/${encodeURIComponent(token)}/payout-request`)).then((r) => r.data)

/** 파트너에게 전달할 전체 주소 */
export const partnerLink = (token) => `${window.location.origin}/?partner=${encodeURIComponent(token)}`

export const getPartnerSummary = () =>
  api.get('/group-buy-partners/summary').then((r) => r.data)
