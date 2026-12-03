/* 모임 공통 탭 (MOA-105) — 모임 홈 · 모임 절차 · 채팅 · 납입 증빙은 "모임 하나"의 하위 기능이라
   상단 메뉴 대신 이 줄에서 모임을 고르고 기능을 오간다. 상단 메뉴 바로 아래(Shell)에서 네 화면에만 보인다.
   - 모임 선택은 이 줄 한 곳에서만 한다 (각 화면의 선택 칸은 없앰). 선택한 모임은 주소의 ?groupId= 로 넘긴다
   - 주소에 모임이 없거나 내 모임이 아니면 내 첫 모임으로 바꿔 둔다 → 네 화면이 항상 같은 모임을 본다 */
import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useMyGroups from '../common/useMyGroups';
import { useApp } from '../common/store';
import { chat } from '../api';
import Icon from './Icon';
import { MANAGE_PATHS, MANAGE_HOME } from './ManageTabs';

const CHAT_READ_STATE_CHANGED = 'moava:chat-read-state-changed';

/* 탭 줄 (MOA-105): 모임 홈 · 모임 상세 · 모임 관리 · 채팅 | 계모임 찾기 · 계모임 만들기
   - '모임 관리'(/procedures) 안에 수령 순서·탈퇴·해산·승계와 납입 증빙(/evidence)·경고(/warnings)가 들어 있다 (ManageTabs)
   - 계모임 찾기·만들기는 상단 '계모임' 메뉴를 없애면서 모임 홈 탭 줄로 옮겼다 (특정 모임과 상관없는 화면) */
export const GROUP_TABS = [
  ['/operations', '모임 상세', 'file'],
  [MANAGE_HOME, '모임 관리', 'list'],   // 모임 관리 첫 탭(납입 증빙)으로 연다
  ['/chat', '채팅', 'chat'],
];
/** 모임 하나를 골라서 보는 화면 전부 (탭에 직접 안 보이는 납입 증빙·경고 포함) */
export const GROUP_TAB_PATHS = ['/operations', ...MANAGE_PATHS, '/chat'];
/** 모임과 상관없는 화면: 계모임 찾기 · 계모임 만들기 (모임 홈 = 내 계모임 목록과 함께 묶음) */
export const GROUP_LIST_TABS = [
  ['/groups', '계모임 찾기', 'pin'],
  ['/groups/new', '계모임 만들기', 'plus'],
];
const LIST_PATH = '/my-groups';
const LIST_PATHS = [LIST_PATH, ...GROUP_LIST_TABS.map(([p]) => p)];
/** 탭이 켜져 있는지: 모임 관리는 납입 증빙·경고 화면에서도 켠다 */
const isTabOn = (p, pathname) => pathname === p || (p === MANAGE_HOME && MANAGE_PATHS.includes(pathname));

export default function GroupTabs() {
  const { pathname } = useLocation();
  if (!GROUP_TAB_PATHS.includes(pathname) && !LIST_PATHS.includes(pathname)) return null;
  return <GroupTabsBar pathname={pathname} />;
}

function GroupTabsBar({ pathname }) {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const my = useMyGroups();
  const { ui, setUi } = useApp();
  const [unreadChat, setUnreadChat] = useState(0);   // 안 읽은 채팅 메시지 수 (모든 방 합계)
  const onList = LIST_PATHS.includes(pathname);
  // 목록 화면에서는 주소에 모임이 없으니 최근 본 모임을 쓴다
  const gid = onList ? String(ui.lastGroupId || '') : (params.get('groupId') || '');
  const valid = my.items.some(g => String(g.groupId) === gid);

  // 주소의 모임이 없거나 내 모임이 아니면 첫 모임으로 (다른 쿼리(tab 등)는 그대로 둔다). 목록 화면은 주소를 건드리지 않음
  // 단, 목록에 없으면 바로 바꾸지 않고 서버에서 한 번 새로 받아 본다 (방금 만든·가입한 모임일 수 있음, MOA-105)
  const retriedFor = useRef(null);
  useEffect(() => {
    if (onList || my.status !== 'ready' || !my.items.length || valid) return;
    if (gid && retriedFor.current !== gid) {
      retriedFor.current = gid;
      my.reload();
      return;
    }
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

  useEffect(() => {
    let active = true;
    const refreshUnread = () => {
      chat.fetchRooms()
        .then(items => { if (active) setUnreadChat(items.reduce((sum, room) => sum + (Number(room.unreadCount) || 0), 0)); })
        .catch(error => console.warn('[채팅] 안 읽은 메시지 조회 실패:', error?.message || error));
    };
    refreshUnread();
    const timer = window.setInterval(refreshUnread, 30000);
    window.addEventListener(CHAT_READ_STATE_CHANGED, refreshUnread);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(CHAT_READ_STATE_CHANGED, refreshUnread);
    };
  }, []);

  return <nav className="group-tabs" aria-label="모임 기능">
    <div className="group-tabs-inner">
      <div className="group-tabs-list" role="tablist">
        {/* 모임 홈(내 계모임 목록)으로 돌아가기 — 모임 상세 바로 옆 */}
        <NavLink to={LIST_PATH} className={() => `group-tab ${pathname === LIST_PATH ? 'active' : ''}`}><Icon name="home" size={17} /><span>모임 홈</span></NavLink>
        {GROUP_TABS.map(([p, title, icon]) => (
          <NavLink key={p} to={`${p}${query}`} role="tab" aria-selected={isTabOn(p, pathname)}
            className={() => `group-tab ${isTabOn(p, pathname) ? 'active' : ''}`}>
            <Icon name={icon} size={17} /><span>{title}</span>
            {/* 안 읽은 채팅: 빨간 점 대신 이름 옆 파란 숫자 배지 (MOA-105) */}
            {p === '/chat' && unreadChat > 0 && <span className="chat-tab-badge" aria-label={`안 읽은 채팅 메시지 ${unreadChat}개`}>{unreadChat > 99 ? '99+' : unreadChat}</span>}
          </NavLink>
        ))}
        {/* 모임과 상관없는 화면은 구분선 뒤에 */}
        <span className="group-tabs-sep" aria-hidden="true" />
        {GROUP_LIST_TABS.map(([p, title, icon]) => (
          <NavLink key={p} to={p} end role="tab" aria-selected={pathname === p}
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
  return <GroupPicker items={my.items} current={current} onPick={id => nav(`${pathname}?groupId=${id}`)} />;
}

/* 모임 선택 드롭다운 — 브라우저 기본 select 는 그룹 제목 아래 모임 이름을 들여쓰기하고 회색으로 칠해서(바꿀 수 없음)
   앱 디자인에 맞춘 목록으로 직접 그린다 (MOA-105). 그룹 제목·모임 이름 줄을 맞추고, 선택한 모임은 파란 글자 + 체크 */
function GroupPicker({ items, current, onPick }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const btnRef = useRef(null);
  const selected = items.find(g => String(g.groupId) === current);

  // 바깥을 누르거나 Esc 를 누르면 닫는다
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  // 열면 지금 선택한 모임에 포커스 (키보드로 바로 위아래 이동)
  useEffect(() => {
    if (open) boxRef.current?.querySelector('.gp-option.active, .gp-option')?.focus();
  }, [open]);

  /** 위·아래 화살표로 모임 사이 이동 */
  const onListKey = e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const opts = [...boxRef.current.querySelectorAll('.gp-option')];
    const i = opts.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? Math.min(i + 1, opts.length - 1) : Math.max(i - 1, 0);
    opts[next]?.focus();
  };

  const choose = id => { setOpen(false); if (id !== current) onPick(id); };

  return <div className="gp head-switch" ref={boxRef}>
    <button ref={btnRef} type="button" className="gp-trigger" aria-haspopup="listbox" aria-expanded={open}
      aria-label={`모임 선택, 현재 ${selected?.title || ''}`} onClick={() => setOpen(o => !o)}>
      <span className="gp-trigger-text">{selected?.title || '모임 선택'}</span>
      <Icon name="down" size={16} />
    </button>
    {open && <div className="gp-panel" role="listbox" aria-label="모임 선택" onKeyDown={onListKey}>
      {[['OWNER', '내가 만든 모임'], ['MEMBER', '참여 중인 모임']].map(([role, label]) => {
        const part = items.filter(g => (role === 'OWNER') === (g.role === 'OWNER'));
        return part.length ? <div key={role} className="gp-group" role="group" aria-label={label}>
          <div className="gp-group-label" aria-hidden="true">{label}</div>
          {part.map(g => {
            const id = String(g.groupId);
            const on = id === current;
            return <button key={id} type="button" role="option" aria-selected={on}
              className={`gp-option ${on ? 'active' : ''}`} onClick={() => choose(id)}>
              <span className="gp-option-text">{g.title}</span>
              {on && <Icon name="check" size={16} />}
            </button>;
          })}
        </div> : null;
      })}
    </div>}
  </div>;
}
