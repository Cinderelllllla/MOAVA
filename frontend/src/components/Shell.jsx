/* 공통 껍데기: 상단 메뉴(드롭다운 · 알림 드롭다운 · 프로필 메뉴) · 푸터(오늘의 문구) · 권한 가드
   MOA-105: 왼쪽 사이드바 → 상단 메뉴. 메뉴 목록(MENU·ADMIN_MENU·GROUPS)과 권한·알림 로직은 그대로 두고 그리는 방식만 바꿨다 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { auth, finance, fetchUnreadNotificationCount } from '../api';
import { NOTIFICATIONS_CHANGED } from '../common/notificationEvents';
import Icon, { Wordmark } from './Icon';
import NotificationDropdown from './NotificationDropdown';
import GroupTabs, { GROUP_TAB_PATHS, GROUP_LIST_TABS } from './GroupTabs';
import SectionTabs, { SECTION_TABS } from './SectionTabs';
import { PromptHost } from './PromptDialog';

export const MENU = [
  ['/dashboard', '◈', '마이 홈'], ['/journey', '✧', '맞춤 추천'], ['/finance', '◉', 'AI 금융 분석'], ['/finance/monthly', '▤', '월별 금융 데이터'], ['/openbanking', '₩', '오픈뱅킹 · 계좌'],
  ['/groups', '⌖', '계모임 찾기'], ['/simulator', '◷', '계모임 시뮬레이터'], ['/my-groups', '☁', '모임 홈'], ['/groups/new', '✦', '계모임 만들기'], ['/invite', '🔒', '초대받은 계모임'],
  ['/operations', '⚙', '모임 상세'], ['/procedures', '≡', '모임 관리'], ['/chat', '☏', '모임 채팅'], ['/evidence', '▣', '납입 증빙'], ['/warnings', '⚑', '경고'], ['/support/faq', '?', '자주 묻는 질문'], ['/support', '☏', '신고하기'],
];
export const ADMIN_MENU = [
  ['/admin', '◈', '관리자 대시보드'], ['/admin/groups', '▤', '계모임 관리 · 이력'], ['/admin/sanctions', '⚑', '신고 · 제재 관리'], ['/admin/dissolve', '◇', '해산 승인'],
  ['/admin/refs', '▣', '거래 참조번호 관리'], ['/admin/overdue', '◷', '미납 관리'], ['/admin/support', '☏', '고객센터 · 신고 처리'], ['/admin/notifications', '♧', '관리자 알림'],
];
/* 상단 드롭다운 묶음. 'also' 화면에 있을 때도 그 묶음을 선택된 것으로 표시한다.
   모임 상세·모임 관리·채팅은 모임 하위 기능이라 메뉴 대신 모임 공통 탭(GroupTabs)으로 오간다 */
const GROUPS = [
  { key: 'money', title: '금융', icon: '◉', pages: SECTION_TABS.money.map(([p]) => p) },
  // 고객센터: 자주 묻는 질문 · 신고하기 (MOA-105)
  { key: 'support', title: '고객센터', icon: '☏', pages: SECTION_TABS.support.map(([p]) => p) },
  // 모임 홈: 내 계모임 목록 + 모임 하위 화면 + 계모임 찾기·만들기 (상단 '계모임' 메뉴는 없앰, MOA-105)
  // pages = 드롭다운에 보일 화면, also = 드롭다운엔 없지만 '모임 홈'을 켜 둘 화면. 하위 화면은 최근 본 모임으로 연다
  { key: 'mine', title: '모임 홈', icon: '☁', pages: ['/my-groups', '/operations', '/evidence', '/chat', ...GROUP_LIST_TABS.map(([p]) => p)],
    also: [...GROUP_TAB_PATHS, '/invite'], withGroup: true },
];
/** 회원 상단 메뉴 순서 (그룹은 'group:key') */
const MEMBER_TOP = ['/dashboard', '/journey', 'group:money', 'group:mine', 'group:support'];
/** 드롭다운 안에서만 쓰는 이름 */
const DROP_LABEL = { '/my-groups': '모임 홈', '/chat': '채팅', '/evidence': '모임 관리' };   // 모임 관리는 첫 탭(납입 증빙)으로 연다
/** 상단 메뉴에 보이는 짧은 이름 (화면 제목·드롭다운은 MENU 의 원래 이름을 쓴다) */
const SHORT = {
  '/journey': '맞춤 추천', '/groups': '계모임 찾기', '/evidence': '납입 증빙', '/support': '고객센터',
  '/admin': '대시보드', '/admin/groups': '계모임', '/admin/sanctions': '신고·제재', '/admin/dissolve': '해산 승인',
  '/admin/refs': '참조번호', '/admin/overdue': '미납', '/admin/support': '고객센터', '/admin/notifications': '알림',
};
const TITLES = Object.fromEntries([...MENU, ...ADMIN_MENU].map(([p, , t]) => [p, t]));
const QUOTES = ['서로의 목표를 존중하며 안전하게 모아봐요.', '작은 저축이 모여 더 큰 내일을 만들어요.', '함께 정한 약속이 든든한 신뢰가 돼요.', '오늘의 꾸준함이 내일의 여유를 선물해요.', '혼자보다 함께라서 목표에 더 가까워져요.'];

export function ThemeSwitcher() {
  const { theme, setTheme } = useApp();
  return <div className="sidebar-theme" aria-label="화면 테마 변경"><span className="sidebar-theme-title">화면 테마</span><div className="sidebar-theme-actions">
    <button type="button" className={`sidebar-theme-btn ${theme === 'v9' ? 'selected' : ''}`} onClick={() => setTheme('v9')}><Icon name="sun" size={15} /> 밝음</button>
    <button type="button" className={`sidebar-theme-btn ${theme === 'v9meeting' ? 'selected' : ''}`} onClick={() => setTheme('v9meeting')}><Icon name="moon" size={15} /> 어두움</button></div></div>;
}
function Quote() {
  const [i, setI] = useState(0), [fade, setFade] = useState(false);
  useEffect(() => { const t = setInterval(() => { setFade(true); setTimeout(() => { setI(x => (x + 1) % QUOTES.length); setFade(false); }, 1200); }, 7500); return () => clearInterval(t); }, []);
  return <span id="moava-daily-quote" className={fade ? 'quote-changing' : ''}>{QUOTES[i]}</span>;
}
/** 상단 단일 메뉴 링크 */
const TopLink = ({ p, title }) => <NavLink to={p} end className={({ isActive }) => `topnav-link ${isActive ? 'active' : ''}`}>{SHORT[p] || title}</NavLink>;

/** 하위 메뉴가 있는 그룹(금융 · 계모임): 누르면 아래로 펼쳐지는 드롭다운. 좁은 화면에서는 같은 자리에서 펼쳐진다 */
/** 마우스를 올릴 수 있는 넓은 화면인지 (폰·태블릿·좁은 화면은 눌러서 연다) */
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1181px)').matches;

function TopGroup({ g, pathname, open, onToggle }) {
  const { ui } = useApp();
  // 모임 하위 화면은 최근 본 모임(?groupId=)으로 연다. 없으면 모임 탭 줄이 내 첫 모임으로 맞춘다
  const linkTo = p => (g.withGroup && GROUP_TAB_PATHS.includes(p) && ui.lastGroupId ? `${p}?groupId=${ui.lastGroupId}` : p);
  const active = g.pages.includes(pathname) || (g.also || []).includes(pathname);
  const find = p => MENU.find(m => m[0] === p);
  // Esc 닫기 · ↓ 하위 메뉴 펼치기 (누르면 바로 이동하므로 키보드는 ↓ 로 하위 메뉴를 연다)
  const onKey = e => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); onToggle(null); }
    if (e.key === 'ArrowDown' && !open && e.target.classList.contains('topnav-group-btn')) { e.preventDefault(); onToggle(g.key); }
  };
  // 마우스를 올리면 열고, 벗어나면 잠깐 뒤 닫는다 (메뉴 → 하위 메뉴로 옮겨 가는 사이 닫히지 않게)
  const closeTimer = useRef(null);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const enter = () => { if (!canHover()) return; clearTimeout(closeTimer.current); onToggle(g.key); };
  const leave = () => { if (!canHover()) return; clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => onToggle(cur => (cur === g.key ? null : cur)), 150); };
  const nav = useNavigate();
  // 누르면 첫 하위 메뉴로 이동 (MOA-105). 마우스가 없는 화면(휴대폰 메뉴)은 눌러서 하위 메뉴를 펼쳐야 하므로 펼치기만 한다
  const onClick = () => {
    if (canHover()) { clearTimeout(closeTimer.current); onToggle(null); nav(g.pages[0]); return; }
    onToggle(open ? null : g.key);
  };
  return <div className={`topnav-group ${open ? 'open' : ''}`} onKeyDown={onKey} onMouseEnter={enter} onMouseLeave={leave}>
    <button type="button" className={`topnav-link topnav-group-btn ${active ? 'active' : ''}`} aria-expanded={open} aria-haspopup="true"
      onClick={onClick}>
      {g.title}
    </button>
    {open && <div className="topnav-dropdown" role="menu">
      {g.pages.map(p => { const [, , title] = find(p); return <NavLink key={p} to={linkTo(p)} end role="menuitem"
        className={({ isActive }) => `topnav-dropdown-item ${isActive ? 'active' : ''}`}>{DROP_LABEL[p] || title}</NavLink>; })}
    </div>}
  </div>;
}

/** 회원 상단 메뉴: 마이 홈 · 맞춤 추천 · 금융▾ · 모임 홈▾(목록·상세·관리·채팅·계모임 찾기·만들기) · 고객센터
    묶음 메뉴는 누르면 첫 하위 화면으로, 마우스를 올리면 하위 메뉴가 펼쳐진다 */

function MemberTopMenu({ pathname, openKey, setOpenKey }) {
  return <>{MEMBER_TOP.map(item => {
    if (item.startsWith('group:')) {
      const g = GROUPS.find(x => x.key === item.slice(6));
      return <TopGroup key={item} g={g} pathname={pathname} open={openKey === g.key} onToggle={setOpenKey} />;
    }
    const m = MENU.find(x => x[0] === item);
    return m ? <TopLink key={item} p={item} title={m[2]} /> : null;
  })}</>;
}

/** 상단 테마 버튼: 밝음 ↔ 어두움 (지금이 밝음이면 달 아이콘, 어두움이면 해 아이콘) */
function ThemeToggle() {
  const { theme, setTheme } = useApp();
  const dark = theme === 'v9meeting';
  return <button type="button" className="top-icon" onClick={() => setTheme(dark ? 'v9' : 'v9meeting')}
    aria-label={dark ? '밝은 화면으로 바꾸기' : '어두운 화면으로 바꾸기'} title={dark ? '밝은 화면으로' : '어두운 화면으로'}>
    <Icon name={dark ? 'sun' : 'moon'} />
  </button>;
}

/** 오른쪽 프로필 아이콘 메뉴: 이름 · 내 정보(회원) · 로그아웃 */
function ProfileMenu({ open, onToggle, name, isAdmin, onAccount, onLogout }) {
  return <div className={`topnav-group topnav-profile ${open ? 'open' : ''}`}>
    <button type="button" className="top-icon" aria-haspopup="true" aria-expanded={open} aria-label={`${name} 메뉴`} onClick={() => onToggle(open ? null : 'profile')}><Icon name="user" /></button>
    {open && <div className="topnav-dropdown topnav-dropdown-right" role="menu">
      <div className="topnav-profile-name"><b>{name}</b><small>{isAdmin ? '관리자' : '회원'}</small></div>
      {!isAdmin && <button type="button" role="menuitem" className="topnav-dropdown-item" onClick={onAccount}>내 정보</button>}
      <button type="button" role="menuitem" className="topnav-dropdown-item" onClick={onLogout}>로그아웃</button>
    </div>}
  </div>;
}

/** 로그인 필요 레이아웃. role: 'MEMBER' | 'ADMIN' */
export default function Shell({ role }) {
  const { session, isAdmin, user, run } = useApp();
  const { pathname } = useLocation(); const nav = useNavigate();
  const [mobile, setMobile] = useState(false);
  // 좁은 화면 서랍 메뉴: 다른 화면으로 이동하면 자동으로 닫는다
  useEffect(() => { setMobile(false); }, [pathname]);
  // 열린 드롭다운(그룹 key). 화면 이동·바깥 클릭·Esc 로 닫는다
  const [openKey, setOpenKey] = useState(null);
  const navRef = useRef(null);
  useEffect(() => { setOpenKey(null); }, [pathname]);
  useEffect(() => {
    if (!openKey && !mobile) return undefined;
    const outside = e => { if (navRef.current && !navRef.current.contains(e.target)) { setOpenKey(null); setMobile(false); } };
    const esc = e => { if (e.key === 'Escape') { setOpenKey(null); setMobile(false); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [openKey, mobile]);
  // 탭 제목: "화면 이름 · 모아바"
  useEffect(() => { document.title = TITLES[pathname] ? `${TITLES[pathname]} · 모아바` : '모아바'; }, [pathname]);
  // 펼친 메뉴가 열린 채로 화면을 넓히면(상단 메뉴가 한 줄로 보이는 너비) 닫는다
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1181px)');
    const close = e => { if (e.matches) setMobile(false); };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);
  // 로그인 회원 정보(/api/auth/me)와 저장된 금융 프로필(/api/v1/finance/profile)을 서버에서 다시 받아 온다.
  const sessionId = session?.id;
  useEffect(() => {
    if (sessionId != null && !isAdmin) {
      auth.refreshMe().catch(() => {});
      finance.refreshFinanceProfile().catch(() => {});
    }
  }, [sessionId, isAdmin]);
  // 상단 알림 배지: 서버의 안 읽은 개수 (회원·관리자 공통 /api/v1/notifications/unread-count)
  const [unread, setUnread] = useState(0);
  const canNotify = Boolean(session);
  const canNotifyRef = useRef(canNotify);
  useEffect(() => { canNotifyRef.current = canNotify; }, [canNotify]);
  const loadUnread = useCallback(() => {
    if (!canNotifyRef.current) return;
    fetchUnreadNotificationCount()
      .then(c => { if (canNotifyRef.current) setUnread(c); })
      .catch(e => console.warn('[알림] 안 읽은 개수 조회 실패:', e?.message || e));
  }, []);
  // 구독: 60초 타이머 + 알림함 변경 이벤트 (로그인 상태가 바뀔 때만 다시 등록). 로그아웃하면 0으로
  useEffect(() => {
    if (!canNotify) { setUnread(0); return undefined; }
    const timer = setInterval(loadUnread, 60000);
    window.addEventListener(NOTIFICATIONS_CHANGED, loadUnread);
    return () => { clearInterval(timer); window.removeEventListener(NOTIFICATIONS_CHANGED, loadUnread); };
  }, [canNotify, loadUnread]);
  // 다른 페이지로 옮기면 맨 위부터 보여 준다 (MOA-105, UI-02). 같은 페이지에서 모임만 바꾸는(?groupId=) 경우와 #칸 이동은 그대로 둔다
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [pathname]);
  // 화면 이동·로그인 시 한 번 갱신
  useEffect(() => { if (canNotify) loadUnread(); }, [canNotify, pathname, loadUnread]);
  if (!session || !user) return <Navigate to={role === 'ADMIN' ? '/admin/login' : '/login'} replace />;
  if (role === 'ADMIN' && !isAdmin) return <Navigate to="/dashboard" replace />;
  if (role === 'MEMBER' && isAdmin) return <Navigate to="/admin" replace />;
  const logout = async () => { await run(() => auth.logout()); nav('/'); };
  return <div className="app app-topnav">
    <header className="topnav" ref={navRef}>
      <div className="topnav-inner">
        <button type="button" className="brand topnav-brand" onClick={() => nav(isAdmin ? '/admin' : '/dashboard')} aria-label="모아바 홈">
          <Wordmark size={28} />{isAdmin && <span className="topnav-brand-text"><small>ADMIN</small></span>}
        </button>
        <nav className={`topnav-menu ${isAdmin ? 'topnav-menu-admin' : ''} ${mobile ? 'open' : ''}`} aria-label={isAdmin ? '관리자 메뉴' : '주 메뉴'}>
          {isAdmin ? ADMIN_MENU.map(([p, , t]) => <TopLink key={p} p={p} title={t} />)
            : <MemberTopMenu pathname={pathname} openKey={openKey} setOpenKey={setOpenKey} />}
        </nav>
        <div className="top-actions">
          <ThemeToggle />
          <NotificationDropdown open={openKey === 'notif'} onToggle={setOpenKey} unread={unread} isAdmin={isAdmin} />
          <ProfileMenu open={openKey === 'profile'} onToggle={setOpenKey} name={user.name} isAdmin={isAdmin}
            onAccount={() => { setOpenKey(null); nav('/account'); }} onLogout={() => { setOpenKey(null); logout(); }} />
          <button type="button" className="top-icon topnav-toggle" onClick={() => setMobile(m => !m)} aria-label={mobile ? '메뉴 닫기' : '메뉴 열기'} aria-expanded={mobile}><Icon name="menu" /></button>
        </div>
      </div>
    </header>
    {!isAdmin && <GroupTabs />}
    {!isAdmin && <SectionTabs />}
    <main className="content"><Outlet /></main>
    <PromptHost />
    <footer className="footer"><p className="footer-quote"><b>함께 모으는 내일</b> · <Quote /></p>© 2026 MOAVA · KDT 팀 프로젝트 · 실제 금융 거래는 일어나지 않아요</footer>
  </div>;
}
