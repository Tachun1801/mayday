import { Suspense, lazy, useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { SystemStatus } from '../features/system/SystemStatus.jsx'
import {
  canAccessAnalytics,
  canAccessEmr,
  canAccessFacilities,
  canAccessQueue,
  isSessionActive,
  hasAllowedAction,
  isAdminRole,
  isDoctorRole,
  isNurseRole,
  sessionHome,
} from '../features/auth/session.js'
import { SessionProvider } from '../features/auth/SessionProvider.jsx'
import { useSession } from '../features/auth/context.js'
import { LoginPage } from '../features/auth/LoginPage.jsx'
import { SignupPage } from '../features/auth/SignupPage.jsx'
import { AppIcon } from '../shared/ui/icons.jsx'
import { UserAvatarBadge } from '../shared/ui/UserAvatarBadge.jsx'
import { QuickSearchModal } from '../shared/ui/QuickSearchModal.jsx'
import { ToastProvider } from '../shared/ui/Toast.jsx'
import { formatStaffAssignment, useWorkspaceCounters } from '../shared/use-workspace-counters.js'
import { EMR_DRAFT_STORAGE_PREFIX } from '../features/emr/emr-state.js'

const lazyNamed = (loader, name) => lazy(() => loader().then((mod) => ({ default: mod[name] })))
const PatientWorkspace = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientWorkspace')
const PatientHome = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientHome')
const ForgotPasswordPage = lazyNamed(() => import('../features/auth/ForgotPasswordPage.jsx'), 'ForgotPasswordPage')
const ProfilePage = lazyNamed(() => import('../features/auth/ProfilePage.jsx'), 'ProfilePage')
const NewIntakePage = lazyNamed(() => import('../features/patients/NewIntakePage.jsx'), 'NewIntakePage')
const PatientsPage = lazyNamed(() => import('../features/patients/PatientsPage.jsx'), 'PatientsPage')
const PatientPage = lazyNamed(() => import('../features/patients/PatientsPage.jsx'), 'PatientPage')
const FirstContactPage = lazyNamed(() => import('../features/patients/FirstContactPage.jsx'), 'FirstContactPage')
const ConsultationQueuePage = lazyNamed(() => import('../features/patients/ConsultationQueuePage.jsx'), 'ConsultationQueuePage')
const FacilitiesPage = lazyNamed(() => import('../features/facilities/FacilitiesPage.jsx'), 'FacilitiesPage')
const RecordsPage = lazyNamed(() => import('../features/medical-records/RecordsPage.jsx'), 'RecordsPage')
const RecordPage = lazyNamed(() => import('../features/medical-records/RecordsPage.jsx'), 'RecordPage')
const VisitPage = lazyNamed(() => import('../features/medical-records/ClinicalHistory.jsx'), 'VisitPage')
const EmrWorkstationPage = lazyNamed(() => import('../features/emr/EmrWorkstationPage.jsx'), 'EmrWorkstationPage')
const AnalyticsPage = lazyNamed(() => import('../features/analytics/AnalyticsPage.jsx'), 'AnalyticsPage')
const AdminPage = lazyNamed(() => import('../features/admin/AdminPage.jsx'), 'AdminPage')
const DrugsPage = lazyNamed(() => import('../features/catalogs/DrugsPage.jsx'), 'DrugsPage')
const NotificationsPage = lazyNamed(() => import('../features/notifications/NotificationsPage.jsx'), 'NotificationsPage')
const TemplatesPage = lazyNamed(() => import('../features/forms/TemplatesPage.jsx'), 'TemplatesPage')
const PatientConsultationPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientConsultationPage')
const PatientRecords = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientRecords')
const PatientRecordPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientRecordPage')
const PatientScreeningPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientScreeningPage')
const PatientUasPage = lazyNamed(() => import('../features/patient-portal/PatientUas.jsx'), 'PatientUasPage')

export function Workspace({ countersOverride = null }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { session, signOut } = useSession()
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const isEmrRoute = Boolean(useMatch('/emr/*'))
  const active = isSessionActive(session) && Boolean(session?.user?.staff_id)
  const counters = useWorkspaceCounters(countersOverride, { enabled: active })
  const canQuickSearch = active && !isAdminRole(session.user) && (
    hasAllowedAction(session.user, 'patients.read') || hasAllowedAction(session.user, 'records.read')
  )
  useEffect(() => {
    if (!canQuickSearch) return undefined
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canQuickSearch])

  if (!isSessionActive(session)) return <Navigate to="/login" replace state={{ from: location }} />
  if (!session.user.staff_id) return <Navigate to={sessionHome(session.user)} replace />
  const user = session.user
  const adminRole = isAdminRole(user)
  const doctorRole = isDoctorRole(user)
  const nurseRole = isNurseRole(user)
  const canPatients = hasAllowedAction(user, 'patients.read')
  const canQueue = canAccessQueue(user)
  const canRecords = hasAllowedAction(user, 'records.read')
  const canAdminCancelRecords = hasAllowedAction(user, 'accounts.write')
  const canEmr = canAccessEmr(user)
  const canFacilities = canAccessFacilities(user)
  const canCatalogs = hasAllowedAction(user, 'catalogs.read')
  const canAdmin = hasAllowedAction(user, 'accounts.read') || hasAllowedAction(user, 'permissions.read')
  const canAnalytics = canAccessAnalytics(user)
  const brandTarget = sessionHome(user)
  const assignmentSubtitle = formatStaffAssignment(counters.staff_assignment)
  const roleBadgeLabel = user.role_display_name || 'Khu vực nhân viên y tế'

  let roleNavigation
  if (doctorRole) {
    const hasDoctorGroup = canEmr || canPatients || canCatalogs || canAnalytics
    roleNavigation = (
      <>
        {hasDoctorGroup && <span className="nav-group-title">Khám chữa bệnh</span>}
        {canEmr && (
          <NavLink to="/emr">
            <AppIcon name="stethoscope" />
            Bàn khám EMR
            {counters.pending_consultations > 0 && (
              <span className="nav-count-badge nav-count-badge--amber">{counters.pending_consultations}</span>
            )}
          </NavLink>
        )}
        {canPatients && <NavLink to="/patients"><AppIcon name="patients" />Bệnh nhân</NavLink>}
        {canCatalogs && <NavLink to="/templates"><AppIcon name="templates" />Biểu mẫu khám</NavLink>}
        {canAnalytics && <NavLink to="/analytics"><AppIcon name="analytics" />Thống kê</NavLink>}
      </>
    )
  } else if (adminRole) {
    const hasAdminSystemGroup = canAdmin || canFacilities || canCatalogs
    const hasAdminMonitorGroup = canAnalytics || canAdminCancelRecords
    roleNavigation = (
      <>
        {hasAdminSystemGroup && <span className="nav-group-title">Quản trị hệ thống</span>}
        {canAdmin && <NavLink to="/admin"><AppIcon name="admin" />Quản trị</NavLink>}
        {canFacilities && <NavLink to="/facilities"><AppIcon name="facilities" />Cơ sở y tế</NavLink>}
        {canCatalogs && <NavLink to="/drugs"><AppIcon name="drugs" />Thuốc</NavLink>}
        {canCatalogs && <NavLink to="/templates"><AppIcon name="templates" />Biểu mẫu</NavLink>}
        {hasAdminMonitorGroup && <span className="nav-group-title">Giám sát</span>}
        {canAnalytics && <NavLink to="/analytics"><AppIcon name="analytics" />Thống kê</NavLink>}
        {canAdminCancelRecords && <NavLink to="/medical-records"><AppIcon name="records" />Hủy hồ sơ nhầm</NavLink>}
      </>
    )
  } else if (nurseRole) {
    const hasNurseGroup = canPatients || canQueue || canRecords
    roleNavigation = (
      <>
        {hasNurseGroup && <span className="nav-group-title">Hỗ trợ lâm sàng</span>}
        {canPatients && <NavLink to="/patients"><AppIcon name="patients" />Bệnh nhân</NavLink>}
        {canQueue && (
          <NavLink to="/consultations/queue">
            <AppIcon name="queue" />
            Hàng đợi chờ khám
            {counters.pending_consultations > 0 && (
              <span className="nav-count-badge nav-count-badge--amber">{counters.pending_consultations}</span>
            )}
          </NavLink>
        )}
        {canRecords && <NavLink to="/medical-records"><AppIcon name="records" />Tra cứu hồ sơ</NavLink>}
      </>
    )
  } else {
    const hasClinicalGroup = canEmr || canPatients || canQueue || canRecords || canAnalytics
    const hasOrgGroup = canFacilities || canCatalogs || canAdmin
    roleNavigation = (
      <>
        {hasClinicalGroup && <span className="nav-group-title">Lâm sàng</span>}
        {canEmr && <NavLink to="/emr"><AppIcon name="stethoscope" />Bàn khám EMR</NavLink>}
        {canPatients && <NavLink to="/patients"><AppIcon name="patients" />Bệnh nhân</NavLink>}
        {canQueue && (
          <NavLink to="/consultations/queue">
            <AppIcon name="queue" />
            Hàng đợi tiếp nhận
            {counters.pending_consultations > 0 && (
              <span className="nav-count-badge nav-count-badge--amber">{counters.pending_consultations}</span>
            )}
          </NavLink>
        )}
        {canRecords && <NavLink to="/medical-records"><AppIcon name="records" />Hồ sơ bệnh án</NavLink>}
        {canAnalytics && <NavLink to="/analytics"><AppIcon name="analytics" />Phân tích &amp; Thống kê</NavLink>}
        {hasOrgGroup && <span className="nav-group-title">Danh mục &amp; Tổ chức</span>}
        {canAdmin && <NavLink to="/admin"><AppIcon name="admin" />Quản trị</NavLink>}
        {canFacilities && <NavLink to="/facilities"><AppIcon name="facilities" />Cơ sở y tế</NavLink>}
        {canCatalogs && <NavLink to="/drugs"><AppIcon name="drugs" />Danh mục thuốc</NavLink>}
        {canCatalogs && <NavLink to="/templates"><AppIcon name="templates" />Biểu mẫu động</NavLink>}
      </>
    )
  }
  return (
    <div className="workspace">
      <aside className="workspace-topbar">
        <div className="brand-row">
          <Link className="brand" to={brandTarget} onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><AppIcon name="brand" size={18} /></span>
            <span>DrMayDay</span>
          </Link>
          <button
            type="button"
            className="secondary mobile-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="staff-sidebar-drawer"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? 'Đóng menu' : 'Menu'}
          </button>
        </div>
        <div id="staff-sidebar-drawer" className={`sidebar-drawer ${menuOpen ? 'is-open' : ''}`} onClick={(event) => { if (event.target.closest('a')) setMenuOpen(false) }}>
          <nav aria-label="Điều hướng chính">
            {roleNavigation}
            <span className="nav-group-title">Cá nhân</span>
            <NavLink to="/notifications">
              <AppIcon name="notifications" />
              Thông báo
              {counters.unread_notifications > 0 && (
                <span className="nav-count-badge">{counters.unread_notifications}</span>
              )}
            </NavLink>
            <NavLink to="/profile"><AppIcon name="profile" />Tài khoản</NavLink>
          </nav>
          <div className="sidebar-footer">
            {canQuickSearch && (
              <button
                type="button"
                className="quick-search-trigger"
                onClick={() => {
                  setMenuOpen(false)
                  setSearchOpen(true)
                }}
                aria-label="Tìm kiếm nhanh hồ sơ và bệnh nhân"
              >
                <AppIcon name="search" size={16} />
                <span className="quick-search-label">Tìm nhanh…</span>
              </button>
            )}
            <div className="user-badge-card user-badge-with-avatar">
              <UserAvatarBadge fullName={session.user.full_name} hasAvatar={Boolean(session.user.has_avatar)} token={session.token} revision={session.user.avatar_revision || 0} />
              <div className="user-badge-meta">
                <p className="eyebrow">{roleBadgeLabel}</p>
                <p className="user-badge-name">{session.user.full_name}</p>
                {assignmentSubtitle && <span className="staff-assignment-sub">{assignmentSubtitle}</span>}
              </div>
            </div>
            {session.user.patient_id && (
              <Link className="workspace-switch-link" to="/portal" title="Chuyển sang khu vực bệnh nhân">
                <AppIcon name="switch" size={16} />
                <span>Chuyển sang khu vực bệnh nhân</span>
              </Link>
            )}
            <button
              className="secondary topbar-logout-btn"
              type="button"
              onClick={() => {
                try {
                  if (typeof sessionStorage !== 'undefined') {
                    const draftPrefix = user?.account_id ? `${EMR_DRAFT_STORAGE_PREFIX}${user.account_id}:` : EMR_DRAFT_STORAGE_PREFIX
                    const hasDirtyEmr = Object.keys(sessionStorage).some((k) => k.startsWith(draftPrefix))
                    if (hasDirtyEmr && typeof window !== 'undefined' && !window.confirm('Bạn đang có bản nháp EMR chưa đồng bộ trên trình duyệt. Vẫn đăng xuất?')) {
                      return
                    }
                  }
                } catch {
                  // Ignore storage access errors during sign-out
                }
                signOut()
                navigate('/login', { replace: true, state: null })
              }}
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>
      {canQuickSearch && searchOpen && <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />}
      <main id="main-content" className={isEmrRoute ? 'workspace-main--flush' : undefined}><Outlet /></main>
    </div>
  )
}

function StaffIndexRedirect() {
  const { session } = useSession()
  return <Navigate to={sessionHome(session?.user)} replace />
}

function AdminSystemRoute() {
  const { session } = useSession()
  const location = useLocation()
  if (!isSessionActive(session)) return <Navigate to="/login" replace state={{ from: location }} />
  if (!isAdminRole(session?.user)) {
    return (
      <section>
        <h1>Trạng thái hệ thống</h1>
        <p role="alert">Trang kiểm tra hệ thống và tài liệu API chỉ dành cho Quản trị viên.</p>
      </section>
    )
  }
  return <SystemStatus />
}

function AppRoutes() {
  const { session, restoringSession } = useSession()
  const isPatientOnly = isSessionActive(session) && Boolean(session?.user?.patient_id) && !session?.user?.staff_id
  if (restoringSession) return <main id="main-content" className="standalone"><p role="status">Đang kiểm tra phiên đăng nhập…</p></main>

  return <Routes>
    <Route path="/login" element={<main id="main-content" className="login"><LoginPage /></main>} />
    <Route path="/register" element={<main id="main-content" className="login"><SignupPage /></main>} />
    <Route path="/forgot-password" element={<main id="main-content" className="login"><ForgotPasswordPage /></main>} />
    <Route path="/system" element={<main id="main-content" className="standalone"><Link className="page-back-link" to="/">← Trang chính</Link><AdminSystemRoute /></main>} />
    {isPatientOnly ? (
      <Route element={<PatientWorkspace />}>
        <Route path="/portal">
          <Route index element={<PatientHome />} /><Route path="consultations/new" element={<PatientConsultationPage />} />
          <Route path="records" element={<PatientRecords />} /><Route path="records/:id" element={<PatientRecordPage />} />
          <Route path="uas" element={<PatientUasPage />} /><Route path="screening" element={<PatientScreeningPage />} /><Route path="notifications" element={<NotificationsPage />} /><Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<section><h1>Không tìm thấy trang</h1><Link to="/portal">Về tổng quan</Link></section>} />
        </Route>
        <Route path="*" element={<Navigate to="/portal" replace />} />
      </Route>
    ) : (
      <>
        <Route path="/portal" element={<PatientWorkspace />}>
          <Route index element={<PatientHome />} /><Route path="consultations/new" element={<PatientConsultationPage />} />
          <Route path="records" element={<PatientRecords />} /><Route path="records/:id" element={<PatientRecordPage />} />
          <Route path="uas" element={<PatientUasPage />} /><Route path="screening" element={<PatientScreeningPage />} /><Route path="notifications" element={<NotificationsPage />} /><Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<section><h1>Không tìm thấy trang</h1><Link to="/portal">Về tổng quan</Link></section>} />
        </Route>
        <Route element={<Workspace />}>
          <Route index element={<StaffIndexRedirect />} />
          <Route path="/emr" element={<EmrWorkstationPage />} /><Route path="/emr/:id" element={<EmrWorkstationPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/patients" element={<PatientsPage />} /><Route path="/patients/new" element={<NewIntakePage />} /><Route path="/patients/:id" element={<PatientPage />} />
          <Route path="/patients/first-contact" element={<FirstContactPage />} />
          <Route path="/consultations/queue" element={<ConsultationQueuePage />} />
          <Route path="/medical-records" element={<RecordsPage />} /><Route path="/medical-records/:id" element={<RecordPage />} />
          <Route path="/medical-records/:id/visits/:visitId" element={<VisitPage />} />
          <Route path="/admin" element={<AdminPage />} /><Route path="/facilities" element={<FacilitiesPage />} /><Route path="/drugs" element={<DrugsPage />} /><Route path="/templates" element={<TemplatesPage />} /><Route path="/notifications" element={<NotificationsPage />} /><Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<section><h1>Không tìm thấy trang</h1><Link to="/">Về trang chính</Link></section>} />
        </Route>
      </>
    )}
  </Routes>
}

export default function App() {
  return <BrowserRouter><SessionProvider><ToastProvider><a className="skip-link" href="#main-content">Đến nội dung chính</a><Suspense fallback={<main id="main-content" className="standalone"><p role="status">Đang tải màn hình…</p></main>}><AppRoutes /></Suspense></ToastProvider></SessionProvider></BrowserRouter>
}
