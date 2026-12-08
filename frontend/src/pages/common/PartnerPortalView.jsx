import { useState } from 'react'

const won = (value) => `${Number(value || 0).toLocaleString('ko-KR')}원`

const STATUS_LABEL = {
  PENDING: '구매확정 대기',
  CONFIRMED: '확정',
  PAID: '지급 완료',
  REQUESTED: '요청됨',
  APPROVED: '승인됨',
  REJECTED: '반려됨',
}

/**
 * 파트너 전용 페이지의 화면 본체.
 * 외부용(토큰 주소)과 내부 미리보기가 같은 컴포넌트를 쓴다. readOnly 면 요청 버튼이 동작하지 않는다.
 */
export default function PartnerPortalView({ data, onRequest, readOnly = false, busy = false, notice = '' }) {
  const [confirming, setConfirming] = useState(false)
  if (!data) return null

  const deals = data.deals || []
  const payouts = data.payouts || []
  const canRequest = !readOnly && data.canRequest && !busy

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8">
      <header className="mb-6">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-sky-600">NAEIL GROUP</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">{data.partnerName} 님</h1>
        <p className="mt-1 text-sm font-bold text-slate-500">
          공동구매 판매 현황과 적립금{data.channel ? ` · ${data.channel}` : ''} · 수수료 {data.commissionRate}%
        </p>
      </header>

      {notice ? (
        <p className="mb-5 rounded-2xl bg-amber-50 px-5 py-3 text-sm font-bold text-amber-900">{notice}</p>
      ) : null}

      <section className="mb-5 grid grid-cols-3 gap-3">
        {[
          ['주문', `${Number(data.orderCount || 0).toLocaleString('ko-KR')}건`],
          ['판매금액', won(data.salesAmount)],
          ['지급 완료', won(data.paidAmount)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-xs font-bold text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-black text-slate-950">{value}</p>
          </div>
        ))}
      </section>

      <section className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-5">
        <p className="text-xs font-bold text-emerald-800">받을 수 있는 적립금 (확정분)</p>
        <p className="mt-1 text-3xl font-black text-emerald-700">{won(data.confirmedAmount)}</p>
        <p className="mt-2 text-xs font-bold text-emerald-800">
          구매확정 대기 중 {won(data.pendingAmount)}는 아직 포함되지 않았습니다.
          반품·취소가 생기면 줄어들 수 있어 확정된 뒤에 더해집니다.
        </p>
      </section>

      <section className="mb-7">
        {data.hasOpenRequest ? (
          <p className="rounded-2xl bg-sky-50 px-5 py-4 text-center text-sm font-black text-sky-800">
            입금 요청이 접수되었습니다. 처리되면 안내드리겠습니다.
          </p>
        ) : canRequest ? (
          confirming ? (
            <div className="rounded-2xl border border-emerald-300 bg-white px-5 py-4">
              <p className="text-sm font-bold text-slate-700">
                {won(data.confirmedAmount)}에 대해 입금을 요청합니다. 원천징수 3.3%를 뺀 금액이 입금됩니다.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={onRequest}
                  disabled={busy}
                  className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50"
                >
                  {busy ? '요청하는 중…' : '요청하기'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-black text-slate-600"
                >
                  취소
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="w-full rounded-2xl bg-emerald-600 px-5 py-4 text-sm font-black text-white"
            >
              적립금 입금 요청하기 · {won(data.confirmedAmount)}
            </button>
          )
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-100 px-5 py-4 text-center">
            <p className="text-sm font-black text-slate-500">
              {readOnly
                ? '미리보기에서는 요청 버튼이 동작하지 않습니다.'
                : `${won(data.remainingToThreshold)} 더 모으면 입금을 요청할 수 있어요`}
            </p>
            <p className="mt-1 text-xs font-bold text-slate-400">최소 요청 금액 {won(data.threshold)}</p>
          </div>
        )}
      </section>

      <section className="mb-7">
        <h2 className="mb-3 text-sm font-black text-slate-950">공구별 내역</h2>
        {deals.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 px-5 py-8 text-center text-sm font-bold text-slate-400">
            아직 등록된 판매 내역이 없습니다.
          </p>
        ) : (
          <ul className="space-y-2">
            {deals.map((deal, index) => (
              <li key={index} className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-black text-slate-950">{deal.title || '공동구매'}</p>
                    <p className="mt-0.5 text-xs font-bold text-slate-500">
                      {deal.period_start || '-'} ~ {deal.period_end || '-'} · {deal.order_count || 0}건
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${
                      deal.status === 'CONFIRMED'
                        ? 'bg-emerald-100 text-emerald-700'
                        : deal.status === 'PAID'
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {STATUS_LABEL[deal.status] || deal.status}
                  </span>
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <p className="text-xs font-bold text-slate-500">
                    판매 {won(Number(deal.sales_amount || 0) - Number(deal.cancel_amount || 0))} · 수수료 {deal.commission_rate}%
                  </p>
                  <p className="text-base font-black text-slate-950">{won(deal.commission_amount)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {payouts.length > 0 ? (
        <section className="mb-7">
          <h2 className="mb-3 text-sm font-black text-slate-950">입금 요청 내역</h2>
          <ul className="space-y-2">
            {payouts.map((payout, index) => (
              <li key={index} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-3">
                <div>
                  <p className="text-sm font-black text-slate-950">{won(payout.net_amount)}</p>
                  <p className="text-xs font-bold text-slate-500">
                    {payout.requested_at} · 세전 {won(payout.gross_amount)} · 원천징수 {won(payout.withholding_tax)}
                  </p>
                </div>
                <span className="text-xs font-black text-slate-600">{STATUS_LABEL[payout.status] || payout.status}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="border-t border-slate-200 pt-5 text-xs font-bold leading-relaxed text-slate-400">
        <p>이 주소는 회원님 전용입니다. 다른 분과 공유하지 말아 주세요.</p>
        <p className="mt-1">계좌 정보는 이 화면에서 받지 않습니다. 담당자가 따로 확인합니다.</p>
        <p className="mt-2 text-slate-500">문의: 주식회사 내일그룹 공동구매 담당</p>
      </footer>
    </div>
  )
}
