import { useEffect, useMemo, useState } from 'react'
import ExecutiveHeader from './components/ExecutiveHeader'
import Sidebar, { useVisibleMenuSections } from './components/Sidebar'
import TopNav from './components/TopNav'
import AccountSecurityPage from './pages/executive/AccountSecurityPage'
import AdPerformancePage from './pages/executive/AdPerformancePage'
import AttendanceAdminPage from './pages/executive/AttendanceAdminPage'
import BrandHealthPage from './pages/executive/BrandHealthPage'
import FieldDataInputPage from './pages/executive/FieldDataInputPage'
import PersonalTaskBoardPage from './pages/executive/PersonalTaskBoardPage'
import SchedulePage from './pages/executive/SchedulePage'
import CashFlowPage from './pages/executive/CashFlowPage'
import CashPositionPage from './pages/executive/CashPositionPage'
import CfoDashboardPage from './pages/executive/cfo/CfoDashboardPage'
import ChannelCredentialPage from './pages/executive/ChannelCredentialPage'
import ChannelOperationsPage from './pages/executive/ChannelOperationsPage'
import ChannelSalesPage from './pages/executive/ChannelSalesPage'
import ConsultingRevenuePage from './pages/executive/ConsultingRevenuePage'
import CustomerDatabasePage from './pages/executive/CustomerDatabasePage'
import CustomerInquiryPage from './pages/executive/CustomerInquiryPage'
import CustomerIntelligencePage from './pages/executive/CustomerIntelligencePage'
import SettlementSchedulePage from './pages/executive/SettlementSchedulePage'
import IncentiveManagementPage from './pages/executive/IncentiveManagementPage'
import KpiPerformancePage from './pages/executive/KpiPerformancePage'
import ChannelApiSettingsPage from './pages/executive/ChannelApiSettingsPage'
import DebtPage from './pages/executive/DebtPage'
import EmployeeManagementPage from './pages/executive/EmployeeManagementPage'
import EmployeePerformancePage from './pages/executive/EmployeePerformancePage'
import CEOStrategicDashboard from './pages/executive/CEOStrategicDashboard'
import ExecutiveSummary from './pages/executive/ExecutiveSummary'
import ExportPipelinePage from './pages/executive/ExportPipelinePage'
import InventoryRiskPage from './pages/executive/InventoryRiskPage'
import IssueBriefingPage from './pages/executive/IssueBriefingPage'
import MarketingAgentPage from './pages/executive/MarketingAgentPage'
import MarketingProjectBoardPage from './pages/executive/MarketingProjectBoardPage'
import MarketingStatusPage from './pages/executive/MarketingStatusPage'
import MenuOrderSettingsPage from './pages/executive/MenuOrderSettingsPage'
import OperatingExpensesPage from './pages/executive/OperatingExpensesPage'
import OrganizationManagementPage from './pages/executive/OrganizationManagementPage'
import PartnerManagementPage from './pages/executive/PartnerManagementPage'
import PartnerPaymentLedgerPage from './pages/executive/PartnerPaymentLedgerPage'
import PayrollPage from './pages/executive/PayrollPage'
import HrRosterPage from './pages/executive/HrRosterPage'
import SupplyPriceSheetPage from './pages/executive/SupplyPriceSheetPage'
import CustomerCrmPage from './pages/executive/CustomerCrmPage'
import HrLeavePage from './pages/executive/HrLeavePage'
import QuotationPage from './pages/executive/QuotationPage'
import PlatformAdminPage from './pages/executive/PlatformAdminPage'
import ProfitManagementPage from './pages/executive/ProfitManagementPage'
import ProductCostPage from './pages/executive/ProductCostPage'
import PromotionHistoryPage from './pages/executive/PromotionHistoryPage'
import PromotionMarginPage from './pages/executive/PromotionMarginPage'
import SupportProgramPage from './pages/executive/SupportProgramPage'
import BlogAutoPublishPage from './pages/executive/BlogAutoPublishPage'
import AIReviewCenterPage from './pages/executive/AIReviewCenterPage'
import CSAutoReplyPage from './pages/executive/CSAutoReplyPage'
import PaymentApprovalPage from './pages/executive/PaymentApprovalPage'
import PaymentRequestPage from './pages/executive/PaymentRequestPage'
import EApprovalPage from './pages/executive/EApprovalPage'
import PlatformOverviewPage from './pages/executive/PlatformOverviewPage'
import ProductForecastPage from './pages/executive/ProductForecastPage'
import ProductMovementPage from './pages/executive/ProductMovementPage'
import InventoryFlowPage from './pages/executive/InventoryFlowPage'
import InventoryForecastPage from './pages/executive/InventoryForecastPage'
import ProductProfitPage from './pages/executive/ProductProfitPage'
import ProductionManagementPage from './pages/executive/ProductionManagementPage'
import ReceivablesPage from './pages/executive/ReceivablesPage'
import ResourceLibraryPage from './pages/executive/ResourceLibraryPage'
import WorkInputPage from './pages/executive/WorkInputPage'
import WorkManagementPage from './pages/executive/WorkManagementPage'
import Settings from './pages/Settings'
import LoginPage from './pages/LoginPage'
import ControlTowerPage from './pages/common/ControlTowerPage'
import AgentActivityPage from './pages/common/AgentActivityPage'
import AgentControlRoomPage from './pages/common/AgentControlRoomPage'
import ContactLogPage from './pages/common/ContactLogPage'
import GroupBuyPage from './pages/common/GroupBuyPage'
import GroupBuyPartnerPage from './pages/common/GroupBuyPartnerPage'
import PartnerPortal from './pages/common/PartnerPortal'
import PlayAutoProductEditPage from './pages/executive/PlayAutoProductEditPage'
import WeeklyBizReportPage from './pages/common/WeeklyBizReportPage'
import TeamManagePage from './pages/common/TeamManagePage'
import PersonalMemoPage from './pages/common/PersonalMemoPage'
import ProductionOrdersPage from './pages/production/ProductionOrdersPage'
import ThreePlDashboardPage from './pages/logistics/ThreePlDashboardPage'
import PoPartnerPage from './pages/logistics/PoPartnerPage'
import ProductionCostPage from './pages/production/ProductionCostPage'
import StaffDashboardPage from './pages/staff/StaffDashboardPage'
import StaffProjectStatusPage from './pages/staff/StaffProjectStatusPage'
import StaffWorkReportPage from './pages/staff/StaffWorkReportPage'
import { getAuthToken, getSession, logout } from './api/authApi'
import { LOGIN_MODES } from './utils/loginModes'

const pages = {
  platform: PlatformOverviewPage,
  'control-tower': ControlTowerPage,
  'agent-activity': AgentActivityPage,
  'agent-control-room': AgentControlRoomPage,
  'contact-log': ContactLogPage,
  'group-buy': GroupBuyPage,
  'group-buy-partner': GroupBuyPartnerPage,
  'playauto-product-edit': PlayAutoProductEditPage,
  'weekly-biz-report': WeeklyBizReportPage,
  'team-manage': TeamManagePage,
  'my-memo': PersonalMemoPage,
  'production-orders': ProductionOrdersPage,
  '3pl-dispatch': ThreePlDashboardPage,
  'po-partners': PoPartnerPage,
  'production-costs': ProductionCostPage,
  'platform-admin': PlatformAdminPage,
  organization: OrganizationManagementPage,
  'staff-dashboard': StaffDashboardPage,
  'staff-work-report': StaffWorkReportPage,
  'staff-project-status': StaffProjectStatusPage,
  account: AccountSecurityPage,
  'attendance-admin': AttendanceAdminPage,
  'ceo-dashboard': CEOStrategicDashboard,
  'cfo-dashboard': CfoDashboardPage,
  summary: ExecutiveSummary,
  'cash-position': CashPositionPage,
  'supply-price': SupplyPriceSheetPage,
  'customer-crm': CustomerCrmPage,
  'cash-flow': CashFlowPage,
  'channel-credentials': ChannelCredentialPage,
  'customer-db': CustomerDatabasePage,
  'customer-intelligence': CustomerIntelligencePage,
  'customer-inquiry': CustomerInquiryPage,
  'channel-operations': ChannelOperationsPage,
  'product-profit': ProductProfitPage,
  'product-forecast': ProductForecastPage,
  'channel-sales': ChannelSalesPage,
  'consulting-revenue': ConsultingRevenuePage,
  receivables: ReceivablesPage,
  'resource-library': ResourceLibraryPage,
  'operating-expenses': OperatingExpensesPage,
  debts: DebtPage,
  employees: EmployeeManagementPage,
  'menu-order-settings': MenuOrderSettingsPage,
  'employee-performance': EmployeePerformancePage,
  'payment-request': PaymentRequestPage,
  'payment-approval': PaymentApprovalPage,
  'e-approval': EApprovalPage,
  'work-input': WorkInputPage,
  'work-management': WorkManagementPage,
  inventory: InventoryRiskPage,
  'issue-briefing': IssueBriefingPage,
  'product-movement': ProductMovementPage,
  'inventory-flow': InventoryFlowPage,
  'inventory-forecast': InventoryForecastPage,
  production: ProductionManagementPage,
  'export-pipeline': ExportPipelinePage,
  'marketing-status': MarketingStatusPage,
  'marketing-projects': MarketingProjectBoardPage,
  'promotion-margin': PromotionMarginPage,
  'promotion-history': PromotionHistoryPage,
  'marketing-agent': MarketingAgentPage,
  'ad-performance': AdPerformancePage,
  partners: PartnerManagementPage,
  'partner-payment': PartnerPaymentLedgerPage,
  'settlement-schedule': SettlementSchedulePage,
  'incentive-online': IncentiveManagementPage,
  'kpi-performance': KpiPerformancePage,
  'incentive-clients': IncentiveManagementPage,
  'incentive-summary': IncentiveManagementPage,
  'channel-api-settings': ChannelApiSettingsPage,
  payroll: PayrollPage,
  'hr-roster': HrRosterPage,
  'hr-leave': HrLeavePage,
  quotation: QuotationPage,
  'profit-management': ProfitManagementPage,
  'product-cost': ProductCostPage,
  'blog-auto-publish': BlogAutoPublishPage,
  'ai-review-center': AIReviewCenterPage,
    'cs-auto-reply': CSAutoReplyPage,
  'support-programs': SupportProgramPage,
  'brand-health': BrandHealthPage,
  'field-data-input': FieldDataInputPage,
    'personal-task-board': PersonalTaskBoardPage,
  'schedule-board': SchedulePage,
  settings: Settings,
}

// 휴대폰 아래쪽 탭. menu 는 페이지가 아니라 서랍을 여는 버튼이다(id: '__menu').
const mobileTabs = [
  { id: 'platform', label: '홈', icon: 'apps' },
  { id: 'schedule-board', label: '일정', icon: 'event_note' },
  { id: 'channel-sales', label: '매출', icon: 'leaderboard' },
  { id: 'settlement-schedule', label: '정산', icon: 'payments' },
  { id: '__menu', label: '전체메뉴', icon: 'menu' },
]

// 새 배포 감지: 5분마다 index.html의 번들 해시를 확인해 바뀌면 새로고침 안내
function UpdateNotice() {
  const [updateAvailable, setUpdateAvailable] = useState(false)

  useEffect(() => {
    const currentSrc = document.querySelector('script[src*="assets/index-"]')?.getAttribute('src')
    if (!currentSrc) return undefined
    const check = async () => {
      try {
        const html = await fetch('/index.html', { cache: 'no-store' }).then((r) => r.text())
        const match = html.match(/assets\/index-[\w-]+\.js/)
        if (match && !currentSrc.includes(match[0])) setUpdateAvailable(true)
      } catch { /* 네트워크 오류 무시 */ }
    }
    const id = setInterval(check, 5 * 60 * 1000)
    return () => clearInterval(id)
  }, [])

  if (!updateAvailable) return null
  return (
    <div className="fixed inset-x-0 bottom-4 z-[100] flex justify-center px-4">
      <div className="flex items-center gap-3 rounded-full bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-xl">
        <span className="material-symbols-outlined text-lg text-sky-400">rocket_launch</span>
        새 버전이 배포되었습니다
        <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-sky-500 px-4 py-1.5 font-black text-white hover:bg-sky-400">
          새로고침
        </button>
      </div>
    </div>
  )
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 767px)').matches
  })

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(media.matches)
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  return isMobile
}

function MobileLayout({ activePage, setPage, session, userRole, sections = [] }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuQuery, setMenuQuery] = useState('')
  const PageComponent = pages[activePage] || PlatformOverviewPage

  useEffect(() => {
    if (!menuOpen) return
    const handler = (e) => {
      if (!e.target.closest('.mobile-drawer')) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', handler)
    return () => document.removeEventListener('pointerdown', handler)
  }, [menuOpen])

  // 서랍 메뉴는 PC 사이드바와 같은 목록(visibleSections)을 쓴다.
  // 예전에는 여기에 17개를 손으로 적어 둬서, 새 메뉴를 만들어도 휴대폰에서는 안 보였고
  // 직원에게 보이면 안 되는 메뉴(CFO 재무관리 등)가 그대로 떠 있었다.
  const menuSections = useMemo(() => {
    const q = menuQuery.trim().toLowerCase()
    const base = sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => pages[item.id]),
      }))
      .filter((section) => section.items.length > 0)
    if (!q) return base
    return base
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.label.toLowerCase().includes(q)),
      }))
      .filter((section) => section.items.length > 0)
  }, [sections, menuQuery])

  const openMenu = () => { setMenuQuery(''); setMenuOpen(true) }

  // 서랍이 열려 있으면 탭바는 어두운 막(z-50) 아래라 눌리지 않는다.
  // 닫을 때는 ✕ 또는 어두운 쪽을 누른다.
  const handleTab = (tabId) => {
    if (tabId === '__menu') { openMenu(); return }
    setMenuOpen(false)
    setPage(tabId)
  }

  return (
    <div className="app-light flex h-dvh flex-col bg-slate-50 text-slate-900" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <UpdateNotice />
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 shadow-sm" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
        <button
          type="button"
          className="mobile-drawer flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          onClick={openMenu}
          aria-label="메뉴 열기"
        >
          <span className="material-symbols-outlined text-2xl">menu</span>
        </button>
        <div className="text-center">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-600">Naeil Group</p>
          <p className="text-sm font-black text-slate-950">Business Platform</p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-500 text-sm font-black text-white">
          {(session?.displayName || session?.username || 'A').slice(0, 1).toUpperCase()}
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="mobile-drawer flex h-full w-72 flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-sky-600">Naeil Group</p>
                <p className="text-base font-black text-slate-950">Business Platform</p>
              </div>
              <button type="button" onClick={() => setMenuOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500 text-sm font-black text-white">
                {(session?.displayName || session?.username || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-950">{session?.displayName || session?.username}</p>
                <p className="text-xs text-slate-500">{session?.department || ''}</p>
              </div>
            </div>
            <div className="border-b border-slate-200 px-3 py-2">
              <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3">
                <span className="material-symbols-outlined text-lg text-slate-400">search</span>
                <input
                  value={menuQuery}
                  onChange={(e) => setMenuQuery(e.target.value)}
                  placeholder="메뉴 검색 (예: 일정, 매출)"
                  className="w-full bg-transparent py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
                />
                {menuQuery && (
                  <button type="button" onClick={() => setMenuQuery('')}
                    className="material-symbols-outlined text-lg text-slate-400">close</button>
                )}
              </div>
            </div>
            <nav className="flex-1 overflow-y-auto py-1">
              {menuSections.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-slate-400">찾는 메뉴가 없습니다.</p>
              )}
              {menuSections.map((section) => (
                <div key={section.id} className="pb-1">
                  <p className="bg-slate-50 px-4 py-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                    {section.title}
                  </p>
                  {section.items.map((item) => {
                    const isActive = activePage === item.id
                    return (
                      <button key={`${section.id}-${item.id}`} type="button"
                        onClick={() => { setPage(item.id); setMenuOpen(false) }}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold transition-colors ${isActive ? 'bg-sky-500 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
                        <span className="material-symbols-outlined shrink-0 text-xl">{item.icon}</span>
                        <span className="min-w-0 flex-1 break-keep">{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <button type="button"
                onClick={async () => { await logout(); window.location.reload() }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-3 text-sm font-black text-slate-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-lg">logout</span>
                로그아웃
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMenuOpen(false)} />
        </div>
      )}

      <main className="flex-1 overflow-y-auto px-3 py-4" style={{ paddingBottom: '88px' }}>
        <PageComponent
          onNavigate={(id) => { setPage(id); setMenuOpen(false) }}
          username={session?.username}
          displayName={session?.displayName}
          department={session?.department}
          positionName={session?.positionName}
          role={userRole}
          accessPermissions={session?.allowedMenuSections}
        />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-sm" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="grid h-16 grid-cols-5">
          {mobileTabs.map((tab) => {
            const active = tab.id === '__menu' ? menuOpen : activePage === tab.id
            return (
              <button key={tab.id} type="button"
                onClick={() => handleTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-none text-[11px] font-medium transition-colors ${active ? 'text-sky-600' : 'text-slate-400 hover:text-slate-600'}`}>
                <span className={`material-symbols-outlined text-[22px] ${active ? 'filled' : ''}`}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

export default function App() {
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true)
  const [page, setPage] = useState('platform')
  const [activeSectionId, setActiveSectionId] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [session, setSession] = useState(null)
  const isMobile = useIsMobile()
  const visibleSections = useVisibleMenuSections({
    role: session?.role ?? 'EMPLOYEE',
    department: session?.department,
    allowedMenuSections: session?.allowedMenuSections,
  })

  useEffect(() => {
    const token = getAuthToken()
    if (!token) {
      setSession(null)
      setAuthLoading(false)
      return
    }
    getSession()
      .then((data) => {
        if (data?.authenticated) {
          setSession(data)
        } else {
          setSession(null)
        }
      })
      .catch(() => setSession(null))
      .finally(() => setAuthLoading(false))
    const handleUnauthorized = () => { setSession(null); setAuthLoading(false) }
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [])

  useEffect(() => {
    const openDatePicker = (event) => {
      const input = event.target?.closest?.('[data-date-trigger]')?.querySelector?.('input[type="date"]')
      if (input) {
        try { input.showPicker?.() } catch {}
      }
    }
    document.addEventListener('pointerenter', openDatePicker, true)
    document.addEventListener('pointerdown', openDatePicker, true)
    return () => {
      document.removeEventListener('pointerenter', openDatePicker, true)
      document.removeEventListener('pointerdown', openDatePicker, true)
    }
  }, [])

  const handleLogout = async () => {
    await logout()
    setSession(null)
    setPage('platform')
  }

  const handleLogin = (nextSession) => {
    setSession(nextSession)
    setPage(nextSession?.loginSurface === LOGIN_MODES.PLATFORM ? 'platform-admin' : 'platform')
  }

  // 외부용 파트너 전용 페이지 — 로그인 없이 ?partner=<토큰> 주소로 열린다.
  const partnerToken = new URLSearchParams(window.location.search).get('partner')
  if (partnerToken) return <PartnerPortal token={partnerToken} />

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900">
        <div className="text-center">
          <p className="text-xs font-black uppercase tracking-[0.24em] text-sky-600">Naeil Platform</p>
          <p className="mt-4 text-2xl font-black">접속 상태를 확인하는 중입니다.</p>
        </div>
      </main>
    )
  }

  if (!session) return <LoginPage onLogin={handleLogin} />

  const userRole = session.role ?? 'EMPLOYEE'

  if (isMobile) {
    return (
      <MobileLayout
        activePage={page}
        setPage={setPage}
        session={session}
        userRole={userRole}
        sections={visibleSections}
      />
    )
  }

  const PageComponent = pages[page] || PlatformOverviewPage

  const handleNavigate = (id) => {
    setPage(id)
    const owningSection = visibleSections.find((section) => section.items.some((item) => item.id === id))
    if (owningSection) setActiveSectionId(owningSection.id)
  }

  const handleSelectSection = (sectionId) => {
    setActiveSectionId(sectionId)
    setIsSidebarExpanded(true)
  }

  const effectiveSectionId = visibleSections.some((section) => section.id === activeSectionId)
    ? activeSectionId
    : (visibleSections.find((section) => section.items.some((item) => item.id === page))?.id ?? visibleSections[0]?.id ?? null)

  return (
    <div className="app-light flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      <TopNav
        sections={visibleSections}
        activeSectionId={effectiveSectionId}
        onSelectSection={handleSelectSection}
      />
      <UpdateNotice />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activePage={page}
          onNavigate={handleNavigate}
          isExpanded={isSidebarExpanded}
          onToggle={() => setIsSidebarExpanded((value) => !value)}
          username={session.username}
          displayName={session.displayName}
          department={session.department}
          role={userRole}
          onLogout={handleLogout}
          sections={visibleSections}
          activeSectionId={effectiveSectionId}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          <ExecutiveHeader
            username={session.username}
            displayName={session.displayName}
            session={session}
            onLogout={handleLogout}
            onNavigate={handleNavigate}
            userRole={userRole}
          />
          <main className="flex-1 overflow-y-auto px-6 py-6">
            <PageComponent
              onNavigate={handleNavigate}
              username={session.username}
              displayName={session.displayName}
              department={session.department}
              positionName={session.positionName}
              role={userRole}
              accessPermissions={session.allowedMenuSections}
            />
          </main>
        </div>
      </div>
    </div>
  )
}
