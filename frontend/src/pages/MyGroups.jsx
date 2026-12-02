/* S08 내 계모임 — /my-groups
   생성한 계모임 및 참여 중인 계모임 조회
   모임 홈(내 계모임 목록) — 모임을 고르면 모임 상세(/operations)로 이동
*/

import { useEffect } from 'react';

import {
  useNavigate,
  useSearchParams
} from 'react-router-dom';

import useMyGroups from '../common/useMyGroups';
import { groups, finance } from '../api';
import { PageHead, Card } from '../components/ui';
import { LoadState } from '../components/shared';
import { wonFromKrw } from '../common/format';
import { formatRegionFromServer } from '../common/regions';

export default function MyGroups() {
  const nav = useNavigate();
  const [params] = useSearchParams();

  const myGroups = useMyGroups();
  const list = myGroups.items;


  const requestedGroupId = params.get('groupId');
  const requestedTab = params.get('tab');

  // 기존 가입 신청 알림 링크 호환 처리
  useEffect(() => {
    if (
      requestedTab === 'joinRequests' &&
      requestedGroupId &&
      Number.isSafeInteger(Number(requestedGroupId)) &&
      Number(requestedGroupId) > 0
    ) {
      nav(
        `/operations?groupId=${requestedGroupId}&tab=joinRequests`,
        { replace: true }
      );
    }
  }, [requestedGroupId, requestedTab, nav]);

  const income = Number(finance.getFinance().income) || 0;

  const monthlyTotal = list.filter(g => g.status !== 'DISSOLVED').reduce(
    (sum, g) => sum + Number(g.amount || 0) / 10000,
    0
  );

  const burden = income > 0
    ? Math.round(monthlyTotal / income * 100)
    : null;

  const capPercent = Math.round(
    finance.getPolicy().incomeCapRatio * 100
  );

  // 간략 모임 정보 열기 및 닫기

  return (
    <>
      <PageHead
        kicker="GROUP HOME"
        title="모임 홈"
        sub="내가 만든 계모임과 참여 중인 계모임이에요. 모임을 고르면 상세 화면으로 들어가요."
      >
        <button
          type="button"
          className="btn primary"
          onClick={() => nav('/groups/new')}
        >
          계모임 만들기
        </button>
      </PageHead>

      {/* 상단 통계 */}
      <div className="grid cols3">

        <Card>
          <small>내 계모임</small>

          <div className="metric">
            {myGroups.status === 'loading'
              ? '조회 중'
              : myGroups.status === 'error'
                ? '-'
                : `${list.length}개`}
          </div>
        </Card>

        <Card>
          <small>월 납입 합계</small>

          <div className="metric">
            {myGroups.status === 'ready'
              ? wonFromKrw(monthlyTotal * 10000)
              : '-'}
          </div>
        </Card>

        <Card>
          <small>개인 납입 부담률 (참고)</small>

          <div className="metric mg-burden">
            {myGroups.status !== 'ready' || burden == null
              ? '-'
              : `${burden}%`}

            {myGroups.status === 'ready' &&
              burden != null &&
              burden > capPercent && (
                <span className="pill warn">
                  {capPercent}% 초과
                </span>
              )}
          </div>

          {burden == null && (
            <small>
              맞춤 추천에서 월수입을 입력하면 계산돼요.
            </small>
          )}
        </Card>

      </div>

      {/* 내 계모임 목록 */}
      <div className="section list">
        <LoadState
          status={myGroups.status}
          error={myGroups.error}
          onRetry={myGroups.reload}
          loadingText="내 계모임을 불러오는 중이에요."
        >
          {list.length ? (<>{[['OWNER', '내가 만든 모임'], ['MEMBER', '참여 중인 모임']].map(([role, label]) => {
            // 내가 만든 모임과 참여 중인 모임을 나눠 보여 준다 (MOA-105)
            const part = list.filter(g => (role === 'OWNER') === (g.role === 'OWNER'));
            return part.length ? <div key={role} className="list mg-section">
              <h2 className="mg-section-title">{label}</h2>
            {part.map(g => (
              <Card key={g.groupId} className={`mg-group-card${g.status === 'DISSOLVED' ? ' is-dissolved' : ''}`}>

                {/* 모임 제목 + 상태 뱃지(역할 · 모집 상태 · 비공개)를 한 줄에 모음 */}
                <div className="item-head mg-head">
                  <h2 style={{ margin: 0 }}>
                    {g.title}
                  </h2>

                  <span className="mg-badges">
                    <span className={`pill ${g.role === 'OWNER' ? 'mine' : ''}`}>
                      {g.role === 'OWNER'
                        ? '모임장'
                        : '회원'}
                    </span>
                    <span className={`pill${g.status === 'DISSOLVED' ? ' mg-dissolved-pill' : ''}`}>
                      {groups.groupStatusLabel(
                        g.status,
                        g.currentMembers,
                        g.maxMembers
                      )}
                    </span>
                    {g.visibility === 'PRIVATE' && <span className="pill">비공개</span>}
                  </span>
                </div>

                {/* 모임 소개: 모임명 바로 밑, 기본 정보보다 진하게 (MOA-105) */}
                {g.description && <p className="mg-desc">{g.description}</p>}

                {/* 모임 기본 정보 */}
                <p className="muted mg-meta">
                  {formatRegionFromServer(g)}

                  {' · '}
                  {groups.purposeLabel(g.purpose)}

                  {' · '}월 {wonFromKrw(g.amount)}
                  {' · '}매월 {g.payDay}일
                  {' · '}{g.months}개월
                  {' · '}{g.currentMembers ?? '-'} / {g.maxMembers}명
                </p>

                {/* 모임 상세 (펼치기 패널은 위 정보와 겹쳐서 뺌, MOA-105) */}
                <div className="actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() =>
                      nav(`/operations?groupId=${g.groupId}`)
                    }
                  >
                    모임 상세 →
                  </button>
                </div>

              </Card>
            ))}</div> : null;
          })}</>
          ) : (
            <div className="empty">
              아직 만들거나 참여한 계모임이 없어요.{' '}

              <button
                type="button"
                className="btn small soft"
                onClick={() => nav('/groups/new')}
              >
                계모임 만들기
              </button>
            </div>
          )}
        </LoadState>
      </div>
    </>
  );
}