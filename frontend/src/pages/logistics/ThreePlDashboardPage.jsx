import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend,
} from 'chart.js'
import { Bar } from 'react-chartjs-2'
import {
  getThreePlDashboard, generateThreePlDispatch, downloadThreePlFile,
  getThreePlZones, saveThreePlZone, deleteThreePlZone,
} from '../../api/threePlApi'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

const REFRESH_MS = 60000

const ZONE_COLOR = { 단백깡: '#257de0', 냉동: '#00b894', 상온: '#f47230' }
const ZONES = ['단백깡', '냉동', '상온']

const comma = (v) => Number(v ?? 0).toLocaleString('ko-KR')

const dateLabel = (iso) => {
  if (!iso) return ''
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return String(iso)
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${week}요일 현황`
}

const timeLabel = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/* ───────── 작은 조각들 ───────── */

function Card({ className = '', children }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>{children}</div>
  )
}

function SummaryCard({ icon, iconBg, label, value, hint, valueClass = '' }) {
  return (
    <Card className="flex items-center gap-4 px-5 py-4">
      <div className="grid h-11 w-11 flex-none place-items-center rounded-xl text-xl" style={{ background: iconBg }}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] text-slate-400">{label}</p>
        <p className={`text-[27px] font-extrabold leading-tight tracking-tight ${valueClass}`}>{value}</p>
        {hint ? <p className="mt-0.5 text-[11.5px] text-slate-400">{hint}</p> : null}
      </div>
    </Card>
  )
}

const STEP_TAG = {
  DONE: ['완료', 'bg-emerald-50 text-emerald-600'],
  WAITING: ['대기', 'bg-slate-100 text-slate-400'],
  PHASE2: ['준비중', 'bg-slate-100 text-slate-400'],
  PHASE3: ['준비중', 'bg-slate-100 text-slate-400'],
}

function PipelineStep({ icon, iconBg, title, detail, state }) {
  const [tagLabel, tagCls] = STEP_TAG[state] ?? STEP_TAG.WAITING
  return (
    <div className="flex min-w-[140px] flex-1 items-center gap-3 px-2.5 py-1.5">
      <div className="grid h-9 w-9 flex-none place-items-center rounded-xl text-[17px]" style={{ background: iconBg }}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-slate-700">{title}</p>
        <p className="mt-px text-[12px] text-slate-400">{detail}</p>
      </div>
      <span className={`ml-auto rounded-full px-2 py-0.5 text-[10.5px] font-bold ${tagCls}`}>{tagLabel}</span>
    </div>
  )
}

function KeyValue({ k, v, sub, valueClass = '' }) {
  return (
    <div className="flex items-center justify-between border-t border-slate-100 py-1.5 text-[13px] first:border-t-0">
      <span className="text-slate-600">
        {k}
        {sub ? <span className="ml-1 text-[11px] text-slate-400">{sub}</span> : null}
      </span>
      <span className={`font-bold ${valueClass}`}>{v}</span>
    </div>
  )
}

/* ───────── 품목 보관구분 편집 ───────── */

function ZoneEditor({ onClose, onSaved }) {
  const [rows, setRows] = useState(null)
  const [itemName, setItemName] = useState('')
  const [zone, setZone] = useState('단백깡')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    getThreePlZones().then(setRows).catch(() => setRows([]))
  }, [])
  useEffect(() => { load() }, [load])

  const add = async () => {
    if (!itemName.trim()) return
    setBusy(true); setError('')
    try {
      await saveThreePlZone(itemName.trim(), zone)
      setItemName('')
      load()
      onSaved?.()
    } catch (e) {
      setError(e?.response?.data?.message || '저장하지 못했습니다.')
    } finally { setBusy(false) }
  }

  const remove = async (id) => {
    setBusy(true)
    try { await deleteThreePlZone(id); load(); onSaved?.() } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <p className="text-sm font-black text-slate-800">품목 보관구분</p>
          <button type="button" className="text-sm text-slate-400 hover:text-slate-600" onClick={onClose}>닫기</button>
        </div>
        <p className="mb-3 text-[12px] text-slate-500">
          여기에 등록한 품목이 분류 1순위입니다. 등록되지 않은 품목은 키워드로 잡고, 그래도 못 정하면 확인필요로 뺍니다.
        </p>

        <div className="mb-3 flex flex-wrap gap-2">
          <input
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-sm focus:border-blue-400 focus:outline-none"
            placeholder="품목명 (예: 단백깡 새우갈릭깡)"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') add() }}
          />
          <select className="h-9 rounded-lg border border-slate-200 px-2 text-sm" value={zone} onChange={(e) => setZone(e.target.value)}>
            {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
          <button
            type="button"
            className="h-9 rounded-lg bg-slate-800 px-4 text-sm font-bold text-white disabled:opacity-40"
            onClick={add}
            disabled={busy || !itemName.trim()}
          >추가</button>
        </div>
        {error ? <p className="mb-2 text-[12px] text-rose-500">{error}</p> : null}

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-100">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-slate-50 text-[11.5px] text-slate-400">
              <tr><th className="p-2 text-left">품목명</th><th className="w-24 p-2 text-left">구분</th><th className="w-16 p-2" /></tr>
            </thead>
            <tbody>
              {rows === null ? (
                <tr><td colSpan={3} className="p-4 text-center text-slate-400">불러오는 중…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={3} className="p-4 text-center text-slate-400">등록된 품목이 없습니다.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="p-2 text-slate-700">{r.item_name}</td>
                  <td className="p-2">
                    <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: ZONE_COLOR[r.zone] || '#94a3b8' }}>
                      {r.zone}
                    </span>
                  </td>
                  <td className="p-2 text-right">
                    <button type="button" className="text-[12px] text-slate-400 hover:text-rose-500" onClick={() => remove(r.id)} disabled={busy}>삭제</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ───────── 본문 ───────── */

export default function ThreePlDashboardPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showZones, setShowZones] = useState(false)
  const [loadedAt, setLoadedAt] = useState(null)

  const load = useCallback(async () => {
    try {
      const d = await getThreePlDashboard()
      setData(d)
      setLoadedAt(new Date())
      setError('')
    } catch (e) {
      setError(e?.response?.data?.message || '현황을 불러오지 못했습니다.')
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  const generate = async () => {
    setBusy(true); setError('')
    try {
      await generateThreePlDispatch()
      await load()
    } catch (e) {
      setError(e?.response?.data?.message || '출고 파일을 만들지 못했습니다.')
    } finally { setBusy(false) }
  }

  const download = async () => {
    if (!data?.id) return
    setBusy(true)
    try { await downloadThreePlFile(data.id, data.fileName) } finally { setBusy(false) }
  }

  const zones = data?.zones ?? {}
  const topProducts = useMemo(() => (data?.topProducts ?? []).slice(0, 11), [data])
  const trend = data?.trend7d ?? []

  const productChart = useMemo(() => ({
    labels: topProducts.map((p) => p.name),
    datasets: [{
      data: topProducts.map((p) => p.qty),
      backgroundColor: topProducts.map((p) => ZONE_COLOR[p.zone] || '#94a3b8'),
      borderRadius: 4,
      borderSkipped: false,
      barThickness: 13,
    }],
  }), [topProducts])

  const trendChart = useMemo(() => ({
    labels: trend.map((t) => String(t.date).slice(5).replace('-', '/')),
    datasets: ZONES.map((z) => ({
      label: z,
      data: trend.map((t) => t[z] ?? 0),
      backgroundColor: ZONE_COLOR[z],
      borderRadius: 3,
      borderSkipped: false,
      stack: 's',
    })),
  }), [trend])

  const pipeline = data?.pipeline ?? {}

  return (
    <div className="mx-auto max-w-[1140px] px-4 pb-16 pt-6 text-slate-800">
      <div className="mb-0.5 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[19px] font-extrabold tracking-tight">3PL 출고 자동화</h1>
        <div className="flex items-center gap-2">
          {loadedAt ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-600">
              <span className="h-[7px] w-[7px] animate-pulse rounded-full bg-emerald-500" />
              {timeLabel(loadedAt)} 기준
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => setShowZones(true)}
            className="h-8 rounded-lg border border-slate-200 px-3 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50"
          >품목 구분</button>
          <button
            type="button"
            onClick={generate}
            disabled={busy}
            className="h-8 rounded-lg bg-slate-800 px-3 text-[12.5px] font-bold text-white disabled:opacity-40"
          >{busy ? '만드는 중…' : '지금 만들기'}</button>
          <button
            type="button"
            onClick={download}
            disabled={busy || !data?.id}
            className="h-8 rounded-lg border border-slate-200 px-3 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >파일 받기</button>
        </div>
      </div>
      <p className="mb-4 text-[13px] text-slate-400">{dateLabel(data?.date)}</p>

      {error ? (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[13px] text-rose-600">{error}</div>
      ) : null}

      {data && !data.generated ? (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-700">
          아직 오늘 출고 파일을 만들지 않았습니다. 출고 마감 13:30 직후인 오후 1시 32분에 자동으로 만들고, 지금 바로 만들려면 "지금 만들기"를 누르세요.
        </div>
      ) : null}

      {/* 상단 요약 3 */}
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        <SummaryCard
          icon="🛒" iconBg="#eef1fe" label="오늘 수집 주문" value={comma(data?.collected)}
          hint={data?.generated ? `${timeLabel(data?.generatedAt)} 생성` : '아직 수집 전'}
        />
        <SummaryCard
          icon="📦" iconBg="#f3effe" label="우리3PL 출고 대상" value={comma(data?.target3pl)}
          hint={`네이버 ${comma(data?.excludedNaver)} · 올리브영 ${comma(data?.excludedOliveyoung)} 제외`}
        />
        <SummaryCard
          icon="⚠️" iconBg="#fdecec" label="확인필요" value={comma(data?.checkNeed)}
          hint="사람이 봐야 하는 건" valueClass={data?.checkNeed > 0 ? 'text-rose-500' : ''}
        />
      </div>

      {/* 처리 현황 */}
      <Card className="mb-3 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold">처리 현황</h2>
          <span className="text-[11.5px] text-slate-400">매일 13:32 자동 실행 (마감 13:30 직후)</span>
        </div>
        <div className="flex flex-wrap items-stretch">
          <PipelineStep icon="📥" iconBg="#eef1fe" title="① 수집" detail={`${comma(data?.collected)}건`} state={pipeline.collect} />
          <div className="hidden place-items-center px-1 text-lg text-slate-300 sm:grid">›</div>
          <PipelineStep icon="🗂️" iconBg="#f3effe" title="② 분류" detail="3개 창고" state={pipeline.classify} />
          <div className="hidden place-items-center px-1 text-lg text-slate-300 sm:grid">›</div>
          <PipelineStep icon="✉️" iconBg="#e9f9f1" title="③ 발송" detail={data?.emailSentAt ? "3PL에 보냄" : "생성 후 3PL로 바로"} state={pipeline.send} />
          <div className="hidden place-items-center px-1 text-lg text-slate-300 sm:grid">›</div>
          <PipelineStep icon="🚚" iconBg="#fef3e8" title="④ 송장" detail="회신 오면 자동 등록" state={pipeline.invoice} />
        </div>
        <p className="mt-2 border-t border-slate-100 pt-2 text-[11.5px] text-slate-400">
          ①부터 ④까지 모두 자동입니다. 13:32에 3PL로 메일이 바로 나가고, 3PL이 송장을 회신하면 플레이오토에 자동 등록됩니다. 사람은 실패한 건만 확인하면 됩니다.
        </p>
      </Card>

      {/* 4카드 */}
      <div className="mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-bold">창고별 출고</h2>
          {ZONES.map((z) => (
            <KeyValue key={z} k={`우리3PL · ${z}`} v={comma(zones[z])} />
          ))}
          <KeyValue k="네이버" sub="(자동발송)" v={comma(data?.excludedNaver)} valueClass="text-slate-400" />
          <KeyValue k="올리브영" sub="(입고별도)" v={comma(data?.excludedOliveyoung)} valueClass="text-slate-400" />
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-bold">제품 TOP 5</h2>
          {topProducts.length === 0 ? (
            <p className="py-3 text-[12.5px] text-slate-400">아직 없습니다.</p>
          ) : topProducts.slice(0, 5).map((p) => (
            <KeyValue key={p.name} k={p.name} v={comma(p.qty)} />
          ))}
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-bold">송장 현황</h2>
          <div className="grid place-items-center py-5 text-center">
            <p className="text-[13px] font-bold text-slate-400">아직 연결 전</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
              3PL이 송장을 회신하면<br />여기에 자동으로 집계됩니다
            </p>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-bold">⚠️ 확인필요</h2>
          {(data?.checkRows ?? []).length === 0 ? (
            <p className="py-3 text-[12.5px] text-slate-400">전부 자동으로 분류됐습니다.</p>
          ) : (
            <>
              <table className="w-full text-[12.5px]">
                <tbody>
                  {(data?.checkRows ?? []).slice(0, 6).map((r, i) => (
                    <tr key={`${r.recv}-${i}`} className="border-b border-slate-100 last:border-0">
                      <td className="py-1.5 text-slate-700">{r.recv || '(이름 없음)'}</td>
                      <td className="py-1.5 text-right">
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-500">{r.reason}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-slate-400">틀린 창고에 안 넣고 따로 뺐습니다.</p>
            </>
          )}
        </Card>
      </div>

      {/* 그래프 */}
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">제품별 출고 수량</h2>
            <span className="text-[11.5px] text-slate-400">오늘</span>
          </div>
          {topProducts.length === 0 ? (
            <p className="py-10 text-center text-[12.5px] text-slate-400">표시할 데이터가 없습니다.</p>
          ) : (
            <div style={{ height: 290 }}>
              <Bar
                data={productChart}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  layout: { padding: { right: 26 } },
                  plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (c) => `${c.parsed.x}개` } },
                  },
                  scales: {
                    x: { grid: { color: '#eceff4' }, ticks: { color: '#99a0b0' }, border: { display: false } },
                    y: { grid: { display: false }, ticks: { color: '#2a3350', font: { size: 11.5 } }, border: { display: false } },
                  },
                }}
              />
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap gap-3.5 text-[12px] text-slate-400">
            {ZONES.map((z) => (
              <span key={z} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: ZONE_COLOR[z] }} />{z}
              </span>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-bold">최근 7일 추이</h2>
          {trend.length === 0 ? (
            <p className="py-10 text-center text-[12.5px] text-slate-400">아직 쌓인 기록이 없습니다.</p>
          ) : (
            <div style={{ height: 290 }}>
              <Bar
                data={trendChart}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: {
                      display: true, position: 'top', align: 'end',
                      labels: { color: '#99a0b0', boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { size: 11.5 } },
                    },
                    tooltip: { mode: 'index' },
                  },
                  scales: {
                    x: { stacked: true, grid: { display: false }, ticks: { color: '#99a0b0' }, border: { display: false } },
                    y: { stacked: true, grid: { color: '#eceff4' }, ticks: { color: '#99a0b0' }, border: { display: false } },
                  },
                }}
              />
            </div>
          )}
        </Card>
      </div>

      {showZones ? <ZoneEditor onClose={() => setShowZones(false)} onSaved={load} /> : null}
    </div>
  )
}
