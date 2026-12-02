/* 모임 관리 하위 탭 (MOA-105) — 모임 공통 탭 줄의 '모임 관리' 안에서 쓰는 알약 버튼 줄.
   수령 순서 · 탈퇴·정산 · 해산 · 모임장 승계는 /procedures 한 화면 안의 탭이고,
   납입 증빙(/evidence) · 경고(/warnings)는 따로 있는 화면이라 주소를 옮긴다. 세 화면 모두 이 줄을 같은 모양으로 보여 준다.
   - /procedures 에서 앞의 네 탭을 누르면 화면 이동 없이 onSelect(key) 로 탭만 바꾼다
   - 다른 화면에서 누르면 /procedures?groupId=…&tab=key 로 간다 (Procedures 가 ?tab= 을 읽어 그 탭을 연다) */
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/** [key, 이름, 주소(따로 있는 화면만)] */
export const MANAGE_TABS = [
  ['order', '수령 순서'],
  ['withdraw', '탈퇴 · 정산'],
  ['dissolve', '해산'],
  ['leader', '모임장 승계'],
  ['evidence', '납입 증빙', '/evidence'],
  ['warnings', '경고', '/warnings'],
];
/** 모임 관리에 속한 화면 주소 (모임 공통 탭에서 '모임 관리'를 켜 둘 화면) */
export const MANAGE_PATHS = ['/procedures', '/evidence', '/warnings'];

export default function ManageTabs({ current, counts = {}, onSelect }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const gid = params.get('groupId');
  const q = gid ? `groupId=${encodeURIComponent(gid)}` : '';

  const go = (key, path) => {
    if (path) { if (path !== pathname) nav(`${path}${q ? `?${q}` : ''}`); return; }
    if (pathname === '/procedures' && onSelect) { onSelect(key); return; }
    nav(`/procedures?${q ? `${q}&` : ''}tab=${key}`);
  };

  return <div className="proc-tabs" role="tablist" aria-label="모임 관리">
    {MANAGE_TABS.map(([key, title, path]) => (
      <button type="button" key={key} role="tab" aria-selected={current === key}
        className={`tab ${current === key ? 'active' : ''}`} onClick={() => go(key, path)}>
        {title}
        {counts[key] > 0 && <span className="cnt">{counts[key]}</span>}
      </button>
    ))}
  </div>;
}
