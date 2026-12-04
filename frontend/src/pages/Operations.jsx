/* S10 모임 홈(예전 운영 홈) — /operations · 모임장은 '운영 관리'까지 보인다 · F16 F18 F19 F20 F25 F28 F33 */

import { useEffect, useRef, useState } from 'react';
import PaymentStatusPanel from '../components/PaymentStatusPanel';
import GroupManagementPanel from '../components/GroupManagementPanel';
import GroupAccountPanel from '../components/GroupAccountPanel';
import GroupAccountChangePanel from '../components/GroupAccountChangePanel';
import GroupAccountConsentPanel from '../components/GroupAccountConsentPanel';
import GroupPayoutReceiptPanel from '../components/GroupPayoutReceiptPanel';
import GroupAuditLogPanel from '../components/GroupAuditLogPanel';
import GroupAccountLedger from '../components/GroupAccountLedger';
import { GroupRulesCard } from './Procedures';

import { useNavigate, useSearchParams } from 'react-router-dom';
import useMyGroups from '../common/useMyGroups';

import { groups } from '../api';

import { PageHead, Card, Empty } from '../components/ui';
import { LoadState } from '../components/shared';
import { formatRegionFromServer } from '../common/regions';
import Icon from '../components/Icon';
import Getsuni from '../components/Getsuni';
import ProofList from '../components/ProofList';

import { wonFromKrw } from '../common/format';

// 화면은 서버 계모임(ServerOperations)만 보여 준다. (예전 목업 운영 홈·패널은 MOA-105 에서 정리)
export default function Operations() {
  return <ServerOperations />;
}

function ServerOperations() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [auditRefreshKey, setAuditRefreshKey] = useState(0);
  // 계좌 변경 동의 블록: 진행 중인 신청이 있을 때만 보인다 (패널이 조회 결과로 알려 줌)
  const [consentActive, setConsentActive] = useState(false);
  // 모임 계좌 인증 상태 (계좌 관리 칸이 알려 줌) → 계좌 변경 칸을 열지 정한다 (MOA-105)
  const [accountVerifyStatus, setAccountVerifyStatus] = useState(null);

  const myGroups = useMyGroups();
  const items = myGroups.items || [];

  const requestedGroupId = params.get('groupId');
  const requestedSection = params.get('section');

  // 주소에 있는 모임이 목록에 없으면(방금 만들었거나 가입 승인된 모임) 서버에서 한 번 다시 받아 온다 (MOA-105)
  const retriedFor = useRef(null);
  useEffect(() => {
    if (myGroups.status !== 'ready' || !requestedGroupId) return;
    if (items.some(item => String(item.groupId) === requestedGroupId)) return;
    if (retriedFor.current === requestedGroupId) return;
    retriedFor.current = requestedGroupId;
    myGroups.reload();
  }, [myGroups.status, requestedGroupId, items, myGroups.reload]);

  // URL에 지정된 모임을 선택하고,
  // 해당 모임이 없으면 첫 번째 모임을 선택한다.
  const g =
    items.find(
      item => String(item.groupId) === requestedGroupId
    ) || items[0] || null;

  const selectedId = g ? String(g.groupId) : '';

  useEffect(() => {
    if (!['account-consent', 'account-change', 'proofs'].includes(requestedSection) || myGroups.status !== 'ready') return;
    // section=proofs: 새 납입 증빙 알림(PROOF_PENDING) → 납입 카드(증빙 목록)로 바로 내려간다
    const targetId = requestedSection === 'proofs'
      ? 'payment-proofs'
      : requestedSection === 'account-consent' || g?.role !== 'OWNER'
        ? 'account-change-consent'
        : 'account-change-status';
    document
      .getElementById(targetId)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [requestedSection, myGroups.status, selectedId, g?.role]);

  const roleLabel = role =>
    role === 'OWNER' ? '모임장' : '회원';


  return (
    <>
      <PageHead
        kicker="GROUP DETAIL"
        title="모임 상세"
        // 모임장이 운영하는 모임이면 머리에 곗순이 leader (MOA-49)
        pose={g?.role === 'OWNER' ? 'leader' : undefined}
        sub={g
          // 모임 소개를 지역 위에 크게, 지역·목적·공개 여부는 그 아래 작게 (MOA-105)
          ? <>
              {g.description && <span className="ops-desc">{g.description}</span>}
              <span className="ops-sub-meta">{formatRegionFromServer(g, '지역 미등록')} · {groups.purposeLabel(g.purpose)} · {g.visibility === 'PRIVATE' ? '비공개 모임' : '공개 모임'}</span>
            </>
          : '내 계모임의 상태와 납입, 운영 기록을 확인해요.'}
      >
        {g && <span className="ops-badges">
          <span className={`pill ${groups.groupStatusClass(g.status, g.currentMembers, g.maxMembers)}`}>{groups.groupStatusLabel(g.status, g.currentMembers, g.maxMembers)}</span>
          {g.role === 'OWNER'
            ? <span className="pill leader-pill"><Icon name="crown" size={13} />{roleLabel(g.role)}</span>
            : <span className="pill">{roleLabel(g.role)}</span>}
        </span>}
      </PageHead>

      {myGroups.status !== 'ready' ? (
        <Card>
          <LoadState
            status={myGroups.status}
            error={myGroups.error}
            onRetry={myGroups.reload}
            loadingText="계모임을 불러오는 중이에요."
          />
        </Card>

      ) : !g ? (
        <Card>
          <Empty>
            아직 만들거나 참여한 계모임이 없어요. 새로 만들거나, 모임장에게 받은 초대 링크로 들어오거나, 계모임 찾기에서 둘러보세요.
          </Empty>

          <div className="actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn primary" onClick={() => nav('/groups/new')}>계모임 만들기</button>
            <button type="button" className="btn soft" onClick={() => nav('/groups')}>계모임 찾기</button>
          </div>
        </Card>

      ) : (
        <>
          {/* 모임 선택은 상단 모임 탭(GroupTabs)에서 한다 (MOA-105) */}
          {/*
            선택한 모임 전용 영역

            모임 ID가 변경되면 기존 영역을 제거하고
            새 모임의 상태, 관리, 정보 영역을 렌더링한다.
          */}
          <div key={`operations-${selectedId}`}>

            {/* 1. 모임 정보: 핵심 숫자 4칸 (소개·공개 여부는 제목 밑으로 옮김, MOA-105, 가정 이율은 표시 안 함) */}
            <div className="fin-stats ops-facts">
              {[['월 납입액', wonFromKrw(g.amount)], ['납입일', `매월 ${g.payDay}일`], ['참여 인원', `${g.currentMembers ?? '-'} / ${g.maxMembers}명`], ['운영 기간', `${g.months}개월`]].map(([label, value]) =>
                <div key={label} className="fin-stat"><small>{label}</small><b>{value}</b></div>)}
            </div>

            {/* F31 운영 규칙 (모임 절차에서 옮김, MOA-105). 알림 링크 #rules 로 바로 온다 */}
            <div className="section">
              <GroupRulesCard key={`rules-${g.groupId}`} groupId={g.groupId} />
            </div>

            {/* 2. 운영 관리 — 모임장만 (가입 신청·회원·계좌). 납입보다 위 (MOA-105) */}
            {g.role === 'OWNER' && (
              <div className="section">
                <Card className="ops-flat">
                  <div className="item-head">
                    <h2>운영 관리</h2>
                    <span className="pill mine">모임장만</span>
                  </div>
                  {/* F16, F18 가입 신청·회원 관리 */}
                  <GroupManagementPanel
                    key={`management-${g.groupId}`}
                    g={g}
                    onReload={myGroups.reload}
                  />
                  {/* F19 모임 계좌 관리 */}
                  <GroupAccountPanel
                    key={`account-${g.groupId}`}
                    g={g}
                    onVerifyStatus={setAccountVerifyStatus}
                  />
                  {/* F20 계좌 변경 진행 상태 */}
                  <div id="account-change-status">
                    <GroupAccountChangePanel
                      key={`account-change-${g.groupId}`}
                      g={g}
                      verifyStatus={accountVerifyStatus}
                      defaultOpen={requestedSection === 'account-change'}
                    />
                  </div>
                </Card>
              </div>
            )}

            {/* 3. 납입 (모두) — id: 새 납입 증빙 알림(section=proofs)이 여기로 스크롤 */}
            <div className="section" id="payment-proofs">
              <Card className="ops-flat">
                <h2>납입</h2>
                {/* F25 이번 달 회원별 납입 현황 (납입 증빙 탭 바로가기 포함) */}
                <PaymentStatusPanel
                  key={`payment-${g.groupId}`}
                  groupId={g.groupId}
                />
                {/* 증빙 목록 (납입 증빙 화면에서 옮김, 5건씩 페이지, MOA-105) */}
                <ProofList key={`proofs-${g.groupId}`} groupId={g.groupId} isOwner={g.role === 'OWNER'} />
              </Card>
            </div>

            {/* 모임 계좌 거래내역 (모임장·회원 모두) — 회비 입금·곗돈 지급 추적 */}
            <div className="section">
              <Card className="ops-flat">
                <h2>모임 계좌 거래내역</h2>
                <GroupAccountLedger
                  key={`ledger-${g.groupId}`}
                  groupId={g.groupId}
                  refreshKey={auditRefreshKey}
                />
              </Card>
            </div>

            {/* F28 곗돈 수령 완료 표시 — 납입과 다른 상자로 분리 (MOA-105) */}
            <div className="section">
              <Card className="ops-flat ops-payout-card">
                {/* 다른 상자(운영 규칙·운영 관리·납입)처럼 큰 제목을 둔다 (MOA-105) */}
                {/* 곗돈 수령 곗순이 payday (MOA-49) — 제목 옆에 둔다 */}
                <div className="getsuni-title"><h2>곗돈 수령</h2><Getsuni pose="payday" size={72} /></div>
                <GroupPayoutReceiptPanel
                  key={`payout-receipt-${g.groupId}`}
                  groupId={g.groupId}
                  onMarked={() => setAuditRefreshKey(k => k + 1)}
                />
              </Card>
            </div>

            {/* 3. 계좌 변경 동의 — 일반 회원 */}
            {g.role === 'MEMBER' && (
              <div id="account-change-consent" className="section" style={consentActive ? undefined : { display: 'none' }}>
                <Card>
                  <h2>계좌 변경 동의</h2>
                  <GroupAccountConsentPanel
                    key={`account-consent-${g.groupId}`}
                    g={g}
                    onActiveChange={setConsentActive}
                  />
                </Card>
              </div>
            )}

            {/* ========================================= */}
            {/* 3. 모임 운영 기록 (F33 감사 로그) */}
            {/* ========================================= */}

            <div className="section">
              <GroupAuditLogPanel
                key={`audit-log-${g.groupId}`}
                groupId={g.groupId}
                refreshKey={auditRefreshKey}
              />
            </div>

          </div>
        </>
      )}
    </>
  );
}
