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

const CHAT_READ_STATE_CHANGED = 'moava:chat-read-state-changed';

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
  const [hasUnreadChat, setHasUnreadChat] = useState(false);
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

  useEffect(() => {
    let active = true;
    const refreshUnread = () => {
      chat.fetchRooms()
        .then(items => { if (active) setHasUnreadChat(items.some(room => room.unreadCount > 0)); })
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
        <NavLink to={LIST_PATH} className={() => `group-tab ${onList ? 'active' : ''}`}><Icon name="home" size={17} /><span>모임 홈</span></NavLink>
        {GROUP_TABS.map(([p, title, icon]) => (
          <NavLink key={p} to={`${p}${query}`} role="tab" aria-selected={pathname === p}
            className={() => `group-tab ${pathname === p ? 'active' : ''}`}>
            <Icon name={icon} size={17} /><span>{title}</span>
            {p === '/chat' && hasUnreadChat && <span className="chat-tab-unread-dot" aria-label="안 읽은 채팅 메시지가 있어요" />}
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
