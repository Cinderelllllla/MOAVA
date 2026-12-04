/* 라우팅 — 기능명세서 화면목록(S00~S15, A01~A08) ↔ 경로 */
import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Toast from './components/Toast';
import Shell from './components/Shell';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Auth').then((module) => ({ default: module.Login })));
const Signup = lazy(() => import('./pages/Auth').then((module) => ({ default: module.Signup })));
const Invite = lazy(() => import('./pages/Invite'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Journey = lazy(() => import('./pages/Journey'));
const Finance = lazy(() => import('./pages/Finance').then((module) => ({ default: module.Finance })));
const FinanceMonthly = lazy(() => import('./pages/Finance').then((module) => ({ default: module.FinanceMonthly })));
const Groups = lazy(() => import('./pages/Groups'));
const Simulator = lazy(() => import('./pages/Simulator'));
const MyGroups = lazy(() => import('./pages/MyGroups'));
const GroupNew = lazy(() => import('./pages/GroupNew'));
const Operations = lazy(() => import('./pages/Operations'));
const Procedures = lazy(() => import('./pages/Procedures'));
const Chat = lazy(() => import('./pages/Chat'));
const Evidence = lazy(() => import('./pages/Evidence'));
const Warnings = lazy(() => import('./pages/Warnings'));
const Notifications = lazy(() => import('./pages/Misc').then((module) => ({ default: module.Notifications })));
const Account = lazy(() => import('./pages/Misc').then((module) => ({ default: module.Account })));
const SupportReportPage = lazy(() => import('./pages/SupportReportPage'));
const Faq = lazy(() => import('./pages/Faq'));
const OpenBanking = lazy(() => import('./pages/OpenBanking'));
const OpenBankingBankAuth = lazy(() => import('./pages/OpenBankingBankAuth'));
const loadAdminPages = () => import('./pages/admin/AdminPages');
const AdminDashboard = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminDashboard })));
const AdminGroups = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminGroups })));
const AdminSanctions = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminSanctions })));
const AdminDissolve = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminDissolve })));
const AdminRefs = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminRefs })));
const AdminOverdue = lazy(() => loadAdminPages().then((module) => ({ default: module.AdminOverdue })));
const SocialCallback = lazy(() => import('./pages/SocialCallback'));
const AdminLoginPage = lazy(() => import('./pages/admin/AdminLoginPage'));
const AdminSupportReportsPage = lazy(() => import('./pages/admin/AdminSupportReportsPage'));

export default function App() {
  return <BrowserRouter><Suspense fallback={<div role="status">화면을 불러오는 중입니다...</div>}><Routes>
    {/* 공용 */}
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<Login />} />
    <Route path="/signup" element={<Signup />} />

    <Route
    path="/oauth/callback"
    element={<SocialCallback />}
    />

    <Route
        path="/signup/social"
        element={<SocialCallback />}
    />
    <Route path="/invite" element={<InviteRoute />} />
    <Route path="/admin/login" element={<AdminLoginPage />} />
    <Route path="/openbanking/bank-auth" element={<OpenBankingBankAuth />} />
    {/* 회원 (S02~S15) */}
    <Route element={<Shell role="MEMBER" />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/journey" element={<Journey />} />
      <Route path="/finance" element={<Finance />} />
      <Route path="/finance/monthly" element={<FinanceMonthly />} />
      <Route path="/openbanking" element={<OpenBanking />} />
      <Route path="/groups" element={<Groups />} />
      <Route path="/groups/new" element={<GroupNew />} />
      <Route path="/simulator" element={<Simulator />} />
      <Route path="/my-groups" element={<MyGroups />} />
      <Route path="/operations" element={<Operations />} />
      <Route path="/procedures" element={<Procedures />} />
      <Route path="/chat" element={<Chat />} />
      <Route path="/evidence" element={<Evidence />} />
      <Route path="/warnings" element={<Warnings />} />
      <Route path="/notifications" element={<Notifications />} />
      <Route path="/account" element={<Account />} />
      <Route path="/support/faq" element={<Faq />} />
      <Route path="/support" element={<SupportReportPage />} />
    </Route>
    {/* 관리자 (A01~A08) */}
    <Route element={<Shell role="ADMIN" />}>
      <Route path="/admin" element={<AdminDashboard />} />
      <Route path="/admin/groups" element={<AdminGroups />} />
      <Route path="/admin/sanctions" element={<AdminSanctions />} />
      <Route path="/admin/dissolve" element={<AdminDissolve />} />
      <Route path="/admin/refs" element={<AdminRefs />} />
      <Route path="/admin/overdue" element={<AdminOverdue />} />
      <Route path="/admin/support" element={<AdminSupportReportsPage />} />
      <Route path="/admin/notifications" element={<Notifications />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense><Toast /></BrowserRouter>;
}

/* 초대 화면: 비로그인은 환영 화면(쉘 없음), 회원은 쉘 안에서 표시 */
import { useApp } from './common/store';
function InviteRoute() { const { session } = useApp(); return session ? <Routes><Route element={<Shell role="MEMBER" />}><Route path="/" element={<Invite />} /></Route></Routes> : <Invite />; }
