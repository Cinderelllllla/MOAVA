/* F28 곗돈 수령 완료 표시 패널 (모임 홈 /operations 연동용)
   - 모임장만 수령 완료 표시 가능 (일반 회원은 조회 전용)
   - 수령 순서 미확정(orderConfirmed=false) 모임에서는 표시 버튼을 노출하지 않는다
   - 수령 완료자는 이후 F29 일반 탈퇴가 차단된다
*/
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchPayoutReceipts, markPayoutReceived, fetchPayoutTransferPreview, transferPayout } from '../api/groupOperations';
import SelectBox from './SelectBox';
import { useApp } from '../common/store';
import { LoadState } from './shared';
import { askConfirm } from './PromptDialog';

export default function GroupPayoutReceiptPanel({ groupId, onMarked }) {
  const nav = useNavigate();
  const { toast } = useApp();

  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: '',
  });
  const [processingId, setProcessingId] = useState(null);
  const [actionError, setActionError] = useState('');
  // 곗돈 지급 이체: 펼친 회원 1명의 미리보기 상태
  const [transfer, setTransfer] = useState(null); // { memberId, status, preview, toFin, error }

  const load = useCallback(async () => {
    setState(prev => ({ ...prev, status: 'loading', error: '' }));
    try {
      const data = await fetchPayoutReceipts(groupId);
      setState({ status: 'ready', data, error: '' });
    } catch (err) {
      setState({
        status: 'error',
        data: null,
        error: err?.message || '곗돈 수령 현황을 불러오지 못했어요.',
      });
    }
  }, [groupId]);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', data: null, error: '' });
    setActionError('');
    fetchPayoutReceipts(groupId)
      .then(data => {
        if (alive) setState({ status: 'ready', data, error: '' });
      })
      .catch(err => {
        if (alive) {
          setState({
            status: 'error',
            data: null,
            error: err?.message || '곗돈 수령 현황을 불러오지 못했어요.',
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [groupId]);

  const handleMarkReceived = async member => {
    if (!state.data?.leader || !state.data?.orderConfirmed || processingId !== null) {
      return;
    }
    const label = member.memberName || `회원 #${member.memberId}`;
    const roundText = member.confirmedRoundNo ? ` (${member.confirmedRoundNo}회차)` : '';
    const confirmed = await askConfirm(
      `${label}${roundText}님의 곗돈 수령 완료를 표시할까요?\n\n` +
        '실제 송금은 발생하지 않는 기록용 표시입니다.\n' +
        '표시 후에는 취소할 수 없으며, 해당 회원의 일반 탈퇴가 차단됩니다.'
    );
    if (!confirmed) return;

    setProcessingId(member.memberId);
    setActionError('');
    try {
      await markPayoutReceived(groupId, member.memberId);
      toast(`${label}님의 곗돈 수령 완료를 기록했어요.`);
      await load();
      if (typeof onMarked === 'function') {
        onMarked();
      }
    } catch (err) {
      setActionError(err?.message || '곗돈 수령 완료 표시에 실패했어요.');
    } finally {
      setProcessingId(null);
    }
  };

  const openTransfer = async member => {
    if (transfer?.memberId === member.memberId) {
      setTransfer(null);
      return;
    }
    setActionError('');
    setTransfer({ memberId: member.memberId, status: 'loading', preview: null, toFin: '', error: '' });
    try {
      const preview = await fetchPayoutTransferPreview(groupId, member.memberId);
      setTransfer({ memberId: member.memberId, status: 'ready', preview, toFin: preview?.defaultFintechUseNum || '', error: '' });
    } catch (err) {
      setTransfer({ memberId: member.memberId, status: 'error', preview: null, toFin: '', error: err?.message || '지급 정보를 불러오지 못했어요.' });
    }
  };

  const handleTransfer = async member => {
    const p = transfer?.preview;
    if (!p || !transfer.toFin || processingId !== null) return;
    const acc = (p.recipientAccounts || []).find(a => a.fintechUseNum === transfer.toFin);
    const label = member.memberName || `회원 #${member.memberId}`;
    const confirmed = await askConfirm(
      `${label}님에게 곗돈 ${Number(p.amount).toLocaleString('ko-KR')}원을 지급할까요?\n\n` +
        `받는 계좌: ${acc ? `${acc.bankName} ${acc.accountMasked}` : '-'}\n` +
        '모임 계좌에서 바로 이체되고 수령 완료로 함께 표시돼요. 취소할 수 없어요.'
    );
    if (!confirmed) return;

    setProcessingId(member.memberId);
    setActionError('');
    try {
      const res = await transferPayout(groupId, member.memberId, transfer.toFin);
      toast(res?.message || `${label}님에게 곗돈을 지급했어요.`);
      setTransfer(null);
      await load();
      if (typeof onMarked === 'function') {
        onMarked();
      }
    } catch (err) {
      setTransfer(prev => (prev ? { ...prev, error: err?.message || '곗돈 지급에 실패했어요.' } : prev));
    } finally {
      setProcessingId(null);
    }
  };

  const data = state.data;
  const members = data?.members || [];
  const isLeader = !!data?.leader;
  const isOrderConfirmed = !!data?.orderConfirmed;
  const isDissolved = data?.groupStatus === 'DISSOLVED';
  const receivedCount = members.filter(m => m.payoutReceived).length;

  return (
    <div className="policy-panel" style={{ marginTop: 16 }}>
      <div className="item-head">
        <h3>곗돈 수령 완료 표시</h3>
        {state.status === 'ready' && (
          <span className={`pill ${isOrderConfirmed ? '' : 'warn'}`}>
            {isOrderConfirmed
              ? `순서 확정 · 수령 ${receivedCount}/${members.length}명`
              : '수령 순서 미확정'}
          </span>
        )}
      </div>

      <p className="muted mini" style={{ marginTop: 6 }}>
        실제 송금은 발생하지 않는 기록용 표시입니다. 수령 완료로 표시된 회원은 이후 일반 탈퇴가 차단됩니다.
      </p>
      <p className="muted mini" style={{ marginTop: 4 }}>
        [곗돈 지급]은 모임 계좌에서 회원의 모의 은행 계좌로 실제 이체하고, 수령 완료로 함께 표시해요.
      </p>

      <LoadState
        status={state.status}
        error={state.error}
        onRetry={load}
        loadingText="곗돈 수령 현황을 불러오는 중이에요."
      >
        {!isOrderConfirmed ? (
          <div className="policy-lock" style={{ marginTop: 10 }}>
            <p style={{ margin: 0 }}>
              수령 순서가 아직 확정되지 않은 모임이에요. 모임 관리에서 모든 회원의 수령 순서를 확정한 뒤 수령 완료를 표시할 수 있어요.
            </p>
            <div className="actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn small soft"
                onClick={() => nav(`/procedures?groupId=${groupId}&tab=order`)}
              >
                수령 순서로 이동 →
              </button>
            </div>
          </div>
        ) : members.length === 0 ? (
          <p className="muted mini" style={{ marginTop: 10 }}>
            현재 참여 중인 회원이 없어요.
          </p>
        ) : (
          <div className="list" style={{ marginTop: 10 }}>
            {members.map(member => (
              <div key={member.memberId}>
              <div className="list-item item-head">
                <div>
                  <b>
                    {member.memberName || `회원 #${member.memberId}`}
                    {member.self && ' (나)'}
                  </b>
                  <p className="muted mini" style={{ marginTop: 4 }}>
                    {member.role === 'OWNER' ? '모임장' : '회원'}
                    {member.confirmedRoundNo != null && ` · ${member.confirmedRoundNo}회차`}
                    {member.payoutReceived && member.payoutReceivedAt && ` · 기록일시 ${member.payoutReceivedAt}`}
                  </p>
                </div>

                <div className="actions" style={{ margin: 0 }}>
                  {member.payoutReceived ? (
                    <span className="pill">수령 완료</span>
                  ) : isLeader && !isDissolved ? (
                    <>
                      <button
                        type="button"
                        className="btn small"
                        disabled={processingId !== null}
                        onClick={() => openTransfer(member)}
                      >
                        {transfer?.memberId === member.memberId ? '지급 닫기' : '곗돈 지급'}
                      </button>
                      <button
                        type="button"
                        className="btn small soft"
                        disabled={processingId !== null}
                        onClick={() => handleMarkReceived(member)}
                      >
                        {processingId === member.memberId ? '기록 중...' : '수령 완료 표시'}
                      </button>
                    </>
                  ) : (
                    <span className="muted mini">미수령</span>
                  )}
                </div>
              </div>
              {transfer?.memberId === member.memberId && !member.payoutReceived && (
                <div className="policy-lock" style={{ margin: '6px 0 10px' }}>
                  {transfer.status === 'loading' && <p className="muted mini" style={{ margin: 0 }}>지급 정보를 불러오는 중이에요.</p>}
                  {transfer.status === 'ready' && transfer.preview && (() => {
                    const p = transfer.preview;
                    const accounts = p.recipientAccounts || [];
                    return (
                      <>
                        <p style={{ margin: 0 }}>
                          지급액 <b>{Number(p.amount).toLocaleString('ko-KR')}원</b>
                          <span className="muted mini"> (월 {Number(p.monthlyAmount).toLocaleString('ko-KR')}원 × 참여 {p.activeMemberCount}명)</span>
                        </p>
                        <p className="muted mini" style={{ marginTop: 4 }}>
                          보내는 계좌: {p.groupAccountMasked ? `${p.groupBankName} ${p.groupAccountMasked} · 잔액 ${Number(p.groupBalance).toLocaleString('ko-KR')}원` : '모의 은행 모임 계좌 없음'}
                        </p>
                        {accounts.length > 0 && (
                          <div style={{ marginTop: 8, maxWidth: 360 }}>
                            <SelectBox
                              aria-label="받는 계좌"
                              value={transfer.toFin}
                              onChange={e => setTransfer(prev => ({ ...prev, toFin: e.target.value, error: '' }))}
                              options={accounts.map(a => [a.fintechUseNum, `${a.bankName} ${a.accountMasked}${a.lastPaidFrom ? ' (회비 납입 계좌)' : ''}`])}
                            />
                          </div>
                        )}
                        {p.blockedReason && (
                          <p role="alert" style={{ color: '#c0392b', margin: '8px 0 0' }}>{p.blockedReason}</p>
                        )}
                        <div className="actions" style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn small"
                            disabled={!!p.blockedReason || !transfer.toFin || processingId !== null}
                            onClick={() => handleTransfer(member)}
                          >
                            {processingId === member.memberId ? '지급 중...' : '지급하기'}
                          </button>
                        </div>
                      </>
                    );
                  })()}
                  {transfer.error && (
                    <p role="alert" style={{ color: '#c0392b', margin: '8px 0 0' }}>{transfer.error}</p>
                  )}
                </div>
              )}
              </div>
            ))}
          </div>
        )}

        {actionError && (
          <p role="alert" style={{ color: '#c0392b', marginTop: 10 }}>
            {actionError}
          </p>
        )}
      </LoadState>
    </div>
  );
}
