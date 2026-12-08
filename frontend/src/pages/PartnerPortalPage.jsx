import { useCallback, useEffect, useState } from 'react'
import PartnerPortalView from './common/PartnerPortalView'
import { getPortal, requestPayout } from '../api/groupBuyPartnerApi'

/** 외부용 — 로그인 없이 ?partner=<토큰> 주소로 열리는 파트너 전용 페이지. */
export default function PartnerPortalPage({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await getPortal(token))
      setError('')
    } catch (e) {
      setError(e?.response?.data?.message || '페이지를 열 수 없습니다. 주소를 다시 확인해 주세요.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { load() }, [load])

  const handleRequest = async () => {
    setBusy(true)
    try {
      const result = await requestPayout(token)
      setNotice(`입금 요청이 접수되었습니다. 원천징수 ${Number(result.withholdingTax).toLocaleString('ko-KR')}원을 뺀 ${Number(result.netAmount).toLocaleString('ko-KR')}원이 입금될 예정입니다.`)
      await load()
    } catch (e) {
      setNotice(e?.response?.data?.message || '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-black text-slate-500">불러오는 중입니다…</p>
      </main>
    )
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="text-center">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">NAEIL GROUP</p>
          <p className="mt-3 text-lg font-black text-slate-900">{error}</p>
          <p className="mt-2 text-sm font-bold text-slate-500">담당자에게 새 주소를 요청해 주세요.</p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <PartnerPortalView data={data} onRequest={handleRequest} busy={busy} notice={notice} />
    </main>
  )
}
