import {
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react';

import {
  fetchLeaderTransfer,
  createLeaderTransfer,
  decideLeaderTransfer,
  consentLeaderTransfer,
  confirmLeaderTransfer,
  cancelLeaderTransfer
} from '../api/leaderTransfers';
import { askConfirm } from './PromptDialog';
import { openbanking } from '../api';
import SelectBox from './SelectBox';

export default function LeaderTransferPanel({ groupId }) {

  const [data, setData] = useState(null);
  const [targetId, setTargetId] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [selectedFintechUseNum, setSelectedFintechUseNum] = useState('');
  const [accountError, setAccountError] = useState('');

  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const generation = useRef(0);
  const sendingRef = useRef(false);
  const alive = useRef(false);

  // ==============================================
  // 조회
  // ==============================================

  const load = useCallback(async () => {
    const token = ++generation.current;

    setLoading(true);
    setError('');

    try {
      const result =
        await fetchLeaderTransfer(groupId);

      if (
        !alive.current ||
        token !== generation.current
      ) {
        return;
      }

      if (
        String(result?.groupId) !== String(groupId)
      ) {
        throw new Error(
          '모임 응답이 일치하지 않아요.'
        );
      }

      setData(result);

    } catch (err) {

      if (
        alive.current &&
        token === generation.current
      ) {
        setData(null);
        setError(err.message);
      }

    } finally {

      if (
        alive.current &&
        token === generation.current
      ) {
        setLoading(false);
      }
    }
  }, [groupId]);

  useEffect(() => {
    alive.current = true;

    load();

    return () => {
      alive.current = false;
      generation.current += 1;
    };
  }, [load]);

  // ==============================================
  // POST 공통 처리
  // ==============================================

  const perform = async (
    action,
    question,
    successText
  ) => {
    if (
      sendingRef.current ||
      loading ||
      !data
    ) {
      return;
    }

    if (
      question &&
      !await askConfirm(question)
    ) {
      return;
    }

    sendingRef.current = true;

    setSending(true);
    setError('');
    setMessage('');

    generation.current += 1;

    try {
      const result = await action();

      if (!alive.current) {
        return;
      }

      if (
        String(result?.groupId) !== String(groupId)
      ) {
        throw new Error(
          '처리 결과 모임 ID가 일치하지 않습니다.'
        );
      }

      setData(result);
      setMessage(successText);

    } catch (err) {

      if (alive.current) {
        setError(
          `${err.message} ` +
          '재제출 전에 새로고침으로 상태를 확인해 주세요.'
        );

        setData(null);
      }

    } finally {

      sendingRef.current = false;

      if (alive.current) {
        setSending(false);
      }
    }
  };

  // ==============================================
  // 상태
  // ==============================================

  const pending =
    data?.status === 'PENDING' &&
    !!data?.transferId;

  useEffect(() => {
    if (!pending || !data?.isTarget || data.targetAccepted) {
      setAccounts([]);
      setAccountsLoading(false);
      setSelectedFintechUseNum('');
      setAccountError('');
      return undefined;
    }

    let active = true;
    setAccountsLoading(true);
    setAccounts([]);
    setSelectedFintechUseNum('');
    setAccountError('');
    openbanking.fetchOverview()
      .then(overview => {
        if (!active) return;
        const ownedActiveAccounts = Array.isArray(overview?.accounts)
          ? overview.accounts.filter(account => account.status === 'ACTIVE')
          : [];
        setAccounts(ownedActiveAccounts);
        setSelectedFintechUseNum(current =>
          ownedActiveAccounts.some(account => account.fintechUseNum === current)
            ? current
            : ownedActiveAccounts[0]?.fintechUseNum || '',
        );
      })
      .catch(error => {
        if (active) setAccountError(error?.message || '내 인증 계좌를 불러오지 못했습니다.');
      })
      .finally(() => {
        if (active) setAccountsLoading(false);
      });

    return () => { active = false; };
  }, [data?.isTarget, data?.targetAccepted, data?.transferId, groupId, pending]);

  const candidates =
    Array.isArray(data?.candidates)
      ? data.candidates
      : [];

  // ==============================================
  // 화면
  // ==============================================

  return (
    <section
      className="card"
      style={{ marginTop: 16 }}
      aria-busy={loading || sending}
    >
      {/* 제목 줄 오른쪽에 새로고침 (아래 글자와 붙어 보이지 않게, MOA-105) */}
      <div className="item-head leader-head">
        <h3>모임장 권한 승계</h3>
        <button
          type="button"
          className="btn small soft"
          disabled={loading || sending}
          onClick={load}
        >
          {loading ? '조회 중...' : '새로고침'}
        </button>
      </div>

      <p className="muted">
        새 모임장이 본인 인증 계좌를 선택하면, 모임원 전원 동의 후 모임장 권한과 모임 계좌를 함께 인계합니다.
      </p>

      {error && (
        <p
          role="alert"
          style={{ color: '#b91c1c' }}
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          style={{ color: '#15803d' }}
        >
          {message}
        </p>
      )}

      {/* ===================================== */}
      {/* 모임장 신규 신청 */}
      {/* ===================================== */}

      {data?.status === 'NONE' &&
        data.isOwner && (
          // 다른 입력 칸과 같은 모양(field): 위에 이름표, 아래 선택 칸 + 오른쪽 신청 버튼 (MOA-105)
          <div className="transfer-form">
           <div className="field">
            <label
              htmlFor={`transfer-target-${groupId}`}
            >
              다음 모임장
            </label>

            <SelectBox
              id={`transfer-target-${groupId}`}
              value={targetId}
              disabled={sending || loading}
              onChange={event =>
                setTargetId(event.target.value)
              }
            >
              <option value="">
                승계할 회원을 골라 주세요
              </option>

              {candidates.map(member => (
                <option
                  key={member.memberId}
                  value={member.memberId}
                >
                  {member.name}
                </option>
              ))}
            </SelectBox>
           </div>

            <button
              type="button"
              className="btn primary"
              disabled={
                !targetId ||
                sending ||
                loading
              }
              onClick={() =>
                perform(
                  () =>
                    createLeaderTransfer(
                      groupId,
                      targetId
                    ),
                  '선택한 회원을 다음 모임장으로 지정할까요?',
                  '승계 요청을 등록했습니다.'
                )
              }
            >
              승계 신청
            </button>

          </div>
        )}

      {/* ===================================== */}
      {/* 진행 중 신청 없음 */}
      {/* ===================================== */}

      {data?.status === 'NONE' &&
        !data.isOwner && (
          <p>
            현재 진행 중인 승계 신청이 없어요.
          </p>
        )}

      {/* ===================================== */}
      {/* 진행 중 승계 */}
      {/* ===================================== */}

      {pending && (
        <div style={{ marginTop: 12 }}>

          <h4>
            승계 신청 #{data.transferId}
          </h4>

          <p>
            현재 모임장 {data.fromMemberName || `회원 #${data.fromMemberId}`}
            {' → '}
            대상 회원 {data.toMemberName || `회원 #${data.toMemberId}`}
          </p>

          <p>
            대상 회원 수락:
            {' '}
            <strong>
              {data.targetAccepted
                ? '수락 완료'
                : '대기 중'}
            </strong>
          </p>

          {data.targetAccepted && data.accountBankName && data.accountMasked && (
            <div className="detail-panel">
              <strong>인계될 모임 계좌</strong>
              <p className="mini" style={{ margin: '6px 0 0' }}>
                {data.accountBankName} {data.accountMasked}
                <br />
                최종 확정 시 기존 모임 계좌의 모의 잔액 전액이 이 계좌로 이전됩니다.
              </p>
            </div>
          )}

          {data.targetAccepted && (!data.accountBankName || !data.accountMasked) && (
            <p role="alert" style={{ color: '#b91c1c' }}>
              승계 계좌 정보를 확인할 수 없어 진행할 수 없습니다. 기존 모임장이 신청을 취소한 뒤 다시 요청해야 합니다.
            </p>
          )}

          <p>
            활성 회원 동의:
            {' '}
            <strong>
              {data.agreedMembers}
              {' / '}
              {data.totalMembers}
            </strong>
          </p>

          <p>
            미응답:
            {' '}
            {data.pendingMembers}명
          </p>

          <p>
            내 동의 상태:
            {' '}
            {data.myConsent === 'Y'
              ? '동의 완료'
              : data.myConsent === 'N'
                ? '거절 완료'
                : '미응답'}
          </p>

          {/* ================================= */}
          {/* 승계 대상 수락 / 거절 */}
          {/* ================================= */}

          {data.isTarget &&
            !data.targetAccepted && (
              <div>
                <div className="field" style={{ marginTop: 12, maxWidth: 480 }}>
                  <label htmlFor={`transfer-account-${groupId}`}>승계받을 모임 계좌</label>
                  <SelectBox
                    id={`transfer-account-${groupId}`}
                    value={selectedFintechUseNum}
                    disabled={sending || loading || accountsLoading || accounts.length === 0}
                    onChange={event => setSelectedFintechUseNum(event.target.value)}
                  >
                    <option value="">인증된 본인 계좌를 선택해 주세요</option>
                    {accounts.map(account => (
                      <option key={account.fintechUseNum} value={account.fintechUseNum}>
                        {account.bankName} {account.accountMasked} · 잔액 {Number(account.balanceAmt || 0).toLocaleString('ko-KR')}원
                      </option>
                    ))}
                  </SelectBox>
                </div>
                {accountError && <p role="alert" style={{ color: '#b91c1c' }}>{accountError}</p>}
                {accountsLoading && <p className="muted">내 인증 계좌를 불러오는 중입니다.</p>}
                {accounts.length === 0 && !accountsLoading && !accountError && (
                  <p className="muted">
                    선택할 수 있는 활성 인증 계좌가 없습니다. <a href="/openbanking">오픈뱅킹에서 계좌를 먼저 연결해 주세요.</a>
                  </p>
                )}
                <div className="actions">
                  <button
                    type="button"
                    className="btn primary"
                    disabled={sending || loading || accountsLoading || !selectedFintechUseNum}
                    onClick={() =>
                      perform(
                        () =>
                          decideLeaderTransfer(
                            groupId,
                            data.transferId,
                            true,
                            selectedFintechUseNum
                          ),
                        '선택한 계좌와 모임장 권한 인계에 동의하시겠습니까? 모임원 전원 동의 후 최종 확정됩니다.',
                        '계좌를 포함한 승계를 수락했습니다.'
                      )
                    }
                  >
                    승계 대상 수락
                  </button>

                  <button
                    type="button"
                    className="btn soft"
                    disabled={sending}
                    onClick={() =>
                      perform(
                        () =>
                          decideLeaderTransfer(
                            groupId,
                            data.transferId,
                            false
                          ),
                        '거절하면 현재 승계 신청이 종료됩니다. 진행할까요?',
                        '승계 신청을 거절했습니다.'
                      )
                    }
                  >
                    승계 대상 거절
                  </button>
                </div>
              </div>
            )}

          {/* ================================= */}
          {/* 회원 동의 / 거절 */}
          {/* ================================= */}

          {data.canConsent &&
            data.myConsent == null && (
              <div className="actions">

                <button
                  type="button"
                  className="btn primary"
                  disabled={sending}
                  onClick={() =>
                    perform(
                      () =>
                        consentLeaderTransfer(
                          groupId,
                          data.transferId,
                          true
                        ),
                      `모임장과 모임 계좌(${data.accountBankName || ''} ${data.accountMasked || ''}) 인계에 동의하시겠습니까? 동의 후 변경할 수 없습니다.`,
                      '모임장·계좌 인계에 동의했습니다.'
                    )
                  }
                >
                  승계 동의
                </button>

                <button
                  type="button"
                  className="btn soft"
                  disabled={sending}
                  onClick={() =>
                    perform(
                      () =>
                        consentLeaderTransfer(
                          groupId,
                          data.transferId,
                          false
                        ),
                      '거절하면 현재 승계 신청이 종료됩니다. 진행할까요?',
                      '승계 신청을 거절했습니다.'
                    )
                  }
                >
                  승계 거절
                </button>

              </div>
            )}

          {/* ================================= */}
          {/* 기존 모임장 최종 확정 / 취소 */}
          {/* ================================= */}

          {data.isOwner && (
            <div
              className="actions"
              style={{ marginTop: 12 }}
            >
              <button
                type="button"
                className="btn primary"
                disabled={
                  sending ||
                  !data.canConfirm
                }
                onClick={() =>
                  perform(
                    () =>
                      confirmLeaderTransfer(
                        groupId,
                        data.transferId
                      ),
                    `활성 회원 전원 동의가 완료됐습니다.\n모의 잔액을 ${data.accountBankName || ''} ${data.accountMasked || ''} 계좌로 이전하고 모임장 승계를 확정할까요?`,
                    '모임장과 모임 계좌 승계가 확정됐습니다. 모임 목록을 새로고침해 주세요.'
                  )
                }
              >
                승계 최종 확정
              </button>

              <button
                type="button"
                className="btn soft"
                disabled={sending}
                onClick={() =>
                  perform(
                    () =>
                      cancelLeaderTransfer(
                        groupId,
                        data.transferId
                      ),
                    '진행 중인 승계 신청을 취소할까요?',
                    '승계 신청을 취소했습니다.'
                  )
                }
              >
                승계 신청 취소
              </button>
            </div>
          )}

        </div>
      )}
    </section>
  );
}
