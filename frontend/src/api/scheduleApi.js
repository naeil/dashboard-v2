import { authApi as api } from './authApi'

// 작성자는 서버가 로그인 토큰에서 직접 읽는다. 프론트에서 보내지 않는다.
const BASE = '/schedules'

export const getSchedules = (from, to, companyId = 1) =>
  api.get(BASE, { params: { companyId, from, to } })

export const createSchedule = (payload, companyId = 1) =>
  api.post(BASE, payload, { params: { companyId } })

// 한 줄로 친 말을 일정 초안으로 쪼개 받아온다. 저장은 안 된다.
// 기본 axios 설정에는 제한 시간이 없어서, 응답이 안 오면 화면이 '읽는 중' 에서 멈춘다.
// 서버는 AI 를 최대 120초 기다리므로 그보다 조금 길게 잡아 둔다.
export const parseSchedule = (text, companyId = 1) =>
  api.post(`${BASE}/parse`, { text }, { params: { companyId }, timeout: 130000 })

export const updateSchedule = (id, payload, companyId = 1) =>
  api.put(`${BASE}/${id}`, payload, { params: { companyId } })

export const setScheduleStatus = (id, status, companyId = 1) =>
  api.patch(`${BASE}/${id}/status`, { status }, { params: { companyId } })

export const setScheduleVisibility = (id, visibility, companyId = 1) =>
  api.patch(`${BASE}/${id}/visibility`, { visibility }, { params: { companyId } })

export const deleteSchedule = (id, companyId = 1) =>
  api.delete(`${BASE}/${id}`, { params: { companyId } })

export const getMeetingNotes = (from, to, companyId = 1) =>
  api.get(`${BASE}/meetings`, { params: { companyId, from, to } })

export const getMeetingNote = (id, companyId = 1) =>
  api.get(`${BASE}/meetings/${id}`, { params: { companyId } })

// 장문 회의 내용을 회의록 + 일정 초안으로 쪼개 받아온다. 저장은 안 된다.
export const parseMeeting = (text, companyId = 1) =>
  api.post(`${BASE}/meetings/parse`, { text }, { params: { companyId }, timeout: 130000 })

export const createMeetingNote = (payload, companyId = 1) =>
  api.post(`${BASE}/meetings`, payload, { params: { companyId } })

export const updateMeetingNote = (id, payload, companyId = 1) =>
  api.put(`${BASE}/meetings/${id}`, payload, { params: { companyId } })

export const deleteMeetingNote = (id, companyId = 1) =>
  api.delete(`${BASE}/meetings/${id}`, { params: { companyId } })
