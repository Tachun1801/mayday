import { Suspense, lazy, useState } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { SystemStatus } from '../features/system/SystemStatus.jsx'
import { isSessionActive, hasAllAllowedActions, hasAllowedAction, sessionHome } from '../features/auth/session.js'
import { SessionProvider } from '../features/auth/SessionProvider.jsx'
import { useSession } from '../features/auth/context.js'
import { LoginPage } from '../features/auth/LoginPage.jsx'
import { SignupPage } from '../features/auth/SignupPage.jsx'
import { AppIcon } from '../shared/ui/icons.jsx'
import { UserAvatarBadge } from '../shared/ui/UserAvatarBadge.jsx'

const lazyNamed = (loader, name) => lazy(() => loader().then((mod) => ({ default: mod[name] })))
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
const AdminPage = lazyNamed(() => import('../features/admin/AdminPage.jsx'), 'AdminPage')
const DrugsPage = lazyNamed(() => import('../features/catalogs/DrugsPage.jsx'), 'DrugsPage')
const NotificationsPage = lazyNamed(() => import('../features/notifications/NotificationsPage.jsx'), 'NotificationsPage')
const TemplatesPage = lazyNamed(() => import('../features/forms/TemplatesPage.jsx'), 'TemplatesPage')
const PatientWorkspace = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientWorkspace')
const PatientHome = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientHome')
const PatientConsultationPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientConsultationPage')
const PatientRecords = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientRecords')
const PatientRecordPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientRecordPage')
const PatientScreeningPage = lazyNamed(() => import('../features/patient-portal/PatientPortal.jsx'), 'PatientScreeningPage')
const PatientUasPage = lazyNamed(() => import('../features/patient-portal/PatientUas.jsx'), 'PatientUasPage')

export function Workspace() {
  const { session, signOut } = useSession()
  const [menuOpen, setMenuOpen] = useState(false)
  if (!isSessionActive(session)) return <Navigate to="/login" replace />
  if (!session.user.staff_id) return <Navigate to={sessionHome(session.user)} replace />
  const user = session.user
  const canPatients = hasAllowedAction(user, 'patients.read')
  const canQueue = hasAllAllowedActions(user, ['patients.write', 'records.write'])
  const canRecords = hasAllowedAction(user, 'records.read')
  const canFacilities = hasAllowedAction(user, 'facilities.read') || hasAllowedAction(user, 'accounts.read')
  const canCatalogs = hasAllowedAction(user, 'catalogs.read')
  const canAdmin = hasAllowedAction(user, 'accounts.read') || hasAllowedAction(user, 'permissions.read')
  const brandTarget = sessionHome(user)
  const hasClinicalGroup = canPatients || canQueue || canRecords
  const hasOrgGroup = canFacilities || canCatalogs || canAdmin
  return (
    <div className="workspace">
      <aside>
        <div className="sidebar-top">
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
          <div className="user-badge-card user-badge-with-avatar">
            <UserAvatarBadge fullName={session.user.full_name} hasAvatar={Boolean(session.user.has_avatar)} token={session.token} revision={session.user.avatar_revision || 0} />
            <div>
              <p className="eyebrow">Khu vực nhân viên y tế</p>
              <p className="user-badge-name">{session.user.full_name}</p>
            </div>
          </div>
        </div>
        <div id="staff-sidebar-drawer" className={`sidebar-drawer ${menuOpen ? 'is-open' : ''}`} onClick={(event) => { if (event.target.closest('a')) setMenuOpen(false) }}>
          <nav aria-label="Điều hướng chính">
            {hasClinicalGroup && <span className="nav-group-title">Lâm sàng</span>}
            {canPatients && <NavLink to="/patients"><AppIcon name="patients" />Bệnh nhân</NavLink>}
            {canQueue && <NavLink to="/consultations/queue"><AppIcon name="queue" />Hàng đợi tiếp nhận</NavLink>}
            {canRecords && <NavLink to="/medical-records"><AppIcon name="records" />Hồ sơ bệnh án</NavLink>}
            {hasOrgGroup && <span className="nav-group-title">Danh mục &amp; Tổ chức</span>}
            {canFacilities && <NavLink to="/facilities"><AppIcon name="facilities" />Cơ sở y tế</NavLink>}
            {canCatalogs && <NavLink to="/drugs"><AppIcon name="drugs" />Danh mục thuốc</NavLink>}
            {canCatalogs && <NavLink to="/templates"><AppIcon name="templates" />Biểu mẫu động</NavLink>}
            {canAdmin && <NavLink to="/admin"><AppIcon name="admin" />Quản trị</NavLink>}
            <span className="nav-group-title">Cá nhân &amp; Hệ thống</span>
            <NavLink to="/notifications"><AppIcon name="notifications" />Thông báo</NavLink>
            <NavLink to="/profile"><AppIcon name="profile" />Tài khoản</NavLink>
            <NavLink to="/system"><AppIcon name="system" />Trạng thái hệ thống</NavLink>
          </nav>
          <div className="sidebar-footer">
            {session.user.patient_id && (
              <p><Link className="workspace-switch-link" to="/portal"><AppIcon name="switch" size={16} />Chuyển sang khu vực bệnh nhân</Link></p>
            )}
            <button className="secondary" type="button" onClick={signOut}>Đăng xuất</button>
          </div>
        </div>
      </aside>
      <main id="main-content"><Outlet /></main>
    </div>
  )
}

function StaffIndexRedirect() {
  const { session } = useSession()
  return <Navigate to={sessionHome(session?.user)} replace />
}

export default function App() {
  return <BrowserRouter><SessionProvider><a className="skip-link" href="#main-content">Đến nội dung chính</a><Suspense fallback={<main id="main-content" className="standalone"><p role="status">Đang tải màn hình…</p></main>}><Routes>
    <Route path="/login" element={<main id="main-content" className="login"><LoginPage /></main>} />
    <Route path="/register" element={<main id="main-content" className="login"><SignupPage /></main>} />
    <Route path="/forgot-password" element={<main id="main-content" className="login"><ForgotPasswordPage /></main>} />
    <Route path="/system" element={<main id="main-content" className="standalone"><Link className="page-back-link" to="/">← Trang chính</Link><SystemStatus /></main>} />
    <Route path="/portal" element={<PatientWorkspace />}>
      <Route index element={<PatientHome />} /><Route path="consultations/new" element={<PatientConsultationPage />} />
      <Route path="records" element={<PatientRecords />} /><Route path="records/:id" element={<PatientRecordPage />} />
      <Route path="uas" element={<PatientUasPage />} /><Route path="screening" element={<PatientScreeningPage />} /><Route path="notifications" element={<NotificationsPage />} /><Route path="profile" element={<ProfilePage />} />
      <Route path="*" element={<section><h1>Không tìm thấy trang</h1><Link to="/portal">Về tổng quan</Link></section>} />
    </Route>
    <Route element={<Workspace />}>
      <Route index element={<StaffIndexRedirect />} />
      <Route path="/patients" element={<PatientsPage />} /><Route path="/patients/new" element={<NewIntakePage />} /><Route path="/patients/:id" element={<PatientPage />} />
      <Route path="/patients/first-contact" element={<FirstContactPage />} />
      <Route path="/consultations/queue" element={<ConsultationQueuePage />} />
      <Route path="/medical-records" element={<RecordsPage />} /><Route path="/medical-records/:id" element={<RecordPage />} />
      <Route path="/medical-records/:id/visits/:visitId" element={<VisitPage />} />
      <Route path="/admin" element={<AdminPage />} /><Route path="/facilities" element={<FacilitiesPage />} /><Route path="/drugs" element={<DrugsPage />} /><Route path="/templates" element={<TemplatesPage />} /><Route path="/notifications" element={<NotificationsPage />} /><Route path="/profile" element={<ProfilePage />} />
      <Route path="*" element={<section><h1>Không tìm thấy trang</h1><Link to="/">Về trang chính</Link></section>} />
    </Route>
  </Routes></Suspense></SessionProvider></BrowserRouter>
}
