/* S10b 모임 절차 — /procedures · 서버 API 연동
   - 수령 순서: /api/v1/groups/{groupId}/payout-requests
   - 중도 탈퇴·정산: /api/v1/groups/{groupId}/withdrawals
   - 계모임 해산: /api/v1/groups/{groupId}/dissolution
   - 운영 규칙(F31): /api/v1/groups/{groupId}/rules (조회: 모임 회원 / 수정: 모임장)
   - 회원 경고·강제 탈퇴(F30): /api/v1/groups/{groupId}/members/{memberId}/warnings · /expulsion (모임장)
   - 모임장 승계(F21): /api/v1/groups/{groupId}/leader-transfers
   알림 링크 /procedures?groupId=…&tab=rules 로 들어오면 규칙 탭을 연다. */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../common/store';
import useMyGroups from '../common/useMyGroups';
import useAsyncAction from '../common/useAsyncAction';
import { procedures as P, groups as G } from '../api';
import { fetchPayoutReceipts } from '../api/groupOperations';
import { PageHead, Card, Flow, Select, Input, Empty } from '../components/ui';
import Getsuni from '../components/Getsuni';
import { LoadState } from '../components/shared';
import { formatKrw, digitsOnlyKeyDown } from '../common/format';
import LeaderTransferPanel from '../components/LeaderTransferPanel';
import { askText, askConfirm } from '../components/PromptDialog';
import SelectBox from '../components/SelectBox';
import { LimitedInput, LimitedTextarea, GROUP_TEXT_LIMIT } from '../components/LimitedField';
import ManageTabs, { ManageGate } from '../components/ManageTabs';

const REASON_LABELS = {
  ECONOMIC: '경제적 사정',
  PERSONAL: '개인 사정',
  OTHER: '기타',
};

const CONSENT_STATUS_LABELS = {
  PENDING: '응답 대기',
  AGREED: '동의 완료',
  REJECTED: '거부',
  EXEMPT: '동의 면제',
};

const TAB_KEYS = ['order', 'withdraw', 'dissolve', 'leader'];

const formatDateTime = v => {
  if (!v) return '-';
  if (typeof v === 'string') return v.replace('T', ' ').slice(0, 16);
  try { return new Date(v).toLocaleString('ko-KR'); } catch { return String(v); }
};

export default function Procedures() {
  const { session, ui, setUi } = useApp();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const myGroups = useMyGroups();
  const items = myGroups.items;
  const myMemberId = Number(session?.id || 0);

  const urlGroupId = searchParams.get('groupId') || '';
  const urlTab = searchParams.get('tab') || '';
  const [activeGroupId, setActiveGroupId] = useState(urlGroupId);

  // 알림 링크(?tab=… )로 들어오면 그 탭을 연다.
  // 운영 규칙은 모임 상세로 옮겼으므로(MOA-105) 예전 알림 링크 ?tab=rules 는 모임 상세로 보낸다
  useEffect(() => {
    if (urlTab === 'rules') {
      nav(`/operations?groupId=${encodeURIComponent(urlGroupId)}#rules`, { replace: true });
      return;
    }
    if (TAB_KEYS.includes(urlTab)) setUi({ procTab: urlTab });
  }, [urlTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // URL ?groupId= 변경 시 반영, 없으면 내가 만든 첫 모임 자동 선택
  useEffect(() => {
    if (urlGroupId) {
      setActiveGroupId(urlGroupId);
    } else if (myGroups.status === 'ready' && !activeGroupId && items.length > 0) {
      setActiveGroupId(String(items[0].groupId));
    }
  }, [urlGroupId, myGroups.status, items, activeGroupId]);


  const selectedGroup = items.find(x => String(x.groupId) === String(activeGroupId)) || null;
  const isOwner = selectedGroup ? Number(selectedGroup.ownerId) === myMemberId : false;

  const [dataState, setDataState] = useState({
    status: 'idle',
    error: '',
    payouts: [],
    withdrawals: [],
    dissolution: null,
    myPayoutReceived: false,
  });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  useEffect(() => {
    const gid = Number(activeGroupId);
    if (!Number.isSafeInteger(gid) || gid <= 0) {
      setDataState({
        status: 'idle',
        error: '',
        payouts: [],
        withdrawals: [],
        dissolution: null,
        myPayoutReceived: false,
      });
      return undefined;
    }
    let alive = true;
    setDataState(prev => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([
      P.fetchPayoutRequests(gid),
      P.fetchWithdrawals(gid),
      P.fetchGroupDissolution(gid),
      fetchPayoutReceipts(gid).catch(() => null),
    ])
      .then(([payouts, withdrawals, dissolution, payoutReceipt]) => {
        if (!alive) return;
        setDataState({
          status: 'ready',
          error: '',
          payouts,
          withdrawals,
          dissolution,
          myPayoutReceived: Boolean(payoutReceipt?.myPayoutReceived),
        });
      })
      .catch(e => {
        if (!alive) return;
        setDataState({
          status: 'error',
          error: e?.message || '모임 관리 정보를 불러오지 못했어요.',
          payouts: [],
          withdrawals: [],
          dissolution: null,
          myPayoutReceived: false,
        });
      });
    return () => { alive = false; };
  }, [activeGroupId, reloadKey]);

  const { payouts, withdrawals, dissolution, myPayoutReceived } = dataState;

  const orderCount = isOwner
    ? payouts.filter(r => r.status === 'REQUESTED' || r.status === 'CONSENT_PENDING').length
    : payouts.filter(r =>
        r.status === 'CONSENT_PENDING'
        && Number(r.memberId) !== myMemberId
        && (r.affected || []).map(Number).includes(myMemberId)
        && !(r.consents || []).map(Number).includes(myMemberId)
      ).length;

  const withdrawCount = isOwner
    ? withdrawals.filter(w => w.status === 'SETTLEMENT_PENDING' || w.status === 'CONSENT_PENDING').length
    : withdrawals.filter(w =>
        w.status === 'CONSENT_PENDING'
        && Number(w.memberId) !== myMemberId
        && !(w.consents || []).map(Number).includes(myMemberId)
      ).length;

  const dissolveCount = dissolution?.status === 'PENDING' ? 1 : 0;

  const tabs = [
    ['order', '수령 신청', orderCount],
    ['withdraw', '탈퇴 · 정산', withdrawCount],
    ['dissolve', '해산', dissolveCount],
    ['leader', '모임장 승계', 0],
  ];
  const currentTab = tabs.some(([k]) => k === ui.procTab) ? ui.procTab : 'order';
  // 모임 관리 탭 줄 (납입 증빙·경고 화면과 같이 쓰는 줄, MOA-105)
  const tabBar = <ManageTabs current={currentTab} counts={Object.fromEntries(tabs.map(([k, , n]) => [k, n]))} onSelect={k => setUi({ procTab: k })} />;


  // 탭마다 화면 머리(영문 머리말·제목·설명)를 바꾼다 — 납입 증빙·경고 화면과 같은 모양 (MOA-105)
  const head = {
    order: ['PAYOUT ORDER', '수령 신청', '누가 몇 번째 달에 곗돈을 받을지 정하고, 바꾸고 싶으면 요청해요.'],
    leader: ['LEADER TRANSFER', '모임장 승계', '모임장 권한과 모임 계좌를 다른 회원에게 넘겨요. 모임원 전원이 동의해야 해요.'],
    withdraw: ['WITHDRAWAL', '탈퇴 · 정산', '중도 탈퇴를 신청하고, 낸 돈과 받은 돈을 정산해요. 다른 회원의 동의가 필요해요.'],
    dissolve: ['DISSOLUTION', '해산', '모임을 끝낼 때 사유를 적어 신청해요. 관리자가 정산을 확인한 뒤 승인해요.'],
  }[currentTab];

  return <>
    <PageHead kicker={head[0]} title={head[1]} sub={head[2]} />

    {/* 모임 선택은 상단 모임 탭(GroupTabs)에서 한다 (MOA-105) */}

    {!activeGroupId ? (
      <Card>
        <Empty>위쪽에서 관리할 모임을 골라 주세요.</Empty>
      </Card>
    ) : currentTab === 'leader' ? (
      // 모임장 승계 탭은 수령 순서·탈퇴·해산 데이터와 따로 불러온다
      <>
        {tabBar}
        <ManageGate groupId={activeGroupId}>
          <LeaderTransferPanel key={activeGroupId} groupId={Number(activeGroupId)} />
        </ManageGate>
      </>
    ) : dataState.status !== 'ready' ? (
      <>
        {tabBar}
        <ManageGate groupId={activeGroupId}>
          <Card>
            <LoadState
              status={dataState.status === 'idle' ? 'loading' : dataState.status}
              error={dataState.error}
              onRetry={reload}
              loadingText="모임 관리 정보를 불러오는 중이에요."
            />
          </Card>
        </ManageGate>
      </>
    ) : (
      <>
        {tabBar}

        <ManageGate groupId={activeGroupId}>
        {currentTab === 'order' && (
          <OrderTab
            groupId={Number(activeGroupId)}
            selectedGroup={selectedGroup}
            isOwner={isOwner}
            myMemberId={myMemberId}
            payouts={payouts}
            onChanged={reload}
          />
        )}
        {currentTab === 'withdraw' && (
          <WithdrawTab
            groupId={Number(activeGroupId)}
            isOwner={isOwner}
            myMemberId={myMemberId}
            myPayoutReceived={myPayoutReceived}
            withdrawals={withdrawals}
            onChanged={reload}
          />
        )}
        {currentTab === 'dissolve' && (
          <DissolveTab
            groupId={Number(activeGroupId)}
            isOwner={isOwner}
            dissolution={dissolution}
            onChanged={reload}
          />
        )}
        </ManageGate>
      </>
    )}
  </>;
}

function OrderTab({ groupId, selectedGroup, isOwner, myMemberId, payouts, onChanged }) {
  const { run } = useApp();
  const { busy, runAction } = useAsyncAction();
  const nav = useNavigate();
  const mine = payouts.find(r => Number(r.memberId) === myMemberId && ['REQUESTED', 'CONSENT_PENDING'].includes(r.status));
  const myConfirmed = payouts.find(r => Number(r.memberId) === myMemberId && r.status === 'CONFIRMED');
  const isRecruiting = selectedGroup?.status === 'RECRUITING';
  const isActiveGroup = selectedGroup?.status === 'ACTIVE';
  const maxOrderRound = selectedGroup?.currentMembers || selectedGroup?.maxMembers || 0;

  const [roundNo, setRoundNo] = useState(() => String(mine?.roundNo || 1));
  const [reason, setReason] = useState(() => mine?.reason || '');

  useEffect(() => {
    if (mine) {
      setRoundNo(String(mine.roundNo || 1));
      setReason(mine.reason || '');
    }
  }, [mine?.payoutRequestId, mine?.roundNo, mine?.reason]);

  const submit = () => runAction(async () => {
    if (mine && !await askConfirm('기존 수령 순서 신청을 새 내용으로 수정할까요?')) return;
    const r = await run(
      () => P.requestPayoutOrder(groupId, { roundNo: Number(roundNo), reason }),
      res => res?.message || '수령 순서 신청이 반영되었어요.'
    );
    if (r.ok) {
      if (!mine) setReason('');
      onChanged();
    }
  });
  const performAction = action => runAction(async () => {
    const r = await action();
    if (r.ok) onChanged();
  });

  const confirmedList = payouts.filter(r => r.status === 'CONFIRMED').sort((a, b) => (a.roundNo || 0) - (b.roundNo || 0));

  return (
    <Card>
      <h2>수령 순서 신청 · 조정</h2>
      <Flow steps={[['모집 마감', '절반 이상 마감·정원 자동 마감'], ['월 납입 승인', '납입 증빙 확인 완료'], ['신청·동의', '희망 회차 제출 및 전원 동의'], ['확정', '모임장 최종 확정']]} />

      {isRecruiting ? (
        <div className="info" style={{ marginBottom: 14 }}>
          아직 <b>모집 중</b>인 모임이에요. 모임장이 모임 상세에서 모집을 마감(정원의 절반 이상)하거나 정원이 채워져 운영이 시작된 뒤, 월 납입 증빙이 승인되면 수령 순서를 신청·확정할 수 있어요.
          {isOwner && (
            <div className="actions" style={{ marginTop: 10 }}>
              <button type="button" className="btn small soft" onClick={() => nav(`/operations?groupId=${groupId}`)}>
                모임 상세에서 모집 마감하기 →
              </button>
            </div>
          )}
        </div>
      ) : myConfirmed ? (
        <p className="info">
          나의 수령 순서가 <b>{myConfirmed.roundNo}회차</b>로 확정되었습니다.
        </p>
      ) : (
        <>
          <h3>{mine ? '수령 순서 신청 수정' : '수령 순서 신청'}</h3>
          <p className="muted mini" style={{ marginBottom: 10 }}>
            월 납입액 증빙이 <b>납입 확인(승인)</b>된 회원만 수령 순서를 신청·확정할 수 있어요.
          </p>
          {mine && (
            <p className="info">
              현재 <b>{mine.roundNo}회차</b> 신청이 <b>{mine.statusLabel || mine.status}</b> 상태입니다.
              {mine.aiSuggestedRound != null && <> · AI 제안 회차: <b>{mine.aiSuggestedRound}회차</b></>}
              {mine.aiAnalyzed === false && ' · AI 분석 전(맞춤 추천에서 분석하면 제안 회차가 정확해져요)'}
              {mine.status === 'REQUESTED'
                ? ' 다시 제출하면 기존 신청 내용이 수정됩니다.'
                : ' 동의 요청 진행 중에는 수정할 수 없습니다.'}
            </p>
          )}
          <div className="form-grid">
            {maxOrderRound > 0 ? (
              <Select
                label={`희망 수령 회차 (1~${maxOrderRound}회차)`}
                name="orderRound"
                options={Array.from({ length: maxOrderRound }, (_, i) => [String(i + 1), `${i + 1}회차`])}
                value={roundNo}
                onChange={e => setRoundNo(e.target.value)}
                disabled={busy || !isActiveGroup || mine?.status === 'CONSENT_PENDING'}
              />
            ) : (
              <Input
                label="희망 수령 회차"
                name="orderRound"
                type="number"
                inputMode="numeric"
                onKeyDown={digitsOnlyKeyDown}
                unit="회차"
                min={1}
                value={roundNo}
                onChange={e => setRoundNo(e.target.value)}
                disabled={busy || !isActiveGroup || mine?.status === 'CONSENT_PENDING'}
              />
            )}
            <Input
              label="신청 사유"
              name="orderReason"
              placeholder="희망 회차 신청 사유를 입력해 주세요"
              value={reason}
              onChange={e => setReason(e.target.value)}
              disabled={busy || !isActiveGroup || mine?.status === 'CONSENT_PENDING'}
            />
          </div>
          <div className="actions">
            <button
              className="btn primary"
              disabled={busy || !isActiveGroup || mine?.status === 'CONSENT_PENDING'}
              onClick={submit}
            >
              {mine ? '신청 내용 수정' : '수령 순서 신청'}
            </button>
          </div>
          <div className="divider" />
        </>
      )}

      <h3>신청 · 동의 현황</h3>
      <div className="list">
        {payouts.length ? payouts.map(r => {
          const rid = r.payoutRequestId ?? r.id;
          const consentedIds = (r.consents || []).map(Number);
          const affectedIds = (r.affected || []).map(Number);
          const needMyConsent = r.status === 'CONSENT_PENDING'
            && Number(r.memberId) !== myMemberId
            && affectedIds.includes(myMemberId)
            && !consentedIds.includes(myMemberId);
          const alreadyConsented = r.status === 'CONSENT_PENDING'
            && consentedIds.includes(myMemberId);

          return (
            <div className="list-item" key={rid}>
              <div className="item-head">
                <b>{r.memberName || `회원 #${r.memberId}`} · {r.roundNo}회차</b>
                <span className={`pill ${r.status === 'CONFIRMED' ? 'status-confirmed' : r.status === 'REJECTED' ? 'status-rejected' : ''}`}>{r.statusLabel || r.status}</span>
              </div>
              <p className="muted mini">
                {r.reason}
                {r.aiSuggestedRound != null && ` · AI 제안 ${r.aiSuggestedRound}회차`}
                {r.aiAnalyzed === false && ' · AI 분석 전'}
                {r.status === 'CONSENT_PENDING' && ` · 동의 ${r.agreedCount ?? consentedIds.length}/${r.targetCount ?? affectedIds.length}`}
                {r.createdAt && ` · 신청 ${formatDateTime(r.createdAt)}`}
              </p>
              <div className="actions">
                {isOwner && r.status === 'REQUESTED' && (
                  <button
                    className="btn small primary"
                    disabled={busy}
                    onClick={() => performAction(() => run(
                      () => P.requestPayoutConsent(groupId, rid),
                      res => res?.message || '전원에게 동의 요청을 보냈어요.'
                    ))}
                  >
                    동의 요청 보내기
                  </button>
                )}
                {isOwner && r.status === 'CONSENT_PENDING' && (
                  <button
                    className="btn small primary"
                    disabled={busy}
                    onClick={() => performAction(() => run(
                      () => P.confirmPayoutOrder(groupId, rid),
                      res => res?.message || '수령 순서를 확정했어요.'
                    ))}
                  >
                    동의 확인 후 확정
                  </button>
                )}
                {needMyConsent && (
                  <>
                    <button
                      className="btn small primary"
                      disabled={busy}
                      onClick={() => performAction(() => run(
                        () => P.submitPayoutConsent(groupId, rid, 'Y'),
                        res => res?.message || '변경 순서에 동의했어요.'
                      ))}
                    >
                      변경 순서 동의
                    </button>
                    <button
                      className="btn small danger"
                      disabled={busy}
                      onClick={() => runAction(async () => {
                        if (!await askConfirm('거부하면 이 신청이 반려(재조정) 상태로 전환됩니다. 거부하시겠습니까?')) return;
                        const r = await run(
                          () => P.submitPayoutConsent(groupId, rid, 'N'),
                          res => res?.message || '거부 의사를 기록했어요.'
                        );
                        if (r.ok) onChanged();
                      })}
                    >
                      거부
                    </button>
                  </>
                )}
                {alreadyConsented && <span className="pill">동의 완료</span>}
              </div>
            </div>
          );
        }) : <p className="muted">아직 수령 순서 신청이 없습니다.</p>}
      </div>

      {confirmedList.length > 0 && (
        <p className="info" style={{ marginTop: 14 }}>
          확정 순서: {confirmedList.map(o => `${o.memberName || `회원 #${o.memberId}`} ${o.roundNo}회차`).join(', ')}
        </p>
      )}
    </Card>
  );
}

function WithdrawTab({ groupId, isOwner, myMemberId, myPayoutReceived = false, withdrawals, onChanged }) {
  const { run, toast } = useApp();
  const { busy, runAction } = useAsyncAction();
  const [reasonType, setReasonType] = useState('PERSONAL');
  const [detail, setDetail] = useState('');
  const [specialYn, setSpecialYn] = useState(false);

  // 동의 대상자 패널 상태: { [withdrawalId]: { open, status, items, error } }
  const [targetsMap, setTargetsMap] = useState({});

  const normalWithdrawBlocked = Boolean(myPayoutReceived) && !specialYn;

  const myActive = withdrawals.find(
    w => Number(w.memberId) === myMemberId && ['SETTLEMENT_PENDING', 'CONSENT_PENDING'].includes(w.status)
  );

  const toggleTargets = async wid => {
    const current = targetsMap[wid];
    if (current?.open) {
      setTargetsMap(prev => ({ ...prev, [wid]: { ...prev[wid], open: false } }));
      return;
    }
    setTargetsMap(prev => ({ ...prev, [wid]: { open: true, status: 'loading', items: [], error: '' } }));
    try {
      const list = await P.fetchWithdrawalConsentTargets(groupId, wid);
      setTargetsMap(prev => ({ ...prev, [wid]: { open: true, status: 'ready', items: list, error: '' } }));
    } catch (e) {
      setTargetsMap(prev => ({
        ...prev,
        [wid]: { open: true, status: 'error', items: [], error: e?.message || '동의 대상자를 불러오지 못했어요.' },
      }));
    }
  };

  const performAction = action => runAction(async () => {
    const r = await action();
    if (r.ok) onChanged();
  });

  const applyWithdrawal = () => runAction(async () => {
    if (!detail.trim() || normalWithdrawBlocked) return;
    if (!await askConfirm('탈퇴 신청 내용을 다시 확인해 주세요. 신청하시겠습니까?')) return;
    const r = await run(
      () => P.requestWithdrawal(groupId, {
        reasonType,
        detail: detail.trim(),
        specialYn: specialYn ? 'Y' : 'N',
      }),
      res => res?.message || '탈퇴 신청이 접수되었어요.'
    );
    if (r.ok) {
      setDetail('');
      setSpecialYn(false);
      onChanged();
    }
  });

  const openSettlementPrompt = w => runAction(async () => {
    const wid = w.withdrawalRequestId ?? w.id;
    const defaultAmt = w.settlementAmount != null ? String(w.settlementAmount) : '';
    const amtInput = await askText({
      title: '정산 금액 (원)',
      message: '환급은 양수(예: 200000), 추가 납부는 음수(예: -100000)로 입력해 주세요.',
      defaultValue: defaultAmt, placeholder: '예: 200000', required: true,
    });
    if (amtInput === null) return;
    const normalizedAmount = String(amtInput).replace(/[,\s]/g, '');
    const settlementAmount = Number(normalizedAmount);
    if (!/^-?\d+$/.test(normalizedAmount) || !Number.isSafeInteger(settlementAmount)) {
      toast('정산 금액은 정수로 입력해 주세요. 천 단위 콤마는 입력할 수 있어요.');
      return;
    }
    const memoInput = await askText({ title: '정산 산출 근거', message: '어떻게 계산했는지 회원들이 볼 수 있게 적어 주세요.', defaultValue: w.settlementMemo || '', multiline: true });
    if (memoInput === null) return;
    const r = await run(
      () => P.registerSettlement(groupId, wid, { settlementAmount, settlementMemo: memoInput }),
      res => res?.message || '정산안을 등록하고 전원에게 동의 요청을 보냈어요.'
    );
    if (r.ok) onChanged();
  });

  return (
    <Card>
      <h2>중도 탈퇴 · 정산 동의</h2>
      <Flow steps={[['신청', '탈퇴 사유 제출'], ['정산안', '모임장이 금액(원)·근거 작성'], ['동의', '나머지 회원 전원 동의'], ['승인', '모임장 최종 탈퇴 처리']]} />

      {!isOwner ? (
        <>
          {/* 탈퇴 신청 칸 곗순이 stay (MOA-49) */}
          <div className="getsuni-title"><h3>중도 탈퇴 신청</h3><Getsuni pose="stay" size={72} /></div>
          <p className="muted mini">
            곗돈 수령 완료자는 일반 탈퇴가 제한되며 특별 정산 예외 요청만 가능합니다.
          </p>
          {myPayoutReceived && (
            <p className="policy-lock" style={{ marginTop: 8, marginBottom: 12 }}>
              곗돈 수령 완료로 표시된 회원입니다. 일반 탈퇴 버튼은 비활성화되며, 아래 <b>특별 정산 예외 요청</b>을 선택해야 신청할 수 있어요.
            </p>
          )}
          {myActive ? (
            <div className="info">
              신청 상태: <b>{myActive.statusLabel || myActive.status}</b>
              {myActive.settlementAmount != null && (
                <> · 정산 금액 <b>{formatKrw(myActive.settlementAmount)}</b> · 동의 {myActive.agreedCount ?? 0}/{myActive.targetCount ?? 0}</>
              )}
              <div className="actions" style={{ marginTop: 8 }}>
                <button
                  className="btn small soft"
                  disabled={busy}
                  onClick={() => performAction(() => run(
                    () => P.reconfirmWithdrawal(groupId, myActive.withdrawalRequestId ?? myActive.id),
                    res => res?.message || '재확인 요청을 보냈어요.'
                  ))}
                >
                  재확인 요청 ({myActive.reconfirmCount ?? 0}회)
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="withdraw-reason-type">탈퇴 사유 분류</label>
                <SelectBox
                  id="withdraw-reason-type"
                  value={reasonType}
                  onChange={e => setReasonType(e.target.value)}
                >
                  <option value="ECONOMIC">경제적 사정</option>
                  <option value="PERSONAL">개인 사정</option>
                  <option value="OTHER">기타</option>
                </SelectBox>
              </div>
              <div className="field">
                <label htmlFor="withdraw-detail">상세 사유</label>
                <textarea
                  id="withdraw-detail"
                  value={detail}
                  onChange={e => setDetail(e.target.value)}
                  placeholder="탈퇴 사유를 작성해 주세요."
                />
              </div>
              <label className="checkline" style={{ marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={specialYn}
                  onChange={e => setSpecialYn(e.target.checked)}
                />
                <span>특별 정산 예외 요청 (곗돈 수령 완료자인 경우 선택)</span>
              </label>
              <div className="actions">
                <button
                  className="btn primary"
                  disabled={busy || !detail.trim() || normalWithdrawBlocked}
                  onClick={applyWithdrawal}
                >
                  {normalWithdrawBlocked
                    ? '일반 탈퇴 불가 (수령 완료)'
                    : specialYn
                      ? '특별 정산 예외 탈퇴 신청'
                      : '중도 탈퇴 신청'}
                </button>
              </div>
            </>
          )}
          <div className="divider" />
        </>
      ) : (
        <p className="info">
          회원의 탈퇴 신청에 대해 모임장이 <b>정산 금액(원 단위)·산출 근거</b>를 등록하면 나머지 회원 전원에게 동의 요청이 발송됩니다.
        </p>
      )}

      <h3>탈퇴 · 정산 현황</h3>
      <div className="list">
        {withdrawals.length ? withdrawals.map(w => {
          const wid = w.withdrawalRequestId ?? w.id;
          const consentedIds = (w.consents || []).map(Number);
          const needMyConsent = w.status === 'CONSENT_PENDING'
            && Number(w.memberId) !== myMemberId
            && !consentedIds.includes(myMemberId);
          const alreadyConsented = w.status === 'CONSENT_PENDING' && consentedIds.includes(myMemberId);
          const canRegisterSettlement = isOwner && ['SETTLEMENT_PENDING', 'CONSENT_PENDING', 'REJECTED'].includes(w.status);
          const tState = targetsMap[wid];

          return (
            <div className="list-item" key={wid}>
              <div className="item-head">
                <b>{w.memberName || `회원 #${w.memberId}`}의 탈퇴 · 정산 (#{wid})</b>
                <span className="pill">
                  {w.statusLabel || w.status}
                  {(w.special || w.specialYn === 'Y') && ' · 특별 정산'}
                </span>
              </div>
              <p className="muted mini">
                {REASON_LABELS[w.reasonType] || w.reasonType} · {w.detail || w.reason} · 신청 {formatDateTime(w.createdAt)}
                {(w.reconfirmCount ?? 0) > 0 && ` · 재확인 요청 ${w.reconfirmCount}회`}
              </p>
              {w.settlementAmount != null ? (
                <p className="mini">
                  정산 금액{' '}
                  <b>
                    {formatKrw(w.settlementAmount)}
                    {w.settlementAmount < 0 ? ' (추가 납부)' : ' (환급)'}
                  </b>
                  {w.settlementMemo && ` · 근거: ${w.settlementMemo}`}
                  {' · '}동의 <b>{w.agreedCount ?? consentedIds.length}/{w.targetCount ?? 0}</b>
                  {(w.exemptedCount ?? 0) > 0 && ` (면제 ${w.exemptedCount}명 포함)`}
                </p>
              ) : (
                <p className="mini muted">정산안이 아직 작성되지 않았습니다.</p>
              )}

              <div className="actions">
                {canRegisterSettlement && (
                  <button className="btn small primary" disabled={busy} onClick={() => openSettlementPrompt(w)}>
                    {w.status === 'SETTLEMENT_PENDING' ? '정산안 작성' : '정산안 재작성'}
                  </button>
                )}
                {needMyConsent && (
                  <>
                    <button
                      className="btn small primary"
                      disabled={busy}
                      onClick={() => performAction(() => run(
                        () => P.submitWithdrawalConsent(groupId, wid, 'Y'),
                        res => res?.message || '정산안에 동의했어요.'
                      ))}
                    >
                      정산안 동의
                    </button>
                    <button
                      className="btn small danger"
                      disabled={busy}
                      onClick={() => runAction(async () => {
                        if (!await askConfirm('정산안을 거부하면 재협의(반려) 상태로 전환됩니다. 거부하시겠습니까?')) return;
                        const r = await run(
                          () => P.submitWithdrawalConsent(groupId, wid, 'N'),
                          res => res?.message || '정산안 거부를 기록했어요.'
                        );
                        if (r.ok) onChanged();
                      })}
                    >
                      거부
                    </button>
                  </>
                )}
                {alreadyConsented && <span className="pill">동의 완료</span>}
                {isOwner && w.status === 'CONSENT_PENDING' && (
                  <button
                    className="btn small primary"
                    disabled={busy}
                    onClick={() => runAction(async () => {
                      if (!await askConfirm(`정산(${formatKrw(w.settlementAmount)}) 완료 및 전원 동의를 확인했나요? 실제 송금은 이루어지지 않습니다.`)) return;
                      const r = await run(
                        () => P.approveWithdrawal(groupId, wid),
                        res => res?.message || '탈퇴를 최종 승인했어요.'
                      );
                      if (r.ok) onChanged();
                    })}
                  >
                    정산·동의 확인 후 승인
                  </button>
                )}
                {['CONSENT_PENDING', 'APPROVED', 'REJECTED'].includes(w.status) && (
                  <button className="btn small soft" onClick={() => toggleTargets(wid)}>
                    {tState?.open ? '동의 대상자 숨기기' : '동의 대상자 현황'}
                  </button>
                )}
              </div>

              {tState?.open && (
                <div className="policy-panel" style={{ marginTop: 10 }}>
                  <h3>정산안 동의 대상자 현황</h3>
                  <LoadState status={tState.status} error={tState.error} onRetry={() => toggleTargets(wid)} loadingText="동의 대상자를 불러오는 중이에요.">
                    {tState.items.length ? (
                      <div className="tablewrap">
                        <table className="policy-table">
                          <thead>
                            <tr>
                              <th>회원</th>
                              <th>회원 상태</th>
                              <th>동의 상태</th>
                              <th>응답/면제 시각</th>
                              <th>비고</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tState.items.map(t => (
                              <tr key={t.memberId}>
                                <td>{t.memberName || `회원 #${t.memberId}`}</td>
                                <td>{t.memberStatus || '-'}</td>
                                <td><span className="pill">{CONSENT_STATUS_LABELS[t.status] || t.status}</span></td>
                                <td className="muted mini">{formatDateTime(t.exemptedAt || t.respondedAt)}</td>
                                <td className="muted mini">{t.exemptionReason || '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="muted mini">동의 대상자가 없습니다.</p>
                    )}
                  </LoadState>
                </div>
              )}
            </div>
          );
        }) : <p className="muted">진행 중이거나 기록된 탈퇴·정산 건이 없습니다.</p>}
      </div>
    </Card>
  );
}

function DissolveTab({ groupId, isOwner, dissolution, onChanged }) {
  const { run } = useApp();
  const { busy, runAction } = useAsyncAction();
  const [reason, setReason] = useState('');

  const canApply = isOwner && (!dissolution || dissolution.status === 'REJECTED');

  const apply = () => runAction(async () => {
    if (!reason.trim()) return;
    if (!await askConfirm('계모임 해산 신청을 접수할까요? 관리자 검토 및 승인 후 해산이 완료됩니다.')) return;
    const r = await run(
      () => P.requestDissolution(groupId, reason.trim()),
      res => res?.message || '해산 신청을 접수했어요.'
    );
    if (r.ok) {
      setReason('');
      onChanged();
    }
  });

  return (
    <Card>
      <h2>계모임 해산</h2>
      <Flow steps={[['신청', '모임장이 사유 제출'], ['검토', 'ADMIN이 증빙·탈퇴·정산 확인'], ['승인', '해산 완료 및 기록 보관']]} />
      <p>
        현재 상태: <span className="pill">{dissolution?.statusBadge || '운영 중'}</span>
      </p>

      {dissolution && (
        <div className="info">
          <b>신청 사유:</b> {dissolution.reason}
          <br />
          신청자: {dissolution.leaderName || `회원 #${dissolution.requestedBy}`} · 신청일: {dissolution.requestedAt || '-'}
          {dissolution.approvedAt && <> · 승인일: {dissolution.approvedAt}</>}
          <br />
          참여 회원 {dissolution.memberCount ?? 0}명 · 미처리 증빙 {dissolution.unconfirmedProofCount ?? 0}건 · 진행 중 탈퇴 {dissolution.activeWithdrawalCount ?? 0}건
          <br />
          총 납입 확인 금액(참고): <b>{formatKrw(dissolution.totalConfirmedAmount)}</b> · 1/N 참고 금액: <b>{formatKrw(dissolution.perMemberRefundAmount)}</b>
          {dissolution.settlementNotice && (
            <>
              <br />
              <span className="muted mini">{dissolution.settlementNotice}</span>
            </>
          )}
        </div>
      )}

      {canApply ? (
        <>
          <p className="muted mini" style={{ marginTop: 12 }}>
            미처리 증빙이나 진행 중인 탈퇴 건이 남아 있으면 관리자가 승인하지 않습니다. 해산 전 모든 정산을 마무리해 주세요.
          </p>
          <div className="field">
            <label htmlFor="dissolve-reason">해산 사유</label>
            <textarea
              id="dissolve-reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="계모임 해산 사유를 입력해 주세요."
            />
          </div>
          <div className="actions">
            <button className="btn danger" disabled={busy || !reason.trim()} onClick={apply}>
              해산 신청
            </button>
          </div>
        </>
      ) : !isOwner ? (
        <p className="muted mini" style={{ marginTop: 12 }}>해산 신청은 모임장만 할 수 있습니다.</p>
      ) : null}
    </Card>
  );
}

/* F31 운영 규칙 카드 (모임 상세 화면에서 쓴다, MOA-105) — 모든 회원: 최신 규칙 + 채팅으로 이동 / 모임장: 화면 안 수정 폼
   규칙은 JSX 텍스트로만 그린다(React 기본 이스케이프). dangerouslySetInnerHTML 금지. */
export function GroupRulesCard({ groupId }) {
  const { toast } = useApp();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [form, setForm] = useState({ rulesTitle: '', rulesBody: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  // 수정 칸은 '규칙 수정하기'를 눌러야 펼친다 (MOA-105)
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let alive = true;
    setState(s => ({ ...s, status: 'loading', error: '' }));
    G.fetchRules(groupId)
      .then(data => {
        if (!alive) return;
        setState({ status: 'ready', data, error: '' });
        setForm({ rulesTitle: data?.rulesTitle || '', rulesBody: data?.rulesBody || '' });
      })
      .catch(e => { if (alive) setState({ status: 'error', data: null, error: e?.message || '운영 규칙을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [groupId, reloadKey]);
  // 알림 링크(…#rules)로 들어오면 규칙 카드로 스크롤
  useEffect(() => {
    if (state.status === 'ready' && window.location.hash === '#rules') document.getElementById('rules')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [state.status]);

  const rules = state.data;
  const dissolved = rules?.groupStatus === 'DISSOLVED' || rules?.groupStatus === 'DISSOLVE_PENDING';
  const canEdit = !!rules?.leader && !dissolved;
  const titleBytes = G.utf8Bytes(form.rulesTitle);
  const titleTooLong = titleBytes > G.RULES_TITLE_MAX_BYTES;
  const empty = !form.rulesTitle.trim() || !form.rulesBody.trim();
  const unchanged = rules && form.rulesTitle.trim() === (rules.rulesTitle || '').trim()
    && form.rulesBody.trim() === (rules.rulesBody || '').trim();

  const save = async e => {
    e.preventDefault();
    if (saving || empty || titleTooLong || unchanged) return;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await G.updateRules(groupId, { rulesTitle: form.rulesTitle, rulesBody: form.rulesBody });
      setState({ status: 'ready', data: saved, error: '' });
      setForm({ rulesTitle: saved?.rulesTitle || '', rulesBody: saved?.rulesBody || '' });
      toast('운영 규칙을 저장했어요. 모임 회원에게 알림과 채팅 안내가 전송돼요.');
      setEditing(false);
    } catch (err) {
      setSaveError(err?.message || '운영 규칙을 저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Card id="rules">
      <h2>운영 규칙</h2>
      <LoadState
        status={state.status}
        error={state.error}
        onRetry={() => setReloadKey(k => k + 1)}
        loadingText="운영 규칙을 불러오는 중이에요."
      >
        {rules && <>
          <div className="policy-panel">
            <h3>{rules.rulesTitle || '등록된 규칙 제목이 없어요'}</h3>
            <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 }}>
              {rules.rulesBody || '등록된 규칙 내용이 없어요.'}
            </p>
          </div>
          {/* '채팅으로 이동'은 위쪽 탭 줄에 채팅이 있어 뺐다 (MOA-105) */}
          {canEdit && !editing && (
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn primary" onClick={() => setEditing(true)}>규칙 수정하기</button>
            </div>
          )}

          {canEdit ? (editing && (
            <form onSubmit={save} style={{ marginTop: 20 }}>
              <h3>규칙 수정</h3>
              <p className="muted mini">저장하면 모임 회원에게 알림이 가고, 채팅방에 변경 안내가 남아요. 수정 이력은 모임 운영 기록에 남아요.</p>
              {/* 계모임 만들기와 같은 길이 제한 칸: 글자 수 표시 · 한도 넘으면 입력 안 됨 · 내용 칸은 높이 자동 (MOA-105) */}
              <LimitedInput
                label="규칙 제목"
                name="rules-title"
                maxChars={GROUP_TEXT_LIMIT.rulesTitle.chars}
                maxBytes={GROUP_TEXT_LIMIT.rulesTitle.bytes}
                value={form.rulesTitle}
                onChange={e => setForm(f => ({ ...f, rulesTitle: e.target.value }))}
                placeholder="예: 매월 5일 납입, 지연 시 채팅으로 먼저 알리기"
              />
              <LimitedTextarea
                label="규칙 내용"
                name="rules-body"
                maxChars={GROUP_TEXT_LIMIT.rules.chars}
                value={form.rulesBody}
                onChange={e => setForm(f => ({ ...f, rulesBody: e.target.value }))}
                placeholder="납입일, 지연 시 안내 방법, 수령 순서 정하는 방법 등을 적어 주세요."
              />
              {saveError && <p className="warning mini" role="alert">{saveError}</p>}
              <div className="actions">
                <button type="submit" className="btn primary" disabled={saving || empty || titleTooLong || unchanged}>
                  {saving ? '저장 중…' : '규칙 저장'}
                </button>
                {/* 취소: 고친 내용을 버리고 수정 칸을 닫는다 */}
                <button type="button" className="btn soft" disabled={saving} onClick={() => {
                  setForm({ rulesTitle: rules.rulesTitle || '', rulesBody: rules.rulesBody || '' });
                  setSaveError('');
                  setEditing(false);
                }}>취소</button>
              </div>
              {empty && <p className="muted mini">제목과 내용을 모두 입력해야 저장할 수 있어요.</p>}
            </form>
          )) : rules.leader && dissolved ? (
              <p className="muted mini" style={{ marginTop: 12 }}>해산 진행 중이거나 해산된 모임이라 규칙을 수정할 수 없어요.</p>
          ) : (
              <p className="muted mini" style={{ marginTop: 12 }}>운영 규칙은 모임장만 수정할 수 있어요.</p>
          )}
        </>}
      </LoadState>
    </Card>

  </>;

}
/**
 * F30 회원 경고·강제 탈퇴 (모임장 전용)
 * - 대상: 모임장 제외 ACTIVE 회원. 목록은 GET /api/groups/{groupId}/members (warningCount 포함, 모임장 전용)
 * - 경고 최대 2회. 2회가 돼도 자동 탈퇴 없이 '강제 탈퇴 검토 대상' 표시만
 * - 강제 탈퇴는 경고 2회 회원에게만 버튼 노출, 확인창에서 소명·정산 확인을 안내
 * - 최종 검증(모임장·2회 상한·대상 상태)은 서버가 한다. 화면 버튼 숨김은 편의용
 */
export function WarningCard({ groupId, leader, dissolved }) {
  const { run } = useApp();
  const [state, setState] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(null);   // { memberId, memberName, action: 'warn' | 'expel', reason }
  const { busy, runAction } = useAsyncAction();
  const [mine, setMine] = useState({ status: 'loading', data: null, error: '' });   // 일반 회원: 나의 누적 경고

  useEffect(() => {
    if (!leader) return undefined;
    let alive = true;
    setState(s => ({ ...s, status: 'loading', error: '' }));
    G.fetchGroupMembers(groupId)
        .then(list => {
          if (alive) setState({ status: 'ready', data: list.filter(m => m.role !== 'OWNER'), error: '' });
        })
        .catch(e => { if (alive) setState({ status: 'error', data: [], error: e?.message || '참여 회원 목록을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [groupId, leader, reloadKey]);

  useEffect(() => {
    if (leader) return undefined;
    let alive = true;
    setMine(s => ({ ...s, status: 'loading', error: '' }));
    G.fetchMyWarnings(groupId)
        .then(data => { if (alive) setMine({ status: 'ready', data, error: '' }); })
        .catch(e => { if (alive) setMine({ status: 'error', data: null, error: e?.message || '나의 누적 경고를 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [groupId, leader]);

  const submit = () => runAction(async () => {
    if (!form || !form.reason.trim()) return;
    const isWarn = form.action === 'warn';
    const message = isWarn
        ? `${form.memberName}님에게 경고를 등록할까요? 경고는 모임별 최대 2회이며 취소할 수 없어요.`
        : `${form.memberName}님을 강제 탈퇴시킬까요?\n본인 소명과 정산 내용을 먼저 확인했는지 다시 확인해 주세요. 탈퇴 후에는 같은 모임에 다시 가입할 수 없어요.`;
    if (!await askConfirm(message)) return;

    const r = await run(
        () => isWarn
            ? G.warnMember(groupId, form.memberId, form.reason.trim())
            : G.expelMember(groupId, form.memberId, form.reason.trim()),
        res => isWarn
            ? `경고를 등록했어요. (누적 ${res?.warningCount ?? '-'}/2회)`
            : '강제 탈퇴 처리했어요. 대상 회원에게 이의 신청 안내가 전송돼요.'
    );
    if (r.ok) {
      setForm(null);
      setReloadKey(k => k + 1);
    }
  });

  if (!leader) {
    const count = mine.data?.warningCount ?? 0;
    return (
        <Card>
          <h2>나의 누적 경고</h2>
          <LoadState status={mine.status} error={mine.error} loadingText="나의 누적 경고를 불러오는 중이에요.">
            <p>
              <span className={`pill ${count >= 2 ? 'danger' : count === 1 ? 'warn' : ''}`}>경고 {count}/2회</span>
            </p>
            <p className="muted mini">
              {count >= 2
                  ? '경고 2회로 모임장의 강제 탈퇴 검토 대상이에요. 이의가 있으면 고객센터로 문의해 주세요.'
                  : '모임장 경고는 모임별 최대 2회이며, 2회가 되면 강제 탈퇴 검토 대상이 될 수 있어요.'}
            </p>
          </LoadState>
        </Card>
    );
  }

  return (
      <Card>
        <h2>회원 경고 · 강제 탈퇴</h2>
        <p className="muted mini">경고는 모임별 최대 2회예요. 2회가 되면 '강제 탈퇴 검토 대상'으로 표시되고, 자동으로 탈퇴되지는 않아요.</p>
        {dissolved ? (
            <p className="muted mini">해산 검토 중이거나 해산된 모임에서는 경고·강제 탈퇴를 할 수 없어요.</p>
        ) : (
            <LoadState
                status={state.status}
                error={state.error}
                onRetry={() => setReloadKey(k => k + 1)}
                loadingText="참여 회원을 불러오는 중이에요."
            >
              {state.data.length === 0 ? (
                  <Empty pose={false}>경고할 수 있는 참여 회원이 없어요.</Empty>
              ) : (
                  <div className="list">
                    {state.data.map(m => {
                      const count = m.warningCount ?? 0;
                      const reviewable = count >= 2;
                      const editing = form?.memberId === m.memberId;
                      return (
                          <div className="list-item" key={m.memberId}>
                            <div className="item-head">
                              <b>{m.memberName || `회원 #${m.memberId}`}</b>
                              <span className="actions">
                        <span className={`pill ${reviewable ? 'danger' : count === 1 ? 'warn' : ''}`}>경고 {count}/2회</span>
                                {reviewable && <span className="pill danger">강제 탈퇴 검토 대상</span>}
                      </span>
                            </div>

                            {!editing && (
                                <div className="actions" style={{ marginTop: 10 }}>
                                  {!reviewable && (
                                      <button type="button" className="btn small soft" disabled={busy}
                                              onClick={() => setForm({ memberId: m.memberId, memberName: m.memberName, action: 'warn', reason: '' })}>
                                        경고하기
                                      </button>
                                  )}
                                  {reviewable && (
                                      <button type="button" className="btn small danger" disabled={busy}
                                              onClick={() => setForm({ memberId: m.memberId, memberName: m.memberName, action: 'expel', reason: '' })}>
                                        강제 탈퇴
                                      </button>
                                  )}
                                </div>
                            )}

                            {editing && (
                                <div style={{ marginTop: 10 }}>
                                  <div className="field">
                                    <label htmlFor={`sanction-reason-${m.memberId}`}>
                                      {form.action === 'warn' ? '경고 사유' : '강제 탈퇴 사유'}
                                    </label>
                                    <textarea
                                        id={`sanction-reason-${m.memberId}`}
                                        value={form.reason}
                                        onChange={e => setForm(f => ({ ...f, reason: e.target.value }))}
                                        placeholder="사유는 대상 회원의 제재 기록에 남아요."
                                    />
                                  </div>
                                  <div className="actions" style={{ marginTop: 8 }}>
                                    <button type="button" className={`btn small ${form.action === 'warn' ? 'primary' : 'danger'}`}
                                            disabled={busy || !form.reason.trim()} onClick={submit}>
                                      {form.action === 'warn' ? '경고 등록' : '강제 탈퇴 확정'}
                                    </button>
                                    <button type="button" className="btn small soft" disabled={busy} onClick={() => setForm(null)}>취소</button>
                                  </div>
                                </div>
                            )}
                          </div>
                      );
                    })}
                  </div>
              )}
            </LoadState>
        )}
      </Card>
  );
}
