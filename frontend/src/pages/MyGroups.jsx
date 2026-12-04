/* S08 내 계모임 — /my-groups
   생성한 계모임 및 참여 중인 계모임 조회
   모임 홈(내 계모임 목록) — 모임을 고르면 모임 상세(/operations)로 이동
*/

import { useEffect, useState } from 'react';

import {
  useNavigate,
  useSearchParams
} from 'react-router-dom';

import useMyGroups from '../common/useMyGroups';
import { groups, finance } from '../api';
import { PageHead, Card } from '../components/ui';
import { LoadState } from '../components/shared';
import { askConfirm } from '../components/PromptDialog';
import Icon from '../components/Icon';
import { useApp } from '../common/store';
import { wonFromKrw } from '../common/format';
import { formatRegionFromServer } from '../common/regions';

export default function MyGroups() {
  const nav = useNavigate();
  const [params] = useSearchParams();

  const myGroups = useMyGroups();
  const list = myGroups.items;

  // 가입 신청한 모임 (승인 대기 중, MOA-105)
  const [pending, setPending] = useState({ status: 'loading', items: [], error: '' });
  const [pendingKey, setPendingKey] = useState(0);
  useEffect(() => {
    let alive = true;
    setPending(p => ({ ...p, status: 'loading', error: '' }));
    groups.fetchMyJoinRequests()
      .then(items => { if (alive) setPending({ status: 'ready', items, error: '' }); })
      .catch(e => { if (alive) setPending({ status: 'error', items: [], error: e.message || '가입 신청한 모임을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [pendingKey]);

  // 가입 신청 취소: 확인 후 서버에서 지우고 목록을 다시 받는다 (계모임 찾기의 '승인 대기 중' 표시도 지움)
  const { toast, setUi } = useApp();
  const [cancelingId, setCancelingId] = useState(null);
  const cancelRequest = async (g) => {
    if (cancelingId) return;
    const ok = await askConfirm(`'${g.title}' 가입 신청을 취소할까요?

취소한 뒤에도 계모임 찾기에서 다시 신청할 수 있어요.`);
    if (!ok) return;
    setCancelingId(g.requestId);
    try {
      await groups.cancelMyJoinRequest(g.requestId);
      setUi(prev => ({ pendingJoins: (prev.pendingJoins || []).filter(id => String(id) !== String(g.groupId)) }));
      toast('가입 신청을 취소했어요.');
      setPendingKey(k => k + 1);
    } catch (e) {
      toast(e?.message || '가입 신청을 취소하지 못했어요.');
      setPendingKey(k => k + 1);
    } finally {
      setCancelingId(null);
    }
  };

  // 모집 중 모임: 회원은 바로 나가기, 모임장은 모집 취소 (운영 시작 후에는 탈퇴·정산 절차를 따른다)
  const [leavingId, setLeavingId] = useState(null);
  const runRecruitAction = async (g, { message, call, done, failed }) => {
    if (leavingId) return;
    const ok = await askConfirm(message);
    if (!ok) return;
    setLeavingId(g.groupId);
    try {
      await call(g.groupId);
      toast(done);
    } catch (e) {
      toast(e?.message || failed);
    } finally {
      setLeavingId(null);
      myGroups.reload();
    }
  };
  const leaveGroup = (g) => runRecruitAction(g, {
    message: `'${g.title}'에서 나갈까요?

모집 중이라 정산 없이 바로 나가요. 나중에 다시 가입 신청할 수 있어요.`,
    call: groups.leaveRecruitingGroup,
    done: '모임에서 나갔어요.',
    failed: '모임에서 나가지 못했어요.',
  });
  const cancelRecruit = (g) => runRecruitAction(g, {
    message: `'${g.title}' 모집을 취소할까요?

가입한 회원 모두에게 알림이 가고, 모임은 '해산 완료한 모임'으로 옮겨져요. 되돌릴 수 없어요.`,
    call: groups.cancelGroupRecruitment,
    done: '모집을 취소했어요.',
    failed: '모집을 취소하지 못했어요.',
  });

  // 분류 알약: 내가 만든 모임 · 가입한 모임 · 가입 신청한 모임 · 해산 완료한 모임 (처음엔 모임이 있는 첫 분류)
  // 해산 완료(DISSOLVED) 모임은 역할과 상관없이 마지막 분류로 따로 모은다 (MOA-105)
  const live = list.filter(g => g.status !== 'DISSOLVED');
  const parts = {
    OWNER: live.filter(g => g.role === 'OWNER'),
    MEMBER: live.filter(g => g.role !== 'OWNER'),
    PENDING: pending.items,
    DISSOLVED: list.filter(g => g.status === 'DISSOLVED'),
  };
  const [tab, setTab] = useState(null);
  const currentTab = tab || ['OWNER', 'MEMBER', 'PENDING', 'DISSOLVED'].find(k => parts[k].length) || 'OWNER';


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
            {/* 값이 없을 때는 '-' 대신 짧은 안내 (MOA-105) */}
            {myGroups.status === 'loading'
              ? <span className="stat-empty">조회 중</span>
              : myGroups.status === 'error'
                ? <span className="stat-empty">불러오지 못했어요</span>
                : `${list.length}개`}
          </div>
        </Card>

        <Card>
          <small>월 납입 합계</small>

          <div className="metric">
            {myGroups.status === 'ready'
              ? wonFromKrw(monthlyTotal * 10000)
              : myGroups.status === 'loading' ? <span className="stat-empty">조회 중</span> : <span className="stat-empty">불러오지 못했어요</span>}
          </div>
        </Card>

        <Card>
          <small>개인 납입 부담률 (참고)</small>

          <div className="metric mg-burden">
            {myGroups.status === 'loading'
              ? <span className="stat-empty">조회 중</span>
              : burden == null
                // 계산 전: 안내 두 줄 대신, 누르면 맞춤 추천으로 가는 한 줄 (MOA-105)
                ? <button type="button" className="stat-cta" onClick={() => nav('/journey')}>월수입 입력 →</button>
                : myGroups.status !== 'ready'
                  ? <span className="stat-empty">불러오지 못했어요</span>
                  : `${burden}%`}

            {myGroups.status === 'ready' &&
              burden != null &&
              burden > capPercent && (
                <span className="pill warn">
                  {capPercent}% 초과
                </span>
              )}
          </div>

        </Card>

      </div>

      {/* 내 계모임 목록 — 분류 알약을 눌러 하나씩 본다 (MOA-105) */}
      <div className="section">
        <div className="proc-tabs mg-tabs" role="tablist" aria-label="내 계모임 분류">
          {[['OWNER', '내가 만든 모임'], ['MEMBER', '가입한 모임'], ['PENDING', '가입 신청한 모임'], ['DISSOLVED', '해산 완료한 모임']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={currentTab === key}
              className={`tab ${currentTab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>

        <LoadState
          status={currentTab === 'PENDING' ? pending.status : myGroups.status}
          error={currentTab === 'PENDING' ? pending.error : myGroups.error}
          onRetry={currentTab === 'PENDING' ? () => setPendingKey(k => k + 1) : myGroups.reload}
          loadingText={currentTab === 'PENDING' ? '가입 신청한 모임을 불러오는 중이에요.' : '내 계모임을 불러오는 중이에요.'}
        >
          {parts[currentTab].length ? (
            <div className="list">
              {parts[currentTab].map(g => {
                const isPending = currentTab === 'PENDING';
                return (
                  <Card key={isPending ? `req-${g.requestId}` : g.groupId} className={`mg-group-card${g.status === 'DISSOLVED' ? ' is-dissolved' : ''}`}>

                    {/* 모임 제목 + 상태 뱃지(역할·신청 상태 · 모집 상태 · 비공개)를 한 줄에 모음 */}
                    <div className="item-head mg-head">
                      <h2 style={{ margin: 0 }}>{g.title}</h2>
                      <span className="mg-badges">
                        {/* 모임장은 왕관 + 남색 칩, 회원은 연한 칩. 모임 상태는 상태마다 다른 색 (MOA-105) */}
                        {isPending
                          ? <span className="pill mine">승인 대기 중</span>
                          : g.role === 'OWNER'
                            ? <span className="pill leader-pill"><Icon name="crown" size={13} />모임장</span>
                            : <span className="pill">회원</span>}
                        <span className={`pill ${groups.groupStatusClass(g.status, g.currentMembers, g.maxMembers)}`}>
                          {groups.groupStatusLabel(g.status, g.currentMembers, g.maxMembers)}
                        </span>
                        {g.visibility === 'PRIVATE' && <span className="pill private-pill">비공개</span>}
                      </span>
                    </div>

                    {/* 모임 소개: 모임명 바로 밑, 기본 정보보다 진하게 */}
                    {g.description && <p className="mg-desc">{g.description}</p>}

                    {/* 모임 기본 정보 */}
                    <p className="muted mg-meta">
                      {formatRegionFromServer(g)}
                      {' · '}{groups.purposeLabel(g.purpose)}
                      {' · '}월 {wonFromKrw(g.amount)}
                      {' · '}매월 {g.payDay}일
                      {' · '}{g.months}개월
                      {' · '}{g.currentMembers ?? '-'} / {g.maxMembers}명
                    </p>

                    {isPending ? (
                      // 아직 회원이 아니라 모임 상세로는 못 들어간다 → 신청일·안내 + 가입 신청 취소
                      <div className="mg-pending-row">
                        <p className="muted mini mg-pending-note">
                          {g.requestedAt ? `${g.requestedAt}에 신청했어요. ` : ''}모임장이 승인하면 '가입한 모임'으로 옮겨져요.
                        </p>
                        <button type="button" className="btn soft" disabled={cancelingId != null} onClick={() => cancelRequest(g)}>
                          {cancelingId === g.requestId ? '취소 중…' : '가입 신청 취소'}
                        </button>
                      </div>
                    ) : (
                      <div className="actions">
                        <button type="button" className="btn primary" onClick={() => nav(`/operations?groupId=${g.groupId}`)}>
                          모임 상세 →
                        </button>
                        {g.status === 'RECRUITING' && (g.role === 'OWNER' ? (
                          <button type="button" className="btn soft danger" disabled={leavingId != null} onClick={() => cancelRecruit(g)}>
                            {leavingId === g.groupId ? '처리 중…' : '모집 취소'}
                          </button>
                        ) : (
                          <button type="button" className="btn soft" disabled={leavingId != null} onClick={() => leaveGroup(g)}>
                            {leavingId === g.groupId ? '처리 중…' : '모임 나가기'}
                          </button>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="empty">
              {currentTab === 'OWNER' && <>아직 만든 계모임이 없어요.{' '}
                <button type="button" className="btn small soft" onClick={() => nav('/groups/new')}>계모임 만들기</button></>}
              {currentTab === 'MEMBER' && '아직 가입한 계모임이 없어요.'}
              {currentTab === 'DISSOLVED' && '해산 완료한 계모임이 없어요.'}
              {currentTab === 'PENDING' && <>승인을 기다리는 가입 신청이 없어요.{' '}
                <button type="button" className="btn small soft" onClick={() => nav('/groups')}>계모임 찾기</button></>}
            </div>
          )}
        </LoadState>
      </div>
    </>
  );
}