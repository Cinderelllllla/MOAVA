/* 모임 관리 하위 탭 (MOA-105) — 모임 공통 탭 줄의 '모임 관리' 안에서 쓰는 알약 버튼 줄.
   수령 순서 · 탈퇴·정산 · 해산 · 모임장 승계는 /procedures 한 화면 안의 탭이고,
   납입 증빙(/evidence) · 경고(/warnings)는 따로 있는 화면이라 주소를 옮긴다. 세 화면 모두 이 줄을 같은 모양으로 보여 준다.
   - /procedures 에서 앞의 네 탭을 누르면 화면 이동 없이 onSelect(key) 로 탭만 바꾼다
   - 다른 화면에서 누르면 /procedures?groupId=…&tab=key 로 간다 (Procedures 가 ?tab= 을 읽어 그 탭을 연다) */
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useMyGroups from '../common/useMyGroups';

/** [key, 이름, 주소(따로 있는 화면만)] — 자주 쓰는 순서: 납입 증빙 → 수령 순서 → 경고 → 모임장 승계 → 탈퇴·정산 → 해산 */
export const MANAGE_TABS = [
  ['evidence', '납입 증빙', '/evidence'],
  ['order', '수령 순서'],
  ['warnings', '경고', '/warnings'],
  ['leader', '모임장 승계'],
  ['withdraw', '탈퇴 · 정산'],
  ['dissolve', '해산'],
];
/** '모임 관리'를 누르면 가는 첫 화면 (탭 줄 맨 앞 = 납입 증빙) */
export const MANAGE_HOME = '/evidence';
/** 모임 관리에 속한 화면 주소 (모임 공통 탭에서 '모임 관리'를 켜 둘 화면) */
export const MANAGE_PATHS = ['/procedures', '/evidence', '/warnings'];

/** 모집 중(RECRUITING)인 모임은 모임 관리 기능을 쓸 일이 없어 막는다 (MOA-105).
 *  아래 내용은 흐리게 보이기만 하고 누르거나 키보드로 들어갈 수 없게(inert) 하고, 그 위에 안내를 덮는다.
 *  groupId 를 안 넘기면 주소의 ?groupId= 를 쓴다. 모임 정보를 아직 못 불러왔으면 막지 않는다(서버가 최종 검사) */
export function ManageGate({ groupId, children }) {
  const [params] = useSearchParams();
  const my = useMyGroups();
  const gid = String(groupId ?? params.get('groupId') ?? '');
  const group = my.items.find(g => String(g.groupId) === gid);
  if (group?.status !== 'RECRUITING') return children;
  return <div className="manage-gate">
    <div className="manage-gate-body" inert aria-hidden="true">{children}</div>
    {/* '준비 중' 안내 카드: 막 한가운데에 흰 카드 */}
    <div className="manage-gate-cover">
      <div className="manage-gate-card" role="status">
        <span className="manage-gate-chip">모집 중</span>
        <b>아직 모집 중인 모임은 사용할 수 없는 기능입니다.</b>
        <span className="manage-gate-desc">모집이 끝나고 운영이 시작되면 쓸 수 있어요.</span>
      </div>
    </div>
  </div>;
}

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
