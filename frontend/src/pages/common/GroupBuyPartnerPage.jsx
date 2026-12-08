import { useCallback, useEffect, useMemo, useState } from 'react'
import PartnerPortalView from './PartnerPortalView'
import {
  addCommission, createPartner, deleteCommission, getCommissions, getPartners, getPayouts,
  partnerLink, previewPortal, regenerateToken, setCommissionStatus, setPayoutStatus, updatePartner,
} from '../../api/groupBuyPartnerApi'

const won = (v) => `${Number(v || 0).toLocaleString('ko-KR')}원`
const CHANNELS = ['인스타그램', '유튜브', '블로그', '카페', '기타']
const TABS = [['partners', '파트너 · 적립'], ['payouts', '입금 요청']]

const card = 'rounded-2xl border border-slate-200 bg-white'
const btn = 'rounded-xl px-3 py-2 text-xs font-black'
const field = 'w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900'

export default function GroupBuyPartnerPage() {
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
              onChanged={refreshSelected}
              onMessage={setMessage}
            />
          ) : (
            <div className={`${card} flex items-center justify-center px-6 py-16`}>
              <p className="text-sm font-bold text-slate-400">왼쪽에서 파트너를 선택해 주세요.</p>
            </div>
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
  const [form, setForm] = useState({ name: '', channel: '인스타그램', contact: '', commissionRate: 15 })
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (!form.name.trim() || saving) return
    setSaving(true)
    try {
      await createPartner(form)
      setForm({ name: '', channel: '인스타그램', contact: '', commissionRate: 15 })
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

function PartnerDetail({ partner, commissions, preview, onPreview, onClosePreview, onChanged, onMessage }) {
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
          <PartnerPortalView data={preview} readOnly />
        </div>
      ) : null}

      <CommissionPanel partner={partner} commissions={commissions} onChanged={onChanged} onMessage={onMessage} />
    </section>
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
      <h3 className="mb-3 text-sm font-black text-slate-950">판매 실적 입력</h3>
      <p className="mb-3 text-xs font-bold text-slate-500">
        공구가 끝나면 엑셀에서 확인한 숫자를 넣어 주세요. 수수료는 자동으로 계산됩니다.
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
                <p className="text-sm font-black text-slate-950">{c.title || '공동구매'}</p>
                <p className="text-xs font-bold text-slate-500">
                  {c.period_start || '-'} ~ {c.period_end || '-'} · {c.order_count}건 ·
                  판매 {won(Number(c.sales_amount) - Number(c.cancel_amount))} → 수수료 {won(c.commission_amount)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {c.status === 'PAID' ? (
                  <span className="text-xs font-black text-slate-500">지급 완료</span>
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
                {!c.payout_id && c.status !== 'PAID' ? (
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
