import { useCallback, useEffect, useMemo, useState } from 'react'
import PartnerPortal from './PartnerPortal'
import {
  addCommission, createPartner, deleteCommission, getCommissions, getPartnerOrders, getPartners,
  getPartnerSummary, getPayouts, getRateChanges, partnerLink, previewPortal, regenerateToken, setCommissionStatus,
  setPayoutStatus, syncPartner, updatePartner,
} from '../../api/groupBuyPartnerApi'

const won = (v) => `${Number(v || 0).toLocaleString('ko-KR')}원`
const stamp = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '아직 없음')
const day = (v) => (v ? String(v).slice(0, 10) : '-')
const BUCKETS = { CONFIRMED: '구매확정', PENDING: '확정 대기', CANCELLED: '취소·반품' }

/** 수수료율은 돈과 직결되므로 대표·관리자만 바꾼다. 서버에서도 같은 기준으로 막는다. */
const canEditRate = (role) => role === 'EXECUTIVE' || role === 'MANAGER'

const isoDay = (d) => {
  const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return t.toISOString().slice(0, 10)
}
const today = () => isoDay(new Date())
const daysAgo = (n) => isoDay(new Date(Date.now() - n * 86400000))
const CHANNELS = ['인스타그램', '유튜브', '블로그', '카페', '기타']
const TABS = [['partners', '파트너 · 적립'], ['payouts', '입금 요청']]

const card = 'rounded-2xl border border-slate-200 bg-white'
const btn = 'rounded-xl px-3 py-2 text-xs font-black'
const field = 'w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900'

export default function GroupBuyPartnerPage({ role = 'EMPLOYEE' }) {
  const [tab, setTab] = useState('partners')
  const [partners, setPartners] = useState([])
  const [payouts, setPayouts] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [commissions, setCommissions] = useState([])
  const [preview, setPreview] = useState(null)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)

  const selected = useMemo(() => partners.find((p) => p.id === selectedId) || null, [partners, selectedId])

  const loadPartners = useCallback(async () => {
    try { setPartners(await getPartners()) } catch { setMessage('파트너 목록을 불러오지 못했습니다.') }
    finally { setLoading(false) }
  }, [])

  const loadPayouts = useCallback(async () => {
    try { setPayouts(await getPayouts()) } catch { setMessage('입금 요청을 불러오지 못했습니다.') }
  }, [])

  useEffect(() => { loadPartners(); loadPayouts() }, [loadPartners, loadPayouts])

  useEffect(() => {
    if (!selectedId) { setCommissions([]); return }
    getCommissions(selectedId).then(setCommissions).catch(() => setCommissions([]))
  }, [selectedId])

  const refreshSelected = async () => {
    await loadPartners()
    if (selectedId) setCommissions(await getCommissions(selectedId))
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-black text-slate-950">공구 파트너 정산</h1>
        <p className="mt-1 text-sm font-bold text-slate-500">
          인플루언서 한 명 단위로 적립금을 쌓고, 전용 링크에서 받은 입금 요청을 처리합니다.
        </p>
      </header>

      {message ? (
        <p className="rounded-2xl bg-amber-50 px-5 py-3 text-sm font-bold text-amber-900">{message}</p>
      ) : null}

      <nav className="flex gap-2">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`${btn} ${tab === id ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-600'}`}
          >
            {label}
            {id === 'payouts' && payouts.some((p) => p.status === 'REQUESTED')
              ? ` · ${payouts.filter((p) => p.status === 'REQUESTED').length}`
              : ''}
          </button>
        ))}
      </nav>

      {tab === 'partners' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
          <PartnerList
            partners={partners}
            loading={loading}
            selectedId={selectedId}
            onSelect={(id) => { setSelectedId(id); setPreview(null) }}
            onCreated={async () => { await loadPartners(); setMessage('파트너를 등록했습니다.') }}
          />
          {selected ? (
            <PartnerDetail
              partner={selected}
              commissions={commissions}
              preview={preview}
              onPreview={async () => {
                try { setPreview(await previewPortal(selected.id)) }
                catch { setMessage('미리보기를 불러오지 못했습니다.') }
              }}
              onClosePreview={() => setPreview(null)}
              role={role}
              onChanged={refreshSelected}
              onMessage={setMessage}
            />
          ) : (
            <SummaryPanel onPick={setSelectedId} />
          )}
        </div>
      ) : (
        <PayoutList payouts={payouts} onChanged={async () => { await loadPayouts(); await loadPartners() }} onMessage={setMessage} />
      )}
    </div>
  )
}

function PartnerList({ partners, loading, selectedId, onSelect, onCreated }) {
  const [open, setOpen] = useState(false)
  const blank = { name: '', channel: '인스타그램', contact: '', commissionRate: 15, matchKeyword: '' }
  const [form, setForm] = useState(blank)
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (!form.name.trim() || saving) return
    setSaving(true)
    try {
      await createPartner(form)
      setForm(blank)
      setOpen(false)
      await onCreated()
    } finally { setSaving(false) }
  }

  return (
    <section className={`${card} p-4`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-black text-slate-950">파트너 {partners.length}명</h2>
        <button type="button" onClick={() => setOpen((v) => !v)} className={`${btn} bg-slate-900 text-white`}>
          {open ? '닫기' : '추가'}
        </button>
      </div>

      {/* 파트너를 고른 뒤에도 전체 매출 화면으로 돌아올 수 있어야 한다. */}
      <button
        type="button"
        onClick={() => onSelect(null)}
        className={`mb-3 w-full rounded-xl border px-3 py-2.5 text-left text-xs font-black transition-colors ${
          selectedId === null
            ? 'border-slate-900 bg-slate-900 text-white'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        전체 매출 현황
      </button>

      {open ? (
        <form onSubmit={submit} className="mb-4 space-y-2 rounded-xl bg-slate-50 p-3">
          <input className={field} placeholder="이름 · 채널명" value={form.name}
                 onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className={field} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
            {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input className={field} placeholder="연락 수단 (이메일 등)" value={form.contact}
                 onChange={(e) => setForm({ ...form, contact: e.target.value })} />
          <label className="block text-xs font-bold text-slate-500">
            수수료율 (%)
            <input type="number" min="0" max="100" step="0.1" className={`${field} mt-1`} value={form.commissionRate}
                   onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} />
          </label>
          <label className="block text-xs font-bold text-slate-500">
            매칭 키워드 (판매 자동 집계)
            <input className={`${field} mt-1`} placeholder="예: 쩝쩝박사 먹부림" value={form.matchKeyword}
                   onChange={(e) => setForm({ ...form, matchKeyword: e.target.value })} />
            <span className="mt-1 block font-bold text-slate-400">
              상품명에 들어가는 판매자 이름입니다. 비워 두면 직접 입력만 쓰입니다.
            </span>
          </label>
          <button type="submit" disabled={saving} className={`${btn} w-full bg-emerald-600 text-white disabled:opacity-50`}>
            {saving ? '등록 중…' : '등록'}
          </button>
        </form>
      ) : null}

      {loading ? (
        <p className="py-8 text-center text-sm font-bold text-slate-400">불러오는 중…</p>
      ) : partners.length === 0 ? (
        <p className="py-8 text-center text-sm font-bold text-slate-400">등록된 파트너가 없습니다.</p>
      ) : (
        <ul className="space-y-2">
          {partners.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelect(p.id)}
                className={`w-full rounded-xl border px-3 py-3 text-left ${
                  selectedId === p.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-black text-slate-950">{p.name}</p>
                  {Number(p.requested_count) > 0 ? (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-black text-sky-700">요청</span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs font-bold text-slate-500">{p.channel || '-'} · 수수료 {p.commission_rate}%</p>
                <p className="mt-1 text-xs font-bold text-slate-600">
                  확정 <span className="text-emerald-700">{won(p.confirmed_amount)}</span>
                  <span className="text-slate-400"> · 대기 {won(p.pending_amount)}</span>
                </p>
                {!p.token_enabled ? <p className="mt-1 text-[11px] font-black text-rose-600">링크 꺼짐</p> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function PartnerDetail({ partner, commissions, preview, onPreview, onClosePreview, role, onChanged, onMessage }) {
  const link = partnerLink(partner.access_token)

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); onMessage('링크를 복사했습니다.') }
    catch { onMessage('복사에 실패했습니다. 주소를 직접 선택해 복사해 주세요.') }
  }

  const regenerate = async () => {
    if (!window.confirm('새 링크를 발급하면 지금 링크는 즉시 막힙니다. 진행할까요?')) return
    await regenerateToken(partner.id)
    await onChanged()
    onMessage('새 링크를 발급했습니다. 파트너에게 다시 전달해 주세요.')
  }

  const toggle = async () => {
    await updatePartner(partner.id, { tokenEnabled: !partner.token_enabled })
    await onChanged()
    onMessage(partner.token_enabled ? '링크를 껐습니다.' : '링크를 켰습니다.')
  }

  return (
    <section className="space-y-4">
      <div className={`${card} p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{partner.name}</h2>
            <p className="mt-0.5 text-xs font-bold text-slate-500">
              {partner.channel || '-'} · {partner.contact || '연락처 없음'} · 수수료 {partner.commission_rate}% · 최소 요청 {won(partner.payout_threshold)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={preview ? onClosePreview : onPreview} className={`${btn} bg-slate-900 text-white`}>
              {preview ? '미리보기 닫기' : '외부 페이지 미리보기'}
            </button>
            <button type="button" onClick={copy} className={`${btn} border border-slate-300 text-slate-600`}>링크 복사</button>
            <button type="button" onClick={toggle} className={`${btn} border border-slate-300 text-slate-600`}>
              {partner.token_enabled ? '링크 끄기' : '링크 켜기'}
            </button>
            <button type="button" onClick={regenerate} className={`${btn} border border-rose-300 text-rose-600`}>링크 재발급</button>
          </div>
        </div>
        <p className="mt-3 break-all rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">{link}</p>
        <p className="mt-2 text-xs font-bold text-slate-400">
          이 링크를 아는 사람은 누구나 이 파트너의 판매 실적을 봅니다. 유출이 의심되면 재발급하세요.
        </p>
      </div>

      {preview ? (
        <div className={`${card} overflow-hidden`}>
          <p className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-black text-slate-600">
            파트너에게 보이는 화면 — 미리보기 (요청 버튼은 동작하지 않습니다)
          </p>
          <PartnerPortal data={preview} />
        </div>
      ) : null}

      <ProfilePanel partner={partner} onChanged={onChanged} onMessage={onMessage} />

      <RatePanel partner={partner} role={role} onChanged={onChanged} onMessage={onMessage} />

      <AutoSyncPanel partner={partner} onChanged={onChanged} onMessage={onMessage} />

      <CommissionPanel partner={partner} commissions={commissions} onChanged={onChanged} onMessage={onMessage} />
    </section>
  )
}

/**
 * 파트너 기본 정보 수정. 등록한 뒤에도 담당자가 바꿀 수 있어야 한다.
 * 돈에 영향을 주지 않는 항목이라 직원도 고칠 수 있다. (수수료율은 아래 RatePanel에서 따로 막는다)
 */
function ProfilePanel({ partner, onChanged, onMessage }) {
  const toForm = (p) => ({
    name: p.name || '',
    channel: p.channel || '인스타그램',
    contact: p.contact || '',
    ownerName: p.owner_name || '',
    memo: p.memo || '',
  })

  const [form, setForm] = useState(() => toForm(partner))
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { setForm(toForm(partner)); setOpen(false) }, [partner.id])

  const saved = toForm(partner)
  const dirty = Object.keys(saved).some((k) => (form[k] || '') !== (saved[k] || ''))

  const save = async () => {
    if (!form.name.trim()) { onMessage('파트너 이름은 비울 수 없습니다.'); return }
    setBusy(true)
    try {
      // 바뀐 항목만 보낸다. 서버도 보낸 항목만 고친다.
      const body = {}
      Object.keys(saved).forEach((k) => { if ((form[k] || '') !== (saved[k] || '')) body[k] = form[k].trim() })
      await updatePartner(partner.id, body)
      await onChanged()
      onMessage('파트너 정보를 저장했습니다.')
    } catch (e) {
      onMessage(e?.response?.data?.message || '저장하지 못했습니다.')
    } finally { setBusy(false) }
  }

  return (
    <div className={`${card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-slate-950">파트너 정보</h3>
        <button type="button" onClick={() => { setForm(toForm(partner)); setOpen((v) => !v) }}
                className={`${btn} border border-slate-300 text-slate-600`}>
          {open ? '닫기' : '수정'}
        </button>
      </div>

      {!open ? (
        <p className="mt-2 text-sm font-bold text-slate-700">
          {partner.channel || '채널 없음'}
          <span className="text-slate-400"> · {partner.contact || '연락처 없음'}</span>
          <span className="text-slate-400"> · 담당 {partner.owner_name || '미지정'}</span>
          {partner.memo ? <span className="mt-1 block text-xs font-bold text-slate-500">{partner.memo}</span> : null}
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-500">
              이름 · 채널명
              <input className={`${field} mt-1`} value={form.name}
                     onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="text-xs font-bold text-slate-500">
              채널
              <select className={`${field} mt-1`} value={form.channel}
                      onChange={(e) => setForm({ ...form, channel: e.target.value })}>
                {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-500">
              연락 수단
              <input className={`${field} mt-1`} placeholder="이메일 · 전화 등" value={form.contact}
                     onChange={(e) => setForm({ ...form, contact: e.target.value })} />
            </label>
            <label className="text-xs font-bold text-slate-500">
              우리 쪽 담당자
              <input className={`${field} mt-1`} placeholder="이름" value={form.ownerName}
                     onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
            </label>
            <label className="text-xs font-bold text-slate-500 sm:col-span-2">
              메모 (파트너에게는 보이지 않습니다)
              <input className={`${field} mt-1`} value={form.memo}
                     onChange={(e) => setForm({ ...form, memo: e.target.value })} />
            </label>
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={save} disabled={!dirty || busy}
                    className={`${btn} bg-slate-900 text-white disabled:opacity-40`}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * 판매자별 수수료율. 돈과 직결되므로 대표·관리자만 바꾼다.
 * 직원 계정과 외부 파트너 화면에서는 보기만 된다.
 */
function RatePanel({ partner, role, onChanged, onMessage }) {
  const editable = canEditRate(role)
  const [rate, setRate] = useState(String(partner.commission_rate ?? ''))
  const [threshold, setThreshold] = useState(String(partner.payout_threshold ?? ''))
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState(null)

  useEffect(() => {
    setRate(String(partner.commission_rate ?? ''))
    setThreshold(String(partner.payout_threshold ?? ''))
    setHistory(null)
  }, [partner.id, partner.commission_rate, partner.payout_threshold])

  const rateDirty = Number(rate) !== Number(partner.commission_rate)
  const thresholdDirty = Number(threshold) !== Number(partner.payout_threshold)
  const dirty = rateDirty || thresholdDirty

  const save = async () => {
    const next = Number(rate)
    if (!Number.isFinite(next) || next < 0 || next > 100) { onMessage('수수료율은 0~100 사이로 넣어 주세요.'); return }
    if (rateDirty && !window.confirm(
      `${partner.name} 수수료율을 ${partner.commission_rate}% → ${next}% 로 바꿉니다.\n`
      + '아직 지급되지 않은 자동 집계 금액이 새 비율로 다시 계산됩니다. 진행할까요?',
    )) return

    setBusy(true)
    try {
      const body = {}
      if (rateDirty) body.commissionRate = next
      if (thresholdDirty) body.payoutThreshold = Number(threshold)
      await updatePartner(partner.id, body)
      await onChanged()
      if (history !== null) setHistory(await getRateChanges(partner.id))
      onMessage('저장했습니다.')
    } catch (e) {
      onMessage(e?.response?.data?.message || '저장하지 못했습니다.')
    } finally { setBusy(false) }
  }

  const toggleHistory = async () => {
    if (history !== null) { setHistory(null); return }
    try { setHistory(await getRateChanges(partner.id)) }
    catch { onMessage('변경 기록을 불러오지 못했습니다.') }
  }

  return (
    <div className={`${card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-slate-950">수수료 · 최소 요청 금액</h3>
        <button type="button" onClick={toggleHistory} className={`${btn} border border-slate-300 text-slate-600`}>
          {history !== null ? '변경 기록 닫기' : '변경 기록'}
        </button>
      </div>

      {editable ? (
        <>
          <p className="mt-2 text-xs font-bold text-slate-500">
            판매자마다 따로 정합니다. 바꾸면 <b>아직 지급되지 않은 자동 집계 금액</b>이 새 비율로 다시 계산되고,
            이미 입금 요청·지급된 금액은 그대로 둡니다. 누가 언제 바꿨는지 기록이 남습니다.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="w-32 text-xs font-bold text-slate-500">
              수수료율 (%)
              <input type="number" min="0" max="100" step="0.1" className={`${field} mt-1`} value={rate}
                     onChange={(e) => setRate(e.target.value)} />
            </label>
            <label className="w-40 text-xs font-bold text-slate-500">
              최소 요청 금액 (원)
              <input type="number" min="0" step="1000" className={`${field} mt-1`} value={threshold}
                     onChange={(e) => setThreshold(e.target.value)} />
            </label>
            <button type="button" onClick={save} disabled={!dirty || busy}
                    className={`${btn} bg-slate-900 text-white disabled:opacity-40`}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm font-bold text-slate-700">
            수수료 <b className="text-slate-950">{partner.commission_rate}%</b>
            <span className="text-slate-400"> · 최소 요청 {won(partner.payout_threshold)}</span>
          </p>
          <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">
            수수료율은 대표·관리자만 바꿀 수 있습니다. 변경이 필요하면 담당자에게 요청해 주세요.
          </p>
        </>
      )}

      {history !== null ? (
        history.length === 0 ? (
          <p className="mt-4 py-4 text-center text-xs font-bold text-slate-400">바꾼 기록이 없습니다.</p>
        ) : (
          <ul className="mt-4 space-y-1">
            {history.map((h, i) => (
              <li key={i} className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600">
                {stamp(h.changed_at)} · {h.old_rate ?? '-'}% → <b className="text-slate-950">{h.new_rate}%</b>
                <span className="text-slate-400"> · {h.changed_by || '알 수 없음'}</span>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  )
}

/**
 * 플레이오토 주문에서 이 파트너 판매분을 끌어오는 설정.
 * 공구 상품명에 판매자 이름이 들어가 있으므로 그 이름을 키워드로 쓴다.
 */
function AutoSyncPanel({ partner, onChanged, onMessage }) {
  const [keyword, setKeyword] = useState(partner.match_keyword || '')
  const [from, setFrom] = useState(daysAgo(90))
  const [to, setTo] = useState(today())
  const [busy, setBusy] = useState('')
  const [orders, setOrders] = useState(null)

  useEffect(() => { setKeyword(partner.match_keyword || ''); setOrders(null) }, [partner.id, partner.match_keyword])

  const save = async () => {
    setBusy('save')
    try {
      await updatePartner(partner.id, { matchKeyword: keyword.trim() })
      await onChanged()
      onMessage(keyword.trim() ? '매칭 키워드를 저장했습니다.' : '매칭 키워드를 지웠습니다. 이제 자동 집계는 멈춥니다.')
    } catch (e) {
      onMessage(e?.response?.data?.message || '저장하지 못했습니다.')
    } finally { setBusy('') }
  }

  const run = async () => {
    if (from > to) { onMessage('시작일이 마감일보다 뒤입니다.'); return }
    setBusy('sync')
    try {
      const result = await syncPartner(partner.id, from, to)
      await onChanged()
      if (orders !== null) setOrders(await getPartnerOrders(partner.id, from, to))
      onMessage(
        result.matched > 0
          ? `${result.from} ~ ${result.to} 주문 ${result.matched}건을 찾아 적립에 반영했습니다.`
          : `${result.from} ~ ${result.to} 기간에 키워드가 걸린 주문이 없습니다. 상품명과 키워드를 다시 확인해 주세요.`,
      )
    } catch (e) {
      onMessage(e?.response?.data?.message || '집계하지 못했습니다.')
    } finally { setBusy('') }
  }

  const toggleOrders = async () => {
    if (orders !== null) { setOrders(null); return }
    setBusy('orders')
    try { setOrders(await getPartnerOrders(partner.id, from, to)) }
    catch { onMessage('주문 원본을 불러오지 못했습니다.') }
    finally { setBusy('') }
  }

  const dirty = (partner.match_keyword || '') !== keyword.trim()

  return (
    <div className={`${card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-slate-950">판매 자동 집계</h3>
        <p className="text-xs font-bold text-slate-400">마지막 집계 {stamp(partner.last_synced_at)}</p>
      </div>
      <p className="mt-2 text-xs font-bold text-slate-500">
        공구 상품명에는 판매자 이름이 들어갑니다. 그 이름을 키워드로 넣어 두면 플레이오토 주문에서
        이 파트너 판매분만 골라 <b>5시간마다</b> 적립에 반영합니다. 띄어쓰기는 무시합니다.
        (00:20 · 05:20 · 10:20 · 15:20 · 20:20)
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-[200px] flex-1 text-xs font-bold text-slate-500">
          매칭 키워드
          <input className={`${field} mt-1`} placeholder="예: 쩝쩝박사 먹부림" value={keyword}
                 onChange={(e) => setKeyword(e.target.value)} />
        </label>
        <button type="button" onClick={save} disabled={!dirty || busy === 'save'}
                className={`${btn} bg-slate-900 text-white disabled:opacity-40`}>
          {busy === 'save' ? '저장 중…' : '키워드 저장'}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
        <label className="text-xs font-bold text-slate-500">
          시작일
          <input type="date" max={to} className={`${field} mt-1`} value={from}
                 onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs font-bold text-slate-500">
          마감일
          <input type="date" min={from} max={today()} className={`${field} mt-1`} value={to}
                 onChange={(e) => setTo(e.target.value)} />
        </label>
        <div className="flex gap-1 pb-0.5">
          {[[30, '최근 30일'], [90, '최근 90일'], [180, '최근 180일']].map(([n, label]) => (
            <button key={n} type="button"
                    onClick={() => { setFrom(daysAgo(n)); setTo(today()) }}
                    className={`${btn} border border-slate-300 text-slate-600`}>{label}</button>
          ))}
        </div>
        <button type="button" onClick={run} disabled={!partner.match_keyword || busy === 'sync'}
                className={`${btn} bg-emerald-600 text-white disabled:opacity-40`}>
          {busy === 'sync' ? '집계 중…' : '이 기간 집계'}
        </button>
        <button type="button" onClick={toggleOrders} disabled={busy === 'orders'}
                className={`${btn} border border-slate-300 text-slate-600 disabled:opacity-40`}>
          {orders !== null ? '주문 원본 닫기' : '주문 원본 보기'}
        </button>
      </div>
      <p className="mt-2 text-xs font-bold text-slate-400">
        한 번에 조회할 수 있는 기간은 180일까지입니다. 적립 내역은 <b>월 단위</b>로 쌓이므로 월별로 금액을 대조할 수 있습니다.
      </p>

      {!partner.match_keyword ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
          키워드가 없어 자동 집계가 꺼져 있습니다. 아래 판매 실적 입력으로만 적립됩니다.
        </p>
      ) : null}

      {orders !== null ? (
        orders.length === 0 ? (
          <p className="mt-4 py-6 text-center text-xs font-bold text-slate-400">끌어온 주문이 없습니다.</p>
        ) : (
          <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs font-bold">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">주문일</th>
                  <th className="px-3 py-2">상품명</th>
                  <th className="px-3 py-2">상태</th>
                  <th className="px-3 py-2 text-right">상품금액</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {orders.map((o) => (
                  <tr key={o.uniq} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-3 py-2 text-slate-500">{stamp(o.ord_time)}</td>
                    <td className="px-3 py-2">{o.shop_sale_name}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {o.ord_status}
                      <span className="ml-1 text-slate-400">({BUCKETS[o.bucket] || o.bucket})</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-slate-950">{won(o.goods_amt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </div>
  )
}

function CommissionPanel({ partner, commissions, onChanged, onMessage }) {
  const empty = { title: '', periodStart: '', periodEnd: '', orderCount: '', salesAmount: '', cancelAmount: '', status: 'PENDING' }
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)

  const expected = Math.round(
    Math.max(0, Number(form.salesAmount || 0) - Number(form.cancelAmount || 0)) * Number(partner.commission_rate) / 100,
  )

  const submit = async (event) => {
    event.preventDefault()
    if (saving || !form.salesAmount) return
    setSaving(true)
    try {
      await addCommission(partner.id, form)
      setForm(empty)
      await onChanged()
      onMessage('적립 내역을 등록했습니다.')
    } catch (e) {
      onMessage(e?.response?.data?.message || '등록하지 못했습니다.')
    } finally { setSaving(false) }
  }

  return (
    <div className={`${card} p-5`}>
      <h3 className="mb-1 text-sm font-black text-slate-950">판매 실적 직접 입력</h3>
      <p className="mb-3 text-xs font-bold text-slate-500">
        매칭 키워드가 있으면 <b>평소에는 쓸 일이 없습니다.</b> 판매 실적은 플레이오토에서 5시간마다
        자동으로 들어옵니다. 플레이오토에 안 잡히는 건(공동구매 외 채널, 수기 정산 등)만 여기에 넣어 주세요.
        구매확정 전이면 <b>구매확정 대기</b>로 두고, 확정된 뒤에 <b>확정</b>으로 바꿔 주세요.
      </p>
      <form onSubmit={submit} className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <input className={`${field} col-span-2 lg:col-span-3`} placeholder="공구 이름 (파트너 화면에 보입니다)"
               value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <label className="text-xs font-bold text-slate-500">시작일
          <input type="date" className={`${field} mt-1`} value={form.periodStart}
                 onChange={(e) => setForm({ ...form, periodStart: e.target.value })} />
        </label>
        <label className="text-xs font-bold text-slate-500">마감일
          <input type="date" className={`${field} mt-1`} value={form.periodEnd}
                 onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} />
        </label>
        <label className="text-xs font-bold text-slate-500">주문 건수
          <input type="number" min="0" className={`${field} mt-1`} value={form.orderCount}
                 onChange={(e) => setForm({ ...form, orderCount: e.target.value })} />
        </label>
        <label className="text-xs font-bold text-slate-500">판매금액 (배송비 제외)
          <input type="number" min="0" className={`${field} mt-1`} value={form.salesAmount}
                 onChange={(e) => setForm({ ...form, salesAmount: e.target.value })} />
        </label>
        <label className="text-xs font-bold text-slate-500">취소·환불
          <input type="number" min="0" className={`${field} mt-1`} value={form.cancelAmount}
                 onChange={(e) => setForm({ ...form, cancelAmount: e.target.value })} />
        </label>
        <label className="text-xs font-bold text-slate-500">상태
          <select className={`${field} mt-1`} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="PENDING">구매확정 대기</option>
            <option value="CONFIRMED">확정</option>
          </select>
        </label>
        <div className="col-span-2 flex items-center justify-between gap-3 lg:col-span-3">
          <p className="text-sm font-bold text-slate-600">예상 수수료 <b className="text-slate-950">{won(expected)}</b></p>
          <button type="submit" disabled={saving || !form.salesAmount} className={`${btn} bg-emerald-600 text-white disabled:opacity-40`}>
            {saving ? '등록 중…' : '등록'}
          </button>
        </div>
      </form>

      <h3 className="mb-2 mt-6 text-sm font-black text-slate-950">적립 내역 {commissions.length}건</h3>
      {commissions.length === 0 ? (
        <p className="py-6 text-center text-sm font-bold text-slate-400">아직 없습니다.</p>
      ) : (
        <ul className="space-y-2">
          {commissions.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3">
              <div>
                <p className="flex items-center gap-2 text-sm font-black text-slate-950">
                  {c.title || '공동구매'}
                  {c.source === 'PLAYAUTO' ? (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-black text-sky-700">자동 집계</span>
                  ) : null}
                </p>
                <p className="text-xs font-bold text-slate-500">
                  {day(c.period_start)} ~ {day(c.period_end)} · {c.order_count}건 ·
                  판매 {won(Number(c.sales_amount) - Number(c.cancel_amount))} → 수수료 {won(c.commission_amount)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {c.status === 'PAID' ? (
                  <span className="text-xs font-black text-slate-500">지급 완료</span>
                ) : c.source === 'PLAYAUTO' ? (
                  <span className="text-xs font-black text-slate-500">
                    {c.status === 'CONFIRMED' ? '확정' : '구매확정 대기'}
                  </span>
                ) : (
                  <select
                    className="rounded-xl border border-slate-300 px-2 py-1.5 text-xs font-black text-slate-700"
                    value={c.status}
                    onChange={async (e) => { await setCommissionStatus(c.id, e.target.value); await onChanged() }}
                  >
                    <option value="PENDING">구매확정 대기</option>
                    <option value="CONFIRMED">확정</option>
                  </select>
                )}
                {!c.payout_id && c.status !== 'PAID' && c.source !== 'PLAYAUTO' ? (
                  <button
                    type="button"
                    className={`${btn} border border-rose-300 text-rose-600`}
                    onClick={async () => {
                      if (!window.confirm('이 내역을 삭제할까요?')) return
                      try { await deleteCommission(c.id); await onChanged() }
                      catch (err) { onMessage(err?.response?.data?.message || '삭제하지 못했습니다.') }
                    }}
                  >삭제</button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PayoutList({ payouts, onChanged, onMessage }) {
  const act = async (id, status, label) => {
    if (!window.confirm(`${label} 처리할까요?`)) return
    try { await setPayoutStatus(id, status); await onChanged(); onMessage(`${label} 처리했습니다.`) }
    catch (e) { onMessage(e?.response?.data?.message || '처리하지 못했습니다.') }
  }

  if (payouts.length === 0) {
    return <div className={`${card} px-6 py-16 text-center text-sm font-bold text-slate-400`}>입금 요청이 없습니다.</div>
  }

  return (
    <ul className="space-y-2">
      {payouts.map((p) => (
        <li key={p.id} className={`${card} flex flex-wrap items-center justify-between gap-3 px-5 py-4`}>
          <div>
            <p className="text-sm font-black text-slate-950">{p.partner_name}</p>
            <p className="text-xs font-bold text-slate-500">
              {p.requested_at} · 세전 {won(p.gross_amount)} · 원천징수 {won(p.withholding_tax)} ·
              실지급 <b className="text-slate-900">{won(p.net_amount)}</b>
            </p>
            <p className="mt-1 text-xs font-bold text-slate-400">
              {p.payment_request_id ? `지출결의 #${p.payment_request_id} 생성됨` : '지출결의 미생성 — 직접 올려 주세요'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-600">{p.status}</span>
            {p.status === 'REQUESTED' ? (
              <>
                <button type="button" className={`${btn} bg-emerald-600 text-white`} onClick={() => act(p.id, 'PAID', '지급 완료로')}>지급 완료</button>
                <button type="button" className={`${btn} border border-rose-300 text-rose-600`} onClick={() => act(p.id, 'REJECTED', '반려')}>반려</button>
              </>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * 파트너를 고르기 전 오른쪽 칸. 공구 전체 매출을 한눈에 보여 준다.
 * 월별 막대는 구매확정과 확정 대기를 쌓아 올린다. 취소·반품은 매출에서 뺀 금액이다.
 */
function SummaryPanel({ onPick }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    getPartnerSummary()
      .then((d) => { if (alive) setData(d) })
      .catch((e) => { if (alive) setError(e?.response?.data?.message || '매출 현황을 불러오지 못했습니다.') })
    return () => { alive = false }
  }, [])

  if (error) {
    return (
      <div className={`${card} px-6 py-10 text-center`}>
        <p className="text-sm font-bold text-rose-600">{error}</p>
      </div>
    )
  }
  if (!data) {
    return (
      <div className={`${card} px-6 py-16 text-center`}>
        <p className="text-sm font-bold text-slate-400">매출 현황을 불러오는 중입니다.</p>
      </div>
    )
  }

  const monthly = data.monthly || []
  const byPartner = (data.byPartner || []).filter((p) => Number(p.sales_amount) > 0)
  const t = data.totals || {}
  const totalSales = Number(t.sales_amount || 0)

  if (monthly.length === 0) {
    return (
      <div className={`${card} px-6 py-16 text-center`}>
        <p className="text-sm font-bold text-slate-500">아직 집계된 공구 매출이 없습니다.</p>
        <p className="mt-2 text-xs font-bold text-slate-400">
          파트너를 골라 매칭 키워드를 등록하면 플레이오토 주문에서 자동으로 모읍니다.
        </p>
      </div>
    )
  }

  // 막대 높이는 그 달 전체 매출 기준으로 맞춘다. 0으로 나누지 않도록 최소 1을 둔다.
  const peak = Math.max(1, ...monthly.map((m) => Number(m.confirmed_amt) + Number(m.pending_amt)))
  const topShare = byPartner.length && totalSales > 0
    ? Math.round((Number(byPartner[0].sales_amount) / totalSales) * 100)
    : 0

  return (
    <div className="space-y-4">
      <div className={`${card} px-5 py-4`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black text-slate-500">공구 전체 매출</p>
            <p className="mt-1 text-3xl font-black text-slate-900">{won(totalSales)}</p>
          </div>
          <div className="text-right text-xs font-bold text-slate-500">
            <p>주문 {Number(t.order_count || 0).toLocaleString('ko-KR')}건 · 취소 {Number(t.cancelled_count || 0)}건</p>
            <p className="mt-1">마지막 주문 {stamp(t.last_order_at)}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-emerald-50 px-4 py-3">
            <p className="text-[11px] font-black text-emerald-700">구매확정</p>
            <p className="mt-0.5 text-lg font-black text-emerald-800">{won(t.confirmed_amount)}</p>
          </div>
          <div className="rounded-xl bg-amber-50 px-4 py-3">
            <p className="text-[11px] font-black text-amber-700">확정 대기</p>
            <p className="mt-0.5 text-lg font-black text-amber-800">{won(t.pending_amount)}</p>
          </div>
        </div>
      </div>

      <div className={`${card} px-5 py-4`}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-800">월별 매출</h3>
          <p className="text-[11px] font-bold text-slate-400">초록 구매확정 · 노랑 확정 대기</p>
        </div>
        <div className="mt-4 flex items-end gap-3">
          {monthly.map((m) => {
            const conf = Number(m.confirmed_amt)
            const pend = Number(m.pending_amt)
            const sum = conf + pend
            return (
              <div key={m.ym} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <p className="text-[11px] font-black text-slate-700">{won(sum)}</p>
                <div className="flex h-32 w-full max-w-[72px] flex-col justify-end overflow-hidden rounded-lg bg-slate-100">
                  {pend > 0 && <div style={{ height: `${(pend / peak) * 100}%` }} className="w-full bg-amber-400" />}
                  {conf > 0 && <div style={{ height: `${(conf / peak) * 100}%` }} className="w-full bg-emerald-500" />}
                </div>
                <p className="text-[11px] font-black text-slate-500">{m.ym.slice(5)}월</p>
                <p className="text-[10px] font-bold text-slate-400">{m.order_count}건</p>
              </div>
            )
          })}
        </div>
      </div>

      <div className={`${card} px-5 py-4`}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-800">파트너별 비중</h3>
          <p className="text-[11px] font-bold text-slate-400">이름을 누르면 상세로 갑니다</p>
        </div>
        <div className="mt-3 space-y-2.5">
          {byPartner.map((p) => {
            const share = totalSales > 0 ? (Number(p.sales_amount) / totalSales) * 100 : 0
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onPick(p.id)}
                className="block w-full rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-xs font-black text-slate-800">{p.name}</span>
                  <span className="shrink-0 text-xs font-black text-slate-600">
                    {won(p.sales_amount)} <span className="text-slate-400">· {Math.round(share)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div style={{ width: `${Math.max(share, 1.5)}%` }} className="h-full rounded-full bg-slate-800" />
                </div>
                <p className="mt-1 text-[10px] font-bold text-slate-400">
                  주문 {p.order_count}건 · 수수료 {Number(p.commission_rate)}% · 마지막 주문 {day(p.last_order_at)}
                </p>
              </button>
            )
          })}
        </div>
        {byPartner.length > 0 && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600">
            {byPartner[0].name}이(가) 전체의 {topShare}%를 차지합니다.
          </p>
        )}
      </div>
    </div>
  )
}
