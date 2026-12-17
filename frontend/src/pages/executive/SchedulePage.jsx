import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getSchedules, createSchedule, parseSchedule, setScheduleStatus, setScheduleVisibility, deleteSchedule,
  getMeetingNotes, getMeetingNote, createMeetingNote, parseMeeting, deleteMeetingNote,
} from '../../api/scheduleApi'

/**
 * 일정 · 회의 관리. 대표 · 관리자 · 직원이 같이 쓴다.
 *
 * 12/16 대표 지시로 만들었다. 대표가 말한 내용과 회의 내용이 대화에만 남고
 * 대시보드에는 아무 흔적이 없어서, 언제까지 무엇을 하기로 했는지 추적이 안 됐다.
 * 일정마다 "근거"(그때 실제로 나온 말)를 같이 남겨 나중에 왜 이 일정이 생겼는지 알 수 있게 한다.
 *
 * 같은 날 12/16 추가 지시로 달력(월간 · 주간) 보기를 붙였다. 구글 캘린더처럼 쓰기 위한 것.
 * 보는 범위(from~to)는 달력이 펼쳐 놓은 칸에 맞춰 자동으로 정해진다.
 *
 * 공개 범위 (12/16 대표 결정):
 *   - 기본은 전사 공개. 민감한 건만 대표·관리자가 "비공개"로 돌린다.
 *   - 직원은 비공개 일정을 아예 못 본다. 위쪽 숫자 요약에도 안 잡힌다.
 *   - 고치고 지우는 것은 본인이 등록한 것만. 대표·관리자는 전부 가능.
 * 화면에서 버튼을 숨기는 것과 별개로 서버(ScheduleService.Viewer)에서도 막는다.
 *
 * 회사 PC 에이전트는 /api/agent/ingest/schedule 로 같은 표에 받아 적는다.
 */

const CATEGORIES = [
  { id: 'MEETING', label: '회의', cls: 'bg-sky-100 text-sky-700', dot: 'bg-sky-500' },
  { id: 'VISIT', label: '방문·출장', cls: 'bg-violet-100 text-violet-700', dot: 'bg-violet-500' },
  { id: 'CALL', label: '통화', cls: 'bg-teal-100 text-teal-700', dot: 'bg-teal-500' },
  { id: 'DEADLINE', label: '마감', cls: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500' },
  { id: 'SHIPPING', label: '발송·출고', cls: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  { id: 'REPORT', label: '보고', cls: 'bg-indigo-100 text-indigo-700', dot: 'bg-indigo-500' },
  { id: 'ETC', label: '기타', cls: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
]

const SOURCES = {
  CEO: { label: '대표 지시', cls: 'bg-slate-800 text-white' },
  MEETING: { label: '회의', cls: 'bg-slate-200 text-slate-700' },
  AGENT: { label: '에이전트', cls: 'bg-emerald-100 text-emerald-700' },
  MANUAL: { label: '직접 입력', cls: 'bg-slate-100 text-slate-500' },
}

const STATUS_LABEL = { PLANNED: '예정', DONE: '완료', HOLD: '보류', CANCELED: '취소' }
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function ymd(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function asDate(value) {
  return new Date(value + 'T00:00:00')
}

function shiftDays(base, days) {
  const d = asDate(base)
  d.setDate(d.getDate() + days)
  return ymd(d)
}

function shiftMonths(base, months) {
  const d = asDate(base)
  d.setDate(1)
  d.setMonth(d.getMonth() + months)
  return ymd(d)
}

function dateLabel(value) {
  if (!value) return ''
  try {
    const d = asDate(value)
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`
  } catch {
    return value
  }
}

function timeLabel(value) {
  if (!value) return '시간 미정'
  return String(value).slice(0, 5)
}

function categoryOf(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1]
}

function errorText(err, fallback) {
  return err?.response?.data?.message || fallback
}

/**
 * 한 줄 해석 전용 에러 문구.
 * 서버가 보내는 에러에는 늘 message 가 있다. 그게 없으면 서버까지 못 간 것이므로
 * "AI 가 해석 못 했다"로 뭉뚱그리지 않고 어디서 막혔는지 그대로 말해 준다.
 */
function parseErrorText(err) {
  const message = err?.response?.data?.message
  if (message) return message
  // 제한 시간을 넘긴 경우. 응답이 아예 없어서 status 가 없다.
  if (err?.code === 'ECONNABORTED') {
    return 'AI 가 제때 답하지 않았습니다. 다시 눌러 보시고, 또 멈추면 일정 추가로 직접 넣어 주세요.'
  }
  const status = err?.response?.status
  if (!status) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'
  if (status === 401) return '로그인이 풀렸습니다. 새로고침 후 다시 로그인해 주세요.'
  if (status === 404 || status === 405) {
    return '서버가 아직 이 기능을 모릅니다. 배포가 끝나지 않았을 수 있으니 몇 분 뒤 새로고침해 주세요.'
  }
  if (status >= 500) return `서버에 문제가 생겼습니다 (${status}). 관리자에게 알려 주세요.`
  return `요청이 거절됐습니다 (${status}).`
}

/** 월간 달력이 실제로 그리는 칸의 시작·끝. 앞뒤 달 날짜까지 포함한다. */
function monthGridRange(anchor) {
  const d = asDate(anchor)
  d.setDate(1)
  const leading = d.getDay()
  const start = shiftDays(ymd(d), -leading)
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  const weeks = Math.ceil((leading + daysInMonth) / 7)
  return { start, end: shiftDays(start, weeks * 7 - 1), weeks }
}

function weekGridRange(anchor) {
  const start = shiftDays(anchor, -asDate(anchor).getDay())
  return { start, end: shiftDays(start, 6), weeks: 1 }
}

const EMPTY_SCHEDULE = {
  scheduleDate: '', startTime: '', title: '', category: 'ETC',
  counterpart: '', owner: '', location: '', detail: '', sourceQuote: '', visibility: 'ALL',
}

const EMPTY_MEETING = {
  meetingDate: '', startTime: '', title: '', attendees: '',
  summary: '', content: '', decisions: '', visibility: 'ALL',
}

export default function SchedulePage({ displayName, username, role }) {
  const today = useMemo(() => ymd(new Date()), [])
  const privileged = role === 'EXECUTIVE' || role === 'MANAGER'
  const myName = displayName || username || ''

  const [tab, setTab] = useState('schedule')
  const [view, setView] = useState('month')
  const [anchor, setAnchor] = useState(today)
  const [listFrom, setListFrom] = useState(today)
  const [listTo, setListTo] = useState(shiftDays(today, 7))
  const [mineOnly, setMineOnly] = useState(false)
  const [selectedDay, setSelectedDay] = useState(today)

  const [entries, setEntries] = useState([])
  const [overdue, setOverdue] = useState([])
  const [summary, setSummary] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [openQuote, setOpenQuote] = useState(null)

  // 한 줄 입력 — AI 가 쪼갠 초안을 사람이 확인하고 등록한다. 바로 저장하지 않는다.
  const [quickText, setQuickText] = useState('')
  const [parsing, setParsing] = useState(false)
  const [drafts, setDrafts] = useState([])

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ ...EMPTY_SCHEDULE, scheduleDate: today })
  const [saving, setSaving] = useState(false)

  const [notes, setNotes] = useState([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [openNote, setOpenNote] = useState(null)
  const [noteDetail, setNoteDetail] = useState(null)
  // 회의록 장문 입력 — AI 가 회의록 1건 + 일정들로 쪼갠 것을 확인하고 등록한다.
  const [noteText, setNoteText] = useState('')
  const [noteParsing, setNoteParsing] = useState(false)
  const [noteDraft, setNoteDraft] = useState(null)
  const [noteDrafts, setNoteDrafts] = useState([])

  const [showNoteForm, setShowNoteForm] = useState(false)
  const [noteForm, setNoteForm] = useState({ ...EMPTY_MEETING, meetingDate: today })

  // 지금 화면이 보여 주는 기간. 달력은 칸에 맞추고, 목록은 버튼·날짜칸을 따른다.
  const grid = useMemo(() => {
    if (view === 'month') return monthGridRange(anchor)
    if (view === 'week') return weekGridRange(anchor)
    return { start: listFrom, end: listTo, weeks: 0 }
  }, [view, anchor, listFrom, listTo])

  // 내가 등록했거나, 내가 담당으로 적힌 일정
  const isMine = useCallback((entry) => (
    (!!username && entry.createdBy === username)
    || (!!myName && entry.owner === myName)
  ), [username, myName])

  // 서버가 한 번 더 막지만, 못 누를 버튼은 화면에서도 안 보이게 한다
  const canEdit = useCallback((entry) => (
    privileged || (!!username && entry.createdBy === username)
  ), [privileged, username])

  const loadSchedules = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await getSchedules(grid.start, grid.end)
      const data = res.data || {}
      setEntries(data.entries || [])
      setOverdue(data.overdue || [])
      setSummary(data.summary || {})
    } catch (err) {
      setError(errorText(err, '일정을 불러오지 못했습니다. 백엔드가 아직 배포되지 않았을 수 있습니다.'))
      setEntries([])
      setOverdue([])
    } finally {
      setLoading(false)
    }
  }, [grid.start, grid.end])

  const loadNotes = useCallback(async () => {
    setNotesLoading(true)
    try {
      const res = await getMeetingNotes()
      setNotes(res.data || [])
    } catch (err) {
      setError(errorText(err, '회의록을 불러오지 못했습니다.'))
      setNotes([])
    } finally {
      setNotesLoading(false)
    }
  }, [])

  useEffect(() => { loadSchedules() }, [loadSchedules])
  useEffect(() => { if (tab === 'meeting') loadNotes() }, [tab, loadNotes])

  function goToday() {
    setAnchor(today)
    setSelectedDay(today)
  }

  function step(direction) {
    setAnchor((prev) => (view === 'month'
      ? shiftMonths(prev, direction)
      : shiftDays(prev, direction * 7)))
  }

  function openFormOn(date) {
    setForm({ ...EMPTY_SCHEDULE, scheduleDate: date })
    setShowForm(true)
  }

  async function changeStatus(entry, status) {
    setBusyId(entry.id)
    try {
      await setScheduleStatus(entry.id, status)
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '상태를 바꾸지 못했습니다.'))
    } finally {
      setBusyId(null)
    }
  }

  async function toggleVisibility(entry) {
    const next = entry.visibility === 'EXEC' ? 'ALL' : 'EXEC'
    setBusyId(entry.id)
    try {
      await setScheduleVisibility(entry.id, next)
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '공개 범위를 바꾸지 못했습니다.'))
    } finally {
      setBusyId(null)
    }
  }

  async function removeEntry(entry) {
    if (!window.confirm(`"${entry.title}" 일정을 지울까요?`)) return
    setBusyId(entry.id)
    try {
      await deleteSchedule(entry.id)
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '일정을 지우지 못했습니다.'))
    } finally {
      setBusyId(null)
    }
  }

  /* ───────── 한 줄 입력 ───────── */

  async function runParse() {
    const text = quickText.trim()
    if (!text) { setError('일정 내용을 적어 주세요.'); return }
    setParsing(true)
    setError('')
    try {
      const { data } = await parseSchedule(text)
      const list = Array.isArray(data?.drafts) ? data.drafts : []
      if (list.length === 0) {
        setError('일정으로 읽어내지 못했습니다. 날짜와 할 일을 같이 적어 주세요.')
        return
      }
      // 등록 전까지는 화면에만 있다. 사람이 고칠 수 있게 그대로 담아 둔다.
      setDrafts(list.map((d, i) => ({ ...EMPTY_SCHEDULE, ...d, _key: `${Date.now()}-${i}` })))
    } catch (err) {
      setError(parseErrorText(err))
    } finally {
      setParsing(false)
    }
  }

  function editDraft(key, field, value) {
    setDrafts((list) => list.map((d) => (d._key === key ? { ...d, [field]: value } : d)))
  }

  function dropDraft(key) {
    setDrafts((list) => list.filter((d) => d._key !== key))
  }

  /** 확인한 초안을 실제로 저장한다. 여기서 처음으로 서버에 남는다. */
  async function confirmDrafts() {
    if (drafts.length === 0) return
    const bad = drafts.find((d) => !d.scheduleDate || !String(d.title).trim())
    if (bad) { setError('날짜와 제목이 빈 초안이 있습니다.'); return }
    setSaving(true)
    setError('')
    try {
      for (const draft of drafts) {
        const { _key, ...payload } = draft
        await createSchedule({ ...payload, source: 'MANUAL' })
      }
      setDrafts([])
      setQuickText('')
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '일정을 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  async function submitSchedule(event) {
    event.preventDefault()
    if (!form.title.trim()) { setError('일정 제목을 입력해 주세요.'); return }
    setSaving(true)
    setError('')
    try {
      await createSchedule({ ...form, source: 'MANUAL' })
      setForm({ ...EMPTY_SCHEDULE, scheduleDate: form.scheduleDate || today })
      setShowForm(false)
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '일정을 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  /* ───────── 회의록 장문 입력 ───────── */

  async function runNoteParse() {
    const text = noteText.trim()
    if (!text) { setError('회의 내용을 붙여 넣어 주세요.'); return }
    setNoteParsing(true)
    setError('')
    try {
      const { data } = await parseMeeting(text)
      if (!data?.note) { setError('회의록으로 읽어내지 못했습니다.'); return }
      setNoteDraft(data.note)
      const list = Array.isArray(data.drafts) ? data.drafts : []
      setNoteDrafts(list.map((d, i) => ({ ...EMPTY_SCHEDULE, ...d, _key: `${Date.now()}-${i}` })))
    } catch (err) {
      setError(parseErrorText(err))
    } finally {
      setNoteParsing(false)
    }
  }

  function editNoteDraft(field, value) {
    setNoteDraft((n) => (n ? { ...n, [field]: value } : n))
  }

  function editNoteSchedule(key, field, value) {
    setNoteDrafts((list) => list.map((d) => (d._key === key ? { ...d, [field]: value } : d)))
  }

  function clearNoteDraft() {
    setNoteDraft(null)
    setNoteDrafts([])
  }

  /**
   * 확인한 회의록과 일정을 저장한다.
   * 회의록을 먼저 만들고, 받은 id 로 일정들을 묶는다. 그래야 회의록을 펼쳤을 때
   * 그 회의에서 나온 일정이 같이 보인다.
   */
  async function confirmNoteDraft() {
    if (!noteDraft) return
    if (!String(noteDraft.title || '').trim()) { setError('회의 제목이 비었습니다.'); return }
    if (!noteDraft.meetingDate) { setError('회의 날짜가 비었습니다.'); return }
    const bad = noteDrafts.find((d) => !d.scheduleDate || !String(d.title).trim())
    if (bad) { setError('날짜나 제목이 빈 할 일이 있습니다.'); return }
    setSaving(true)
    setError('')
    try {
      const { data: saved } = await createMeetingNote({ ...noteDraft, source: 'MEETING' })
      for (const draft of noteDrafts) {
        const { _key, ...payload } = draft
        await createSchedule({ ...payload, source: 'MEETING', meetingNoteId: saved?.id })
      }
      clearNoteDraft()
      setNoteText('')
      await loadNotes()
      await loadSchedules()
    } catch (err) {
      setError(errorText(err, '회의록을 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  async function submitNote(event) {
    event.preventDefault()
    if (!noteForm.title.trim()) { setError('회의 제목을 입력해 주세요.'); return }
    setSaving(true)
    setError('')
    try {
      await createMeetingNote({ ...noteForm, source: 'MANUAL' })
      setNoteForm({ ...EMPTY_MEETING, meetingDate: today })
      setShowNoteForm(false)
      await loadNotes()
    } catch (err) {
      setError(errorText(err, '회의록을 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleNote(note) {
    if (openNote === note.id) { setOpenNote(null); setNoteDetail(null); return }
    setOpenNote(note.id)
    setNoteDetail(null)
    try {
      const res = await getMeetingNote(note.id)
      setNoteDetail(res.data || null)
    } catch (err) {
      setError(errorText(err, '회의록을 열지 못했습니다.'))
    }
  }

  async function removeNote(note) {
    if (!window.confirm(`"${note.title}" 회의록을 지울까요? 거기서 나온 일정은 남습니다.`)) return
    try {
      await deleteMeetingNote(note.id)
      setOpenNote(null)
      setNoteDetail(null)
      await loadNotes()
    } catch (err) {
      setError(errorText(err, '회의록을 지우지 못했습니다.'))
    }
  }

  const shown = useMemo(
    () => (mineOnly ? entries.filter(isMine) : entries),
    [entries, mineOnly, isMine],
  )

  const shownOverdue = useMemo(
    () => (mineOnly ? overdue.filter(isMine) : overdue),
    [overdue, mineOnly, isMine],
  )

  /** 날짜 -> 그 날 일정들 */
  const byDate = useMemo(() => {
    const map = new Map()
    shown.forEach((entry) => {
      const key = entry.scheduleDate
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(entry)
    })
    return map
  }, [shown])

  const grouped = useMemo(
    () => Array.from(byDate.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    [byDate],
  )

  /** 달력 칸에 들어갈 날짜들 */
  const gridDays = useMemo(() => {
    if (!grid.weeks) return []
    const days = []
    for (let i = 0; i < grid.weeks * 7; i += 1) days.push(shiftDays(grid.start, i))
    return days
  }, [grid.start, grid.weeks])

  const anchorMonth = useMemo(() => asDate(anchor).getMonth(), [anchor])

  const headingLabel = useMemo(() => {
    const d = asDate(anchor)
    if (view === 'month') return `${d.getFullYear()}년 ${d.getMonth() + 1}월`
    if (view === 'week') {
      const { start, end } = weekGridRange(anchor)
      return `${dateLabel(start)} ~ ${dateLabel(end)}`
    }
    return '목록'
  }, [anchor, view])

  function kpi(label, value, tone) {
    return (
      <div className={`rounded-xl border px-4 py-3 ${tone}`}>
        <div className="text-xs font-semibold opacity-70">{label}</div>
        <div className="mt-1 text-2xl font-bold">{value ?? 0}</div>
      </div>
    )
  }

  /** 달력 칸 안의 작은 막대 하나 */
  function chip(entry) {
    const cat = categoryOf(entry.category)
    const done = entry.status === 'DONE'
    return (
      <button
        key={entry.id}
        type="button"
        title={`${timeLabel(entry.startTime)} ${entry.title}`}
        onClick={(e) => { e.stopPropagation(); setSelectedDay(entry.scheduleDate) }}
        className={`flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[11px] ${cat.cls} ${done ? 'opacity-50 line-through' : ''}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cat.dot}`} />
        {entry.startTime && <span className="shrink-0 font-bold">{timeLabel(entry.startTime)}</span>}
        <span className="truncate">{entry.title}</span>
      </button>
    )
  }

  function dayCell(date) {
    const d = asDate(date)
    const items = byDate.get(date) || []
    const isToday = date === today
    const isSelected = date === selectedDay
    const otherMonth = view === 'month' && d.getMonth() !== anchorMonth
    const weekday = d.getDay()
    const extra = items.length - 3
    return (
      <div
        key={date}
        onClick={() => setSelectedDay(date)}
        onDoubleClick={() => openFormOn(date)}
        className={`min-h-[62px] cursor-pointer border-b border-r border-slate-200 p-1 transition-colors sm:min-h-[104px] sm:p-1.5
          ${otherMonth ? 'bg-slate-50/60' : 'bg-white'}
          ${isSelected ? 'ring-2 ring-inset ring-sky-400' : 'hover:bg-sky-50/40'}`}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold
            ${isToday ? 'bg-sky-600 text-white' : otherMonth ? 'text-slate-300' : weekday === 0 ? 'text-rose-500' : weekday === 6 ? 'text-sky-600' : 'text-slate-600'}`}>
            {d.getDate()}
          </span>
          {items.length > 0 && (
            <span className="hidden text-[10px] font-bold text-slate-400 sm:inline">{items.length}</span>
          )}
        </div>

        {/* 휴대폰: 칸이 좁아 글씨가 안 들어간다. 점만 찍고 자세한 것은 아래 칸에서 본다. */}
        <div className="flex flex-wrap gap-0.5 sm:hidden">
          {items.slice(0, 6).map((entry) => (
            <span key={entry.id}
              className={`h-1.5 w-1.5 rounded-full ${categoryOf(entry.category).dot} ${entry.status === 'DONE' ? 'opacity-40' : ''}`} />
          ))}
          {items.length > 6 && <span className="text-[9px] font-bold text-slate-400">+</span>}
        </div>

        {/* 큰 화면: 제목까지 보여 준다 */}
        <div className="hidden space-y-0.5 sm:block">
          {items.slice(0, 3).map(chip)}
          {extra > 0 && (
            <div className="px-1 text-[10px] font-bold text-slate-400">+{extra}건 더</div>
          )}
        </div>
      </div>
    )
  }

  function entryRow(entry) {
    const cat = categoryOf(entry.category)
    const src = SOURCES[entry.source] || SOURCES.MANUAL
    const done = entry.status === 'DONE'
    const dropped = entry.status === 'CANCELED'
    const editable = canEdit(entry)
    const hidden = entry.visibility === 'EXEC'
    const meta = [
      entry.counterpart && `상대: ${entry.counterpart}`,
      entry.owner && `담당: ${entry.owner}`,
      entry.location && `장소: ${entry.location}`,
      entry.createdByName && `등록: ${entry.createdByName}`,
    ].filter(Boolean).join('  ·  ')
    return (
      <div
        key={entry.id}
        className={`rounded-xl border px-4 py-3 ${done ? 'border-emerald-200 bg-emerald-50/50' : dropped ? 'border-slate-200 bg-slate-50 opacity-60' : hidden ? 'border-slate-400 bg-slate-50' : 'border-slate-200 bg-white'}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-14 shrink-0 text-sm font-bold text-slate-700">{timeLabel(entry.startTime)}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${cat.cls}`}>{cat.label}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${src.cls}`}>{src.label}</span>
          {hidden && (
            <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white">비공개</span>
          )}
          {entry.status !== 'PLANNED' && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
              {STATUS_LABEL[entry.status]}
            </span>
          )}
          <span className={`flex-1 text-sm font-semibold ${done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
            {entry.title}
          </span>
        </div>

        {meta && <div className="mt-1 pl-0 text-xs text-slate-500 sm:pl-16">{meta}</div>}

        {entry.detail && (
          <div className="mt-1 whitespace-pre-wrap pl-0 text-xs text-slate-600 sm:pl-16">{entry.detail}</div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-0 text-xs font-bold sm:pl-16">
          {editable && entry.status !== 'DONE' && (
            <button type="button" className="text-emerald-600 hover:text-emerald-700" disabled={busyId === entry.id}
              onClick={() => changeStatus(entry, 'DONE')}>완료</button>
          )}
          {editable && entry.status === 'DONE' && (
            <button type="button" className="text-slate-500 hover:text-slate-700" disabled={busyId === entry.id}
              onClick={() => changeStatus(entry, 'PLANNED')}>되돌리기</button>
          )}
          {editable && entry.status !== 'HOLD' && entry.status !== 'DONE' && (
            <button type="button" className="text-amber-600 hover:text-amber-700" disabled={busyId === entry.id}
              onClick={() => changeStatus(entry, 'HOLD')}>보류</button>
          )}
          {editable && entry.status !== 'CANCELED' && (
            <button type="button" className="text-slate-400 hover:text-slate-600" disabled={busyId === entry.id}
              onClick={() => changeStatus(entry, 'CANCELED')}>취소</button>
          )}
          {entry.sourceQuote && (
            <button type="button" className="text-sky-600 hover:text-sky-700"
              onClick={() => setOpenQuote(openQuote === entry.id ? null : entry.id)}>
              {openQuote === entry.id ? '근거 닫기' : '근거 보기'}
            </button>
          )}
          {!editable && <span className="text-slate-300">보기 전용</span>}
          {privileged && (
            <button type="button" className="ml-auto text-slate-500 hover:text-slate-700" disabled={busyId === entry.id}
              onClick={() => toggleVisibility(entry)}>
              {hidden ? '전사 공개로' : '비공개로'}
            </button>
          )}
          {editable && (
            <button type="button" className={`${privileged ? '' : 'ml-auto '}text-rose-400 hover:text-rose-600`}
              disabled={busyId === entry.id} onClick={() => removeEntry(entry)}>삭제</button>
          )}
        </div>

        {openQuote === entry.id && entry.sourceQuote && (
          <div className="mt-2 ml-0 rounded-lg sm:ml-16 border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-xs italic text-slate-600">
            {entry.sourceQuote}
          </div>
        )}
      </div>
    )
  }

  function field(label, node) {
    return (
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        {node}
      </label>
    )
  }

  const inputCls = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-400 focus:outline-none'
  const selectedItems = byDate.get(selectedDay) || []

  /** 한 줄 입력칸 + AI 가 쪼갠 초안 확인. 등록을 눌러야 저장된다. */
  function quickBar() {
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="material-symbols-outlined hidden text-sky-600 sm:block">bolt</span>
          <input
            className="w-full rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            placeholder="한 줄로 적어 보세요. 예: 내일 오후 2시 도울 공장 방문"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !parsing) { e.preventDefault(); runParse() } }} />
          <button type="button" onClick={runParse} disabled={parsing}
            className="shrink-0 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
            {parsing ? '읽는 중…' : '읽어 주기'}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          {parsing
            ? 'AI 가 읽고 있습니다. 처음 누르면 1분 가까이 걸릴 수 있습니다. 그대로 두세요.'
            : '회의 내용을 통째로 붙여 넣어도 됩니다. 쪼갠 결과를 보여 드리고, 등록을 눌러야 저장됩니다.'}
        </p>

        {drafts.length > 0 && (
          <div className="mt-3 space-y-2">
            <div className="text-xs font-bold text-slate-700">
              이렇게 읽었습니다. 맞는지 보시고 고칠 곳은 고쳐 주세요. ({drafts.length}건)
            </div>
            {drafts.map((draft) => (
              <div key={draft._key} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12">
                <input type="date" className={`${inputCls} sm:col-span-3`} value={draft.scheduleDate}
                  onChange={(e) => editDraft(draft._key, 'scheduleDate', e.target.value)} />
                <input type="time" className={`${inputCls} sm:col-span-2`} value={draft.startTime || ''}
                  onChange={(e) => editDraft(draft._key, 'startTime', e.target.value)} />
                <select className={`${inputCls} sm:col-span-2`} value={draft.category}
                  onChange={(e) => editDraft(draft._key, 'category', e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <input className={`${inputCls} sm:col-span-4`} value={draft.title}
                  onChange={(e) => editDraft(draft._key, 'title', e.target.value)} placeholder="제목" />
                <button type="button" onClick={() => dropDraft(draft._key)}
                  className="rounded-lg bg-slate-100 px-2 py-2 text-xs font-bold text-slate-500 hover:bg-slate-200 sm:col-span-1">
                  빼기
                </button>
                {(draft.detail || draft.counterpart || draft.location) && (
                  <div className="text-[11px] text-slate-500 sm:col-span-12">
                    {draft.counterpart && <span className="mr-2">상대: {draft.counterpart}</span>}
                    {draft.location && <span className="mr-2">장소: {draft.location}</span>}
                    {draft.detail && <span>{draft.detail}</span>}
                  </div>
                )}
              </div>
            ))}
            <div className="flex items-center gap-2">
              <button type="button" onClick={confirmDrafts} disabled={saving}
                className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                {saving ? '저장 중…' : `${drafts.length}건 등록`}
              </button>
              <button type="button" onClick={() => setDrafts([])}
                className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                취소
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  /** 회의록 장문 입력칸 + 쪼갠 결과 확인. 등록을 눌러야 저장된다. */
  function noteQuickBar() {
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 sm:p-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="material-symbols-outlined text-sky-600">auto_awesome</span>
          <span className="text-sm font-bold text-slate-700">회의 내용 붙여 넣기</span>
        </div>
        <textarea
          className="w-full rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          rows={5}
          placeholder={'회의한 내용이나 받은 메일을 그대로 붙여 넣으세요.\n날짜·제목·참석자·결정사항으로 정리하고, 안에 있는 할 일은 날짜별 일정으로 쪼개 드립니다.'}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)} />
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={runNoteParse} disabled={noteParsing}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
            {noteParsing ? '읽는 중…' : '정리해 주기'}
          </button>
          <span className="text-[11px] text-slate-500">
            {noteParsing
              ? 'AI 가 읽고 있습니다. 긴 글은 30초 넘게 걸릴 수 있습니다. 그대로 두세요.'
              : '등록을 눌러야 저장됩니다. 그 전에는 아무것도 안 들어갑니다.'}
          </span>
        </div>

        {noteDraft && (
          <div className="mt-3 space-y-3">
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12">
              <div className="text-xs font-bold text-slate-700 sm:col-span-12">회의록</div>
              <input type="date" className={`${inputCls} sm:col-span-3`} value={noteDraft.meetingDate || ''}
                onChange={(e) => editNoteDraft('meetingDate', e.target.value)} />
              <input type="time" className={`${inputCls} sm:col-span-2`} value={noteDraft.startTime || ''}
                onChange={(e) => editNoteDraft('startTime', e.target.value)} />
              <input className={`${inputCls} sm:col-span-7`} value={noteDraft.title || ''}
                onChange={(e) => editNoteDraft('title', e.target.value)} placeholder="회의 제목" />
              <input className={`${inputCls} sm:col-span-12`} value={noteDraft.attendees || ''}
                onChange={(e) => editNoteDraft('attendees', e.target.value)} placeholder="참석자" />
              <textarea className={`${inputCls} sm:col-span-12`} rows={2} value={noteDraft.summary || ''}
                onChange={(e) => editNoteDraft('summary', e.target.value)} placeholder="요약" />
              <textarea className={`${inputCls} sm:col-span-12`} rows={6} value={noteDraft.content || ''}
                onChange={(e) => editNoteDraft('content', e.target.value)} placeholder="본문" />
              <textarea className={`${inputCls} sm:col-span-12`} rows={2} value={noteDraft.decisions || ''}
                onChange={(e) => editNoteDraft('decisions', e.target.value)} placeholder="결정사항" />
            </div>

            {noteDrafts.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  이 회의에서 나온 할 일 {noteDrafts.length}건. 등록하면 위 회의록에 묶입니다.
                </div>
                {noteDrafts.map((draft) => (
                  <div key={draft._key} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12">
                    <input type="date" className={`${inputCls} sm:col-span-3`} value={draft.scheduleDate}
                      onChange={(e) => editNoteSchedule(draft._key, 'scheduleDate', e.target.value)} />
                    <input type="time" className={`${inputCls} sm:col-span-2`} value={draft.startTime || ''}
                      onChange={(e) => editNoteSchedule(draft._key, 'startTime', e.target.value)} />
                    <select className={`${inputCls} sm:col-span-2`} value={draft.category}
                      onChange={(e) => editNoteSchedule(draft._key, 'category', e.target.value)}>
                      {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <input className={`${inputCls} sm:col-span-4`} value={draft.title}
                      onChange={(e) => editNoteSchedule(draft._key, 'title', e.target.value)} placeholder="할 일" />
                    <button type="button"
                      onClick={() => setNoteDrafts((list) => list.filter((d) => d._key !== draft._key))}
                      className="rounded-lg bg-slate-100 px-2 py-2 text-xs font-bold text-slate-500 hover:bg-slate-200 sm:col-span-1">
                      빼기
                    </button>
                    {(draft.detail || draft.counterpart) && (
                      <div className="text-[11px] text-slate-500 sm:col-span-12">
                        {draft.counterpart && <span className="mr-2">상대: {draft.counterpart}</span>}
                        {draft.detail && <span>{draft.detail}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button type="button" onClick={confirmNoteDraft} disabled={saving}
                className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                {saving ? '저장 중…' : `회의록 + 일정 ${noteDrafts.length}건 등록`}
              </button>
              <button type="button" onClick={clearNoteDraft}
                className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                취소
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  function scheduleForm() {
    return (
      <form onSubmit={submitSchedule} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        {field('날짜', <input type="date" className={inputCls} value={form.scheduleDate}
          onChange={(e) => setForm({ ...form, scheduleDate: e.target.value })} />)}
        {field('시간', <input type="time" className={inputCls} value={form.startTime}
          onChange={(e) => setForm({ ...form, startTime: e.target.value })} />)}
        {field('구분', (
          <select className={inputCls} value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        ))}
        {field('담당', <input className={inputCls} value={form.owner} placeholder={myName || '담당자 이름'}
          onChange={(e) => setForm({ ...form, owner: e.target.value })} />)}
        <div className="md:col-span-2">
          {field('제목', <input className={inputCls + ' w-full'} value={form.title} placeholder="무엇을 하는 일정인지"
            onChange={(e) => setForm({ ...form, title: e.target.value })} />)}
        </div>
        {field('상대처', <input className={inputCls} value={form.counterpart} placeholder="업체명"
          onChange={(e) => setForm({ ...form, counterpart: e.target.value })} />)}
        {field('장소', <input className={inputCls} value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })} />)}
        <div className="md:col-span-2">
          {field('내용', <textarea rows={3} className={inputCls + ' w-full'} value={form.detail}
            onChange={(e) => setForm({ ...form, detail: e.target.value })} />)}
        </div>
        <div className="md:col-span-2">
          {field('근거 (그때 나온 말)', <textarea rows={3} className={inputCls + ' w-full'} value={form.sourceQuote}
            placeholder="나중에 왜 이 일정이 생겼는지 알 수 있게 남겨 둡니다"
            onChange={(e) => setForm({ ...form, sourceQuote: e.target.value })} />)}
        </div>
        {privileged && (
          <div className="md:col-span-4">
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={form.visibility === 'EXEC'}
                onChange={(e) => setForm({ ...form, visibility: e.target.checked ? 'EXEC' : 'ALL' })} />
              비공개 (대표 · 관리자만 보임)
            </label>
          </div>
        )}
        <div className="md:col-span-4 flex justify-end gap-2">
          <button type="button" onClick={() => setShowForm(false)}
            className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-600">닫기</button>
          <button type="submit" disabled={saving}
            className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">일정 · 회의 관리</h1>
          <p className="mt-1 text-sm text-slate-500">
            {privileged
              ? '대표 지시와 회의에서 나온 일정을 근거와 함께 남깁니다. 민감한 건은 "비공개로"를 눌러 직원에게 숨길 수 있습니다.'
              : '회사 일정을 함께 봅니다. 내 일정은 직접 등록하고 완료 처리할 수 있습니다.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setTab('schedule')}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === 'schedule' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>일정</button>
          <button type="button" onClick={() => setTab('meeting')}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === 'meeting' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>회의록</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpi('오늘 예정', summary.todayPlanned, 'border-sky-200 bg-sky-50 text-sky-800')}
        {kpi('오늘 완료', summary.todayDone, 'border-emerald-200 bg-emerald-50 text-emerald-800')}
        {kpi('기한 지남', summary.overdue, 'border-rose-200 bg-rose-50 text-rose-800')}
        {kpi('앞으로 7일', summary.next7days, 'border-slate-200 bg-white text-slate-700')}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {tab === 'schedule' && (
        <>
          {/* 달력 머리줄: 이동 · 보기 전환 · 추가 */}
          <div className="flex flex-wrap items-center gap-2">
            {view !== 'list' && (
              <>
                <button type="button" onClick={() => step(-1)}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-600 hover:bg-slate-200">◀</button>
                <button type="button" onClick={goToday}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200">오늘</button>
                <button type="button" onClick={() => step(1)}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-600 hover:bg-slate-200">▶</button>
                <span className="ml-1 text-base font-bold text-slate-800">{headingLabel}</span>
              </>
            )}

            {view === 'list' && (
              <>
                <input type="date" value={listFrom} className={inputCls + ' py-1 text-xs'}
                  onChange={(e) => setListFrom(e.target.value)} />
                <span className="text-xs text-slate-400">~</span>
                <input type="date" value={listTo} className={inputCls + ' py-1 text-xs'}
                  onChange={(e) => setListTo(e.target.value)} />
              </>
            )}

            <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
              <button type="button" onClick={() => setMineOnly((v) => !v)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${mineOnly ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                내 일정만
              </button>
              <div className="flex overflow-hidden rounded-lg border border-slate-200">
                {[['month', '월'], ['week', '주'], ['list', '목록']].map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setView(key)}
                    className={`px-3 py-1.5 text-xs font-bold ${view === key ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => openFormOn(selectedDay || today)}
                className="ml-auto shrink-0 rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white sm:ml-0">일정 추가</button>
            </div>
          </div>

          {quickBar()}

          {showForm && scheduleForm()}

          {shownOverdue.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
              <div className="text-sm font-bold text-rose-700">기한이 지났는데 아직 안 끝난 일정 {shownOverdue.length}건</div>
              <div className="mt-3 space-y-2">{shownOverdue.map(entryRow)}</div>
            </div>
          )}

          {loading && (
            <div className="py-10 text-center text-sm text-slate-400">불러오는 중...</div>
          )}

          {/* 달력 격자 */}
          {!loading && view !== 'list' && (
            <div className="overflow-hidden rounded-xl border-l border-t border-slate-200">
              <div className="grid grid-cols-7 border-b border-r border-slate-200 bg-slate-50">
                {WEEKDAYS.map((w, i) => (
                  <div key={w}
                    className={`py-2 text-center text-xs font-bold ${i === 0 ? 'text-rose-500' : i === 6 ? 'text-sky-600' : 'text-slate-500'}`}>
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {gridDays.map(dayCell)}
              </div>
            </div>
          )}

          {/* 고른 날의 자세한 목록 */}
          {!loading && view !== 'list' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-800">{dateLabel(selectedDay)}</span>
                {selectedDay === today && (
                  <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">오늘</span>
                )}
                <span className="text-xs text-slate-400">{selectedItems.length}건</span>
                <button type="button" onClick={() => openFormOn(selectedDay)}
                  className="ml-auto text-xs font-bold text-sky-600 hover:text-sky-700">이 날에 일정 추가</button>
              </div>
              {selectedItems.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-400">
                  이 날은 일정이 없습니다. 달력 칸을 두 번 누르면 그 날짜로 바로 등록됩니다.
                </div>
              ) : (
                <div className="space-y-2">{selectedItems.map(entryRow)}</div>
              )}
            </div>
          )}

          {/* 목록 보기 */}
          {!loading && view === 'list' && (
            grouped.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">
                {mineOnly ? '이 기간에 내 일정이 없습니다.' : '이 기간에 등록된 일정이 없습니다.'}
              </div>
            ) : (
              <div className="space-y-5">
                {grouped.map(([date, items]) => (
                  <div key={date}>
                    <div className="mb-2 flex items-center gap-2">
                      <span className={`text-sm font-bold ${date === today ? 'text-sky-600' : 'text-slate-700'}`}>
                        {dateLabel(date)}
                      </span>
                      {date === today && <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">오늘</span>}
                      <span className="text-xs text-slate-400">{items.length}건</span>
                    </div>
                    <div className="space-y-2">{items.map(entryRow)}</div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* 구분 색 안내 */}
          {view !== 'list' && (
            <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] text-slate-500">
              {CATEGORIES.map((c) => (
                <span key={c.id} className="flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${c.dot}`} />
                  {c.label}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'meeting' && (
        <>
          {noteQuickBar()}

          <div className="flex justify-end">
            <button type="button" onClick={() => setShowNoteForm((v) => !v)}
              className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white">
              {showNoteForm ? '닫기' : '직접 쓰기'}
            </button>
          </div>

          {showNoteForm && (
            <form onSubmit={submitNote} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
              {field('날짜', <input type="date" className={inputCls} value={noteForm.meetingDate}
                onChange={(e) => setNoteForm({ ...noteForm, meetingDate: e.target.value })} />)}
              {field('시간', <input type="time" className={inputCls} value={noteForm.startTime}
                onChange={(e) => setNoteForm({ ...noteForm, startTime: e.target.value })} />)}
              <div className="md:col-span-2">
                {field('제목', <input className={inputCls + ' w-full'} value={noteForm.title}
                  onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })} />)}
              </div>
              <div className="md:col-span-4">
                {field('참석자', <input className={inputCls + ' w-full'} value={noteForm.attendees}
                  placeholder="쉼표로 구분" onChange={(e) => setNoteForm({ ...noteForm, attendees: e.target.value })} />)}
              </div>
              <div className="md:col-span-4">
                {field('요약', <textarea rows={2} className={inputCls + ' w-full'} value={noteForm.summary}
                  onChange={(e) => setNoteForm({ ...noteForm, summary: e.target.value })} />)}
              </div>
              <div className="md:col-span-4">
                {field('내용 (나온 말 그대로)', <textarea rows={6} className={inputCls + ' w-full'} value={noteForm.content}
                  onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })} />)}
              </div>
              <div className="md:col-span-4">
                {field('결정 사항', <textarea rows={3} className={inputCls + ' w-full'} value={noteForm.decisions}
                  onChange={(e) => setNoteForm({ ...noteForm, decisions: e.target.value })} />)}
              </div>
              {privileged && (
                <div className="md:col-span-4">
                  <label className="flex items-center gap-2 text-sm text-slate-600">
                    <input type="checkbox" checked={noteForm.visibility === 'EXEC'}
                      onChange={(e) => setNoteForm({ ...noteForm, visibility: e.target.checked ? 'EXEC' : 'ALL' })} />
                    비공개 (대표 · 관리자만 보임)
                  </label>
                </div>
              )}
              <div className="md:col-span-4 flex justify-end">
                <button type="submit" disabled={saving}
                  className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {saving ? '저장 중...' : '저장'}
                </button>
              </div>
            </form>
          )}

          {notesLoading ? (
            <div className="py-10 text-center text-sm text-slate-400">불러오는 중...</div>
          ) : notes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">
              아직 회의록이 없습니다.
            </div>
          ) : (
            <div className="space-y-2">
              {notes.map((note) => (
                <div key={note.id} className="rounded-xl border border-slate-200 bg-white">
                  <button type="button" onClick={() => toggleNote(note)}
                    className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left">
                    <span className="text-xs font-bold text-slate-500">{dateLabel(note.meetingDate)}</span>
                    {note.startTime && <span className="text-xs text-slate-400">{timeLabel(note.startTime)}</span>}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${(SOURCES[note.source] || SOURCES.MANUAL).cls}`}>
                      {(SOURCES[note.source] || SOURCES.MANUAL).label}
                    </span>
                    {note.visibility === 'EXEC' && (
                      <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white">비공개</span>
                    )}
                    <span className="flex-1 text-sm font-semibold text-slate-800">{note.title}</span>
                    <span className="text-xs text-slate-400">{openNote === note.id ? '접기' : '펼치기'}</span>
                  </button>

                  {openNote === note.id && (
                    <div className="border-t border-slate-100 px-4 py-4 text-sm">
                      {note.attendees && (
                        <div className="mb-3 text-xs text-slate-500">참석: {note.attendees}</div>
                      )}
                      {note.summary && (
                        <div className="mb-3">
                          <div className="mb-1 text-xs font-bold text-slate-500">요약</div>
                          <div className="whitespace-pre-wrap text-slate-700">{note.summary}</div>
                        </div>
                      )}
                      {note.content && (
                        <div className="mb-3">
                          <div className="mb-1 text-xs font-bold text-slate-500">내용</div>
                          <div className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{note.content}</div>
                        </div>
                      )}
                      {note.decisions && (
                        <div className="mb-3">
                          <div className="mb-1 text-xs font-bold text-slate-500">결정 사항</div>
                          <div className="whitespace-pre-wrap rounded-lg border-l-4 border-sky-400 bg-sky-50 px-3 py-2 text-slate-700">{note.decisions}</div>
                        </div>
                      )}
                      <div className="mb-2 text-xs font-bold text-slate-500">
                        이 회의에서 나온 일정 {noteDetail?.schedules?.length ?? 0}건
                      </div>
                      <div className="space-y-2">
                        {(noteDetail?.schedules || []).map(entryRow)}
                      </div>
                      {(privileged || (!!username && note.createdBy === username)) && (
                        <div className="mt-3 flex justify-end">
                          <button type="button" onClick={() => removeNote(note)}
                            className="text-xs font-bold text-rose-400 hover:text-rose-600">회의록 삭제</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
