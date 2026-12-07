import { useEffect, useState } from 'react'
import { getMenuConfig } from '../api/settingsApi'
import { getAllowedMenus, parseAccessPermissions } from '../utils/accessPermissions'

const departmentAliases = {
  salesSupport: ['영업지원', '운영', '물류', '생산', 'CS'],
  marketing: ['마케팅', '마케팅팀', '온라인MD', 'MD', '콘텐츠', '광고'],
  accounting: ['회계', '재무', '경리', '정산'],
  sales: ['영업', '해외영업', '수출', '컨설팅', 'B2B'],
}

export const SIDEBAR_MENU_ORDER_KEY = 'sidebar_menu_order_v2'

export const defaultMenuSections = [
  {
    id: 'ops',
    title: '운영',
    group: 'staff',
    departments: ['all'],
    items: [
      { id: 'platform', icon: 'apps', label: '업무 홈', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'], emphasis: true },
      { id: 'control-tower', icon: 'space_dashboard', label: '종합 상황판', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'agent-control-room', icon: 'monitoring', label: 'AI 관제실', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE', 'HR_MANAGER'] },
      { id: 'agent-activity', icon: 'smart_toy', label: 'AI 에이전트 활동', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE', 'HR_MANAGER'] },
      { id: 'weekly-biz-report', icon: 'summarize', label: '주간 업무 보고', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'field-data-input', icon: 'edit_note', label: '실무 입력 (매출·광고비·재고·비용)', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'contact-log', icon: 'forum', label: '상담·미팅 기록', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE', 'HR_MANAGER'] },
      { id: 'my-memo', icon: 'edit_note', label: '내 업무 메모', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
    ],
  },
  {
    id: 'sales-stock',
    title: '판매 · 재고',
    group: 'staff',
    departments: ['all'],
    items: [
      { id: 'channel-sales', icon: 'leaderboard', label: '실시간 매출', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'inventory', icon: 'warehouse', label: '재고 현황', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'customer-crm', icon: 'campaign', label: '구매주기 마케팅 (실행)', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
    ],
  },
  {
    id: 'management',
    title: '경영 · 관리',
    group: 'executive',
    // 임원·관리자 전용. 일반 직원에게는 섹션 자체가 보이지 않는다.
    departments: ['manager'],
    items: [
      { id: 'cash-position', icon: 'sync_alt', label: '자금 현황 (한눈에)', roles: ['EXECUTIVE', 'MANAGER'] },
      { id: 'payroll', icon: 'payments', label: '급여 · 임금', roles: ['EXECUTIVE', 'MANAGER', 'HR_MANAGER'] },
    ],
  },
  {
    id: 'system',
    title: '시스템',
    group: 'staff',
    departments: ['all'],
    items: [
      { id: 'account', icon: 'account_circle', label: '내 계정', roles: ['EXECUTIVE', 'MANAGER', 'EMPLOYEE'] },
      { id: 'channel-api-settings', icon: 'api', label: '채널 API 관리', roles: ['EXECUTIVE', 'MANAGER'] },
      { id: 'menu-order-settings', icon: 'swap_vert', label: '카테고리 이동', roles: ['EXECUTIVE'] },
      { id: 'settings', icon: 'settings', label: '설정', roles: ['EXECUTIVE'] },
    ],
  },
]

export function getOrderedMenuSections() {
  let order = null
  try {
    order = JSON.parse(localStorage.getItem(SIDEBAR_MENU_ORDER_KEY) || 'null')
  } catch {
    order = null
  }

  const sectionById = new Map(defaultMenuSections.map((section) => [section.id, section]))
  const itemById = new Map(defaultMenuSections.flatMap((section) => section.items.map((item) => [item.id, item])))
  const orderedSectionIds = Array.isArray(order?.sections) ? order.sections.filter((id) => sectionById.has(id)) : []
  const sectionIds = [
    ...orderedSectionIds,
    ...defaultMenuSections.map((section) => section.id).filter((id) => !orderedSectionIds.includes(id)),
  ]
  const savedItems = order?.items && typeof order.items === 'object' ? order.items : {}
  const assignedItemIds = new Set(Object.values(savedItems).flat().filter((id) => itemById.has(id)))

  return sectionIds.map((sectionId) => {
    const section = sectionById.get(sectionId)
    const orderedItemIds = Array.isArray(savedItems[sectionId]) ? savedItems[sectionId] : []
    const itemIds = [
      ...orderedItemIds.filter((id) => itemById.has(id)),
      ...section.items.map((item) => item.id).filter((id) => !assignedItemIds.has(id) && !orderedItemIds.includes(id)),
    ]
    return { ...section, items: itemIds.map((itemId) => itemById.get(itemId)).filter(Boolean) }
  })
}

const roleLabels = {
  EXECUTIVE: '대표 / 임원',
  MANAGER: '관리자',
  EMPLOYEE: '직원',
  HR_MANAGER: '인사담당자',
}

function normalizeDepartment(value) {
  return String(value || '').replace(/\s+/g, '').toLowerCase()
}

function matchesDepartment(sectionDepartments, department, role) {
  if (sectionDepartments.includes('all')) return true
  if (role === 'EXECUTIVE') return true
  if (role === 'MANAGER') return !sectionDepartments.includes('executive')
  // HR 담당자는 관리자 범위의 섹션까지 볼 수 있어야 한다.
  // (급여 · 임금이 임원·관리자 전용 섹션에 들어가 있기 때문)
  // 임원 전용 섹션은 그대로 차단되고, 실제 항목 노출은 각 항목의 roles 가 결정한다.
  if (role === 'HR_MANAGER') return !sectionDepartments.includes('executive')
  if (!department) return !sectionDepartments.includes('executive') && !sectionDepartments.includes('manager')

  const normalized = normalizeDepartment(department)
  return sectionDepartments.some((key) => {
    const aliases = departmentAliases[key] || []
    return aliases.some((alias) => normalized.includes(normalizeDepartment(alias)))
  })
}

function isItemAllowed(itemId, allowedMenuIds) {
  if (!Array.isArray(allowedMenuIds)) return true
  return allowedMenuIds.includes(itemId)
}

function MenuLabel({ isExpanded, children }) {
  return (
    <span className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${isExpanded ? 'w-auto opacity-100' : 'w-0 opacity-0'}`}>
      {children}
    </span>
  )
}

function getMenuOverrides() {
  try {
    const saved = localStorage.getItem('menu_config_overrides')
    return saved ? JSON.parse(saved) : {}
  } catch {
    return {}
  }
}

export function useVisibleMenuSections({ role = 'EXECUTIVE', department, allowedMenuSections = null }) {
  const [, setMenuVersion] = useState(0)

  useEffect(() => {
    const refresh = () => setMenuVersion((v) => v + 1)
    window.addEventListener('storage', refresh)
    window.addEventListener('sidebar:menu-order-updated', refresh)
    window.addEventListener('sidebar:menu-config-updated', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('sidebar:menu-order-updated', refresh)
      window.removeEventListener('sidebar:menu-config-updated', refresh)
    }
  }, [])

  useEffect(() => {
    getMenuConfig()
      .then((response) => {
        const overrides = response.data?.overrides
        const order = response.data?.order
        if (overrides && typeof overrides === 'object') {
          localStorage.setItem('menu_config_overrides', JSON.stringify(overrides))
        }
        if (order && typeof order === 'object') {
          localStorage.setItem(SIDEBAR_MENU_ORDER_KEY, JSON.stringify(order))
        }
        setMenuVersion((value) => value + 1)
      })
      .catch(() => {})
  }, [])

  const allowedMenuIds = role === 'EXECUTIVE'
    ? null
    : getAllowedMenus(parseAccessPermissions(allowedMenuSections))
  const hasItemLevelPermissions = Array.isArray(allowedMenuIds)
  const overrides = getMenuOverrides()

  return getOrderedMenuSections()
    .map((section) => {
      const sectionOverride = overrides[section.id] || {}
      if (sectionOverride.deleted || sectionOverride.hidden) return null
      if (sectionOverride.private && role !== 'EXECUTIVE') return null
      if (!matchesDepartment(section.departments, department, role)) return null

      let items = section.items
        .map((item) => {
          const itemOverride = overrides[item.id] || {}
          if (itemOverride.deleted || itemOverride.hidden) return null
          if (itemOverride.private && role !== 'EXECUTIVE') return null
          const merged = { ...item }
          if (itemOverride.label) merged.label = itemOverride.label
          if (itemOverride.bold) merged.bold = true
          return merged
        })
        .filter(Boolean)
        .filter((item) => item.roles.includes(role)
          || (role === 'HR_MANAGER' && item.roles.includes('EMPLOYEE'))
          || (hasItemLevelPermissions && isItemAllowed(item.id, allowedMenuIds)))

      if (hasItemLevelPermissions) {
        items = items.filter((item) => isItemAllowed(item.id, allowedMenuIds))
      }
      if (items.length === 0) return null
      const sectionWithOverride = sectionOverride.label ? { ...section, title: sectionOverride.label } : section
      return { ...sectionWithOverride, items }
    })
    .filter(Boolean)
}

export default function Sidebar({
  isExpanded,
  onToggle,
  activePage,
  onNavigate,
  username,
  displayName,
  department,
  role = 'EXECUTIVE',
  onLogout,
  sections = [],
  activeSectionId = null,
}) {
  const personalBaseLabel = displayName || username || '내'

  const activeSection =
    sections.find((section) => section.id === activeSectionId) ||
    sections.find((section) => section.items.some((item) => item.id === activePage)) ||
    sections[0] ||
    null

  return (
    <aside className={`relative z-30 flex h-full shrink-0 flex-col border-r border-slate-200 bg-white text-slate-600 shadow-sm transition-all duration-300 ${isExpanded ? 'w-72' : 'w-20'}`}>
      <div className={`flex items-center px-3 py-4 ${isExpanded ? 'justify-between' : 'justify-center'}`}>
        {isExpanded && activeSection && (
          <span className="truncate px-2 text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">{activeSection.title}</span>
        )}
        <button type="button" onClick={onToggle} className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-950" aria-label={isExpanded ? '사이드바 접기' : '사이드바 펼치기'}>
          <span className="material-symbols-outlined">{isExpanded ? 'menu_open' : 'menu'}</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-1">
        {activeSection && (
          <div className="space-y-1">
            {activeSection.items.map((item) => {
              const isActive = activePage === item.id
              const isBold = item.bold || item.emphasis
              return (
                <a
                  key={`${activeSection.id}-${item.id}`}
                  href="#"
                  onClick={(event) => {
                    event.preventDefault()
                    onNavigate(item.id)
                  }}
                  className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition-colors ${isBold ? 'font-black' : 'font-bold'} ${isActive ? 'bg-sky-500 text-white shadow-sm' : isBold ? 'text-slate-900 hover:bg-slate-100 hover:text-slate-950' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'}`}
                >
                  <span className="material-symbols-outlined shrink-0 text-xl">{item.icon}</span>
                  <MenuLabel isExpanded={isExpanded}>{item.personal ? `${personalBaseLabel} / ${item.personalSuffix || item.label}` : item.label}</MenuLabel>
                </a>
              )
            })}
          </div>
        )}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className={`flex rounded-lg bg-slate-50 p-3 ${isExpanded ? 'items-center justify-between gap-3' : 'justify-center'}`}>
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500 text-sm font-black text-white">
              {(displayName || username || 'A').slice(0, 1).toUpperCase()}
            </div>
            {isExpanded && (
              <div className="min-w-0">
                <p className="truncate text-xs font-black text-slate-950">{displayName || username || 'admin'}</p>
                <p className="text-[11px] font-bold text-slate-500">{department ? `${department} · ${roleLabels[role] || role}` : roleLabels[role] || role}</p>
              </div>
            )}
          </div>
          {isExpanded && (
            <button type="button" onClick={onLogout} className="rounded-lg px-3 py-2 text-xs font-black text-slate-500 transition-colors hover:bg-white hover:text-slate-950">
              로그아웃
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
// build: 1781252773189
