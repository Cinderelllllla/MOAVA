/* 모임 공통 탭 (MOA-105) — 모임 홈 · 모임 절차 · 채팅 · 납입 증빙은 "모임 하나"의 하위 기능이라
   상단 메뉴 대신 이 줄에서 모임을 고르고 기능을 오간다. 상단 메뉴 바로 아래(Shell)에서 네 화면에만 보인다.
   - 모임 선택은 이 줄 한 곳에서만 한다 (각 화면의 선택 칸은 없앰). 선택한 모임은 주소의 ?groupId= 로 넘긴다
   - 주소에 모임이 없거나 내 모임이 아니면 내 첫 모임으로 바꿔 둔다 → 네 화면이 항상 같은 모임을 본다 */
import { useEffect } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useMyGroups from '../common/useMyGroups';
import { useApp } from '../common/store';
import Icon from './Icon';

/* 첫 탭 '모임 상세'(/operations): 모임 하나의 정보·납입·운영 관리. 모임 홈(상단 메뉴)은 내 계모임 목록 (MOA-105) */
export const GROUP_TABS = [
  ['/operations', '모임 상세', 'file'],
  ['/procedures', '모임 절차', 'list'],
  ['/chat', '채팅', 'chat'],
  ['/evidence', '납입 증빙', 'receipt'],
  ['/warnings', '경고', 'flag'],
];
export const GROUP_TAB_PATHS = GROUP_TABS.map(([p]) => p);

/** 모임 홈(내 계모임 목록)에서도 같은 탭 줄을 보여 준다 */
const LIST_PATH = '/my-groups';

export default function GroupTabs() {
  const { pathname } = useLocation();
  if (!GROUP_TAB_PATHS.includes(pathname) && pathname !== LIST_PATH) return null;
  return <GroupTabsBar pathname={pathname} />;
}

function GroupTabsBar({ pathname }) {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const my = useMyGroups();
  const { ui, setUi } = useApp();
  const onList = pathname === LIST_PATH;
  // 목록 화면에서는 주소에 모임이 없으니 최근 본 모임을 쓴다
  const gid = onList ? String(ui.lastGroupId || '') : (params.get('groupId') || '');
  const valid = my.items.some(g => String(g.groupId) === gid);

  // 주소의 모임이 없거나 내 모임이 아니면 첫 모임으로 (다른 쿼리(tab 등)는 그대로 둔다). 목록 화면은 주소를 건드리지 않음
  useEffect(() => {
    if (onList || my.status !== 'ready' || !my.items.length || valid) return;
    const next = new URLSearchParams(params);
    next.set('groupId', String(my.items[0].groupId));
    setParams(next, { replace: true });
  }, [my.status, my.items, valid]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = valid ? gid : (my.items[0] ? String(my.items[0].groupId) : '');
  // 최근 본 모임 기억 → 목록 화면에서 탭을 누르면 이 모임으로 들어간다
  useEffect(() => {
    if (!onList && valid && String(ui.lastGroupId) !== gid) setUi({ lastGroupId: Number(gid) });
  }, [valid, gid]); // eslint-disable-line react-hooks/exhaustive-deps
  const query = current ? `?groupId=${current}` : '';
  // 다른 모임을 고르면 지금 기능(탭)은 그대로, 모임만 바꾼다. 목록 화면에서 고르면 그 모임의 상세로
  const pick = e => nav(`${onList ? '/operations' : pathname}?groupId=${e.target.value}`);

  return <nav className="group-tabs" aria-label="모임 기능">
    <div className="group-tabs-inner">
      <div className="group-tabs-list" role="tablist">
        {/* 모임 홈(내 계모임 목록)으로 돌아가기 — 모임 상세 바로 옆 */}
        <NavLink to={LIST_PATH} className={() => `group-tab ${onList ? 'active' : ''}`}><Icon name="home" size={17} /><span>모임 홈</span></NavLink>
        {GROUP_TABS.map(([p, title, icon]) => (
          <NavLink key={p} to={`${p}${query}`} role="tab" aria-selected={pathname === p}
            className={() => `group-tab ${pathname === p ? 'active' : ''}`}>
            <Icon name={icon} size={17} /><span>{title}</span>
          </NavLink>
        ))}
      </div>
    </div>
  </nav>;
}

/** 화면 제목 옆 모임 선택 (모임 상세·절차·채팅·증빙). 공용 PageHead 가 모임 화면이면 제목 옆에 붙인다 (MOA-105) */
export function GroupSwitcher() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const my = useMyGroups();
  // 채팅은 왼쪽 채팅방 목록으로 방을 고르므로 제목 옆 선택은 숨긴다
  if (!GROUP_TAB_PATHS.includes(pathname) || pathname === '/chat' || !my.items.length) return null;
  const gid = params.get('groupId') || '';
  const current = my.items.some(g => String(g.groupId) === gid) ? gid : String(my.items[0].groupId);
  return <label className="group-tabs-select head-switch">
    <span className="sr-only">모임 선택</span>
    <select value={current} onChange={e => nav(`${pathname}?groupId=${e.target.value}`)}>
      {[['OWNER', '내가 만든 모임'], ['MEMBER', '참여 중인 모임']].map(([role, label]) => {
        const part = my.items.filter(g => (role === 'OWNER') === (g.role === 'OWNER'));
        return part.length ? <optgroup key={role} label={label}>
          {part.map(g => <option key={g.groupId} value={String(g.groupId)}>{g.title}</option>)}
        </optgroup> : null;
      })}
    </select>
    <Icon name="down" size={16} />
  </label>;
}
