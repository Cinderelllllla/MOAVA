/* 금융 하위 탭 줄 (MOA-105, 계모임 찾기·만들기는 모임 홈 탭 줄(GroupTabs)로 옮김) — 모임 홈의 탭 줄(GroupTabs)과 같은 모양으로,
   상단 메뉴 바로 아래에서 같은 묶음의 화면끼리 오간다. 상단 드롭다운(Shell 의 GROUPS)과 같은 순서를 쓴다. */
import { NavLink, useLocation } from 'react-router-dom';
import Icon from './Icon';

/** [주소, 탭 이름, 아이콘] — 첫 번째가 상단 메뉴를 눌렀을 때 가는 화면 */
export const SECTION_TABS = {
  money: [
    ['/finance', 'AI 금융 분석', 'pie'],
    ['/finance/monthly', '월별 금융 데이터', 'chart'],
    ['/openbanking', '오픈뱅킹 · 계좌', 'wallet'],
    ['/simulator', '계모임 시뮬레이터', 'calc'],
  ],
  // 고객센터: 자주 묻는 질문 → 신고하기 (MOA-105)
  support: [
    ['/support/faq', '자주 묻는 질문', 'info'],
    ['/support', '신고하기', 'flag'],
  ],
};

export default function SectionTabs() {
  const { pathname } = useLocation();
  const tabs = Object.values(SECTION_TABS).find(list => list.some(([p]) => p === pathname));
  if (!tabs) return null;
  return <nav className="group-tabs" aria-label="하위 메뉴">
    <div className="group-tabs-inner">
      <div className="group-tabs-list" role="tablist">
        {tabs.map(([p, title, icon]) => (
          <NavLink key={p} to={p} end role="tab" aria-selected={pathname === p}
            className={() => `group-tab ${pathname === p ? 'active' : ''}`}>
            <Icon name={icon} size={17} /><span>{title}</span>
          </NavLink>
        ))}
      </div>
    </div>
  </nav>;
}
