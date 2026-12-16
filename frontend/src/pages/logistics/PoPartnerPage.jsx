import { useCallback, useEffect, useState } from 'react'
import {
  getPoPartners, savePoPartner, deletePoPartner, setPoPartnerActive,
} from '../../api/threePlApi'

/**
 * 발주처 명단.
 *
 * 12/16 대표 지시로 만들었다. 그전에는 회사 PC 의 outreach/tracker.csv 한 파일에
 * 영업 명단 1,500줄과 섞여 있어서 발주처 9줄을 찾아 고치는 것이 사실상 불가능했다.
 * 여기에 등록하면 회사 PC 메일 수신기가 받아가 쓴다.
 */
export default function PoPartnerPage() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [brand, setBrand] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setRows(await getPoPartners())
    } catch (e) {
      setError(e?.response?.data?.message || '명단을 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const add = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await savePoPartner(brand, email, note)
      setBrand(''); setEmail(''); setNote('')
      await load()
    } catch (err) {
      setError(err?.response?.data?.message || '등록하지 못했습니다.')
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (row) => {
    try {
      await setPoPartnerActive(row.id, !row.active)
      await load()
    } catch (err) {
      setError(err?.response?.data?.message || '바꾸지 못했습니다.')
    }
  }

  const remove = async (row) => {
    // 지우면 되돌릴 수 없으므로 한 번 묻는다. 보통은 끄기로 충분하다.
    if (!window.confirm(`${row.brand} (${row.email}) 을 명단에서 지웁니다.\n거래가 잠시 멈춘 것뿐이라면 '사용'을 끄는 편이 낫습니다.`)) return
    try {
      await deletePoPartner(row.id)
      await load()
    } catch (err) {
      setError(err?.response?.data?.message || '지우지 못했습니다.')
    }
  }

  const activeCount = rows.filter((r) => r.active).length

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <h1 className="text-xl font-semibold text-slate-800">발주처 명단</h1>
      <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
        메일로 발주서를 보내오는 거래처입니다. 여기에 등록된 주소에서 온 메일만 발주로 접수됩니다.
        등록하지 않아도 제목에 발주·주문서·출고 요청이 들어 있으면 접수되지만, 등록해 두는 편이 확실합니다.
      </p>

      <form onSubmit={add} className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_1.4fr_auto]">
          <input
            value={brand} onChange={(e) => setBrand(e.target.value)}
            placeholder="거래처 이름" required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={email} onChange={(e) => setEmail(e.target.value)}
            type="email" placeholder="발주 메일 주소" required
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="메모 (선택)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit" disabled={saving}
            className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {saving ? '등록 중' : '등록'}
          </button>
        </div>
        <p className="mt-2 text-[12px] text-slate-400">
          이미 있는 주소를 다시 등록하면 이름과 메모가 바뀝니다. 담당자가 여럿이면 주소마다 한 줄씩 등록하세요.
        </p>
      </form>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="text-sm font-medium text-slate-700">
            등록된 발주처 {rows.length}곳 {rows.length > activeCount && `(사용 중 ${activeCount}곳)`}
          </span>
          <button onClick={load} className="text-[13px] text-slate-500 hover:text-slate-800">새로고침</button>
        </div>

        {loading ? (
          <div className="px-4 py-10 text-center text-sm text-slate-400">불러오는 중</div>
        ) : rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-400">아직 등록된 발주처가 없습니다.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[12px] text-slate-500">
                <th className="px-4 py-2 font-medium">거래처</th>
                <th className="px-4 py-2 font-medium">메일 주소</th>
                <th className="px-4 py-2 font-medium">메모</th>
                <th className="px-4 py-2 font-medium">사용</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-b border-slate-50 last:border-0 ${r.active ? '' : 'opacity-50'}`}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{r.brand}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.email}</td>
                  <td className="px-4 py-2.5 text-[13px] text-slate-500">{r.note || ''}</td>
                  <td className="px-4 py-2.5">
                    <button
                      onClick={() => toggle(r)}
                      className={`rounded-full px-2.5 py-1 text-[12px] ${
                        r.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {r.active ? '사용 중' : '꺼짐'}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => remove(r)} className="text-[13px] text-slate-400 hover:text-rose-600">
                      지우기
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-slate-400">
        회사 PC 메일 수신기가 이 명단을 받아가 씁니다. 바꾼 내용은 다음 수신(5분 이내)부터 적용됩니다.
      </p>
    </div>
  )
}
