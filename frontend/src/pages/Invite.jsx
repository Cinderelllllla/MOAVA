/* S01b 초대 — F16 / F18
 *
 * /invite?t=토큰
 *   → 모임장이 보낸 초대 링크로만 들어온다. 비공개 모임이면 6자리 인증코드 입력 후 가입 신청
 *   (모임 ID 를 직접 입력하던 화면은 MOA-105 에서 삭제 — 초대는 "링크 + 인증코드" 만 쓴다)
 * 토큰 없이 /invite 로 오면 로그인 전엔 서비스 소개, 로그인 후엔 계모임 찾기로 보낸다
 */

import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';

import { useApp } from '../common/store';
import { groups } from '../api';
import { PageHead, Card } from '../components/ui';
import { LoadState } from '../components/shared';
import { formatRegionFromServer } from '../common/regions';
import Icon from '../components/Icon';

/* =========================================
   공통 함수
   ========================================= */

function isValidGroupId(value) {
  const text = String(value ?? '').trim();

  return (
    /^[1-9]\d*$/.test(text) &&
    Number.isSafeInteger(Number(text))
  );
}

function isVerificationSuccessful(result) {
  return (
    result?.status === 'VERIFIED' ||
    result?.status === 'ALREADY_VERIFIED'
  );
}

function hasVerifiedRecord(result) {
  return result?.verified === true;
}

function canRequestJoinWithVerification(result) {
  return (
    !isLocked(result) &&
    (
      isVerificationSuccessful(result) ||
      hasVerifiedRecord(result)
    )
  );
}

function isLocked(result) {
  return result?.status === 'LOCKED';
}

/* =========================================
   Invite
   ========================================= */

export default function Invite() {
  const { session, isAdmin } = useApp();
  const [sp] = useSearchParams();

  const t = sp.get('t') || '';
  // 로그인·회원가입 후 이 초대 화면으로 돌아오기 위한 주소 꼬리 (?t=토큰)
  const returnQuery = `?${new URLSearchParams({ t }).toString()}`;

  /* =========================================
     토큰 방식 상태
     ========================================= */

  const [invite, setInvite] = useState({
    status: 'loading',
    group: null,
    error: ''
  });

  const [retry, setRetry] = useState(0);

  const [joinCode, setJoinCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifyError, setVerifyError] = useState('');
  const [tokenStateLoading, setTokenStateLoading] = useState(false);

  const [joining, setJoining] = useState(false);
  const [joinResult, setJoinResult] = useState(null);
  const [joinError, setJoinError] = useState('');

  /* =========================================
     F18 — 토큰으로 모임 조회
     ========================================= */

  useEffect(() => {
    if (!session || isAdmin || !t) {
      return undefined;
    }

    let alive = true;

    setInvite({
      status: 'loading',
      group: null,
      error: ''
    });

    setVerifyResult(null);
    setJoinResult(null);
    setJoinError('');

    groups.fetchInvite(t)
      .then(group => {
        if (!alive) return;

        setInvite({
          status: 'ready',
          group,
          error: ''
        });
      })
      .catch(error => {
        if (!alive) return;

        setInvite({
          status: 'error',
          group: null,
          error: error.message
        });
      });

    return () => {
      alive = false;
    };
  }, [session, isAdmin, t, retry]);

  /* =========================================
     F18 — 토큰 방식 F5 인증 상태 복원
     ========================================= */

  const tokenGroupId = invite.group?.groupId;
  const tokenVisibility = invite.group?.visibility;

  useEffect(() => {
    if (
      !session ||
      isAdmin ||
      !t ||
      invite.status !== 'ready' ||
      tokenVisibility !== 'PRIVATE' ||
      !isValidGroupId(tokenGroupId)
    ) {
      setTokenStateLoading(false);
      return undefined;
    }

    let alive = true;

    setTokenStateLoading(true);
    setVerifyResult(null);
    setVerifyError('');

    groups.fetchJoinCodeVerificationState(tokenGroupId)
      .then(result => {
        if (!alive) return;

        setVerifyResult(result);
      })
      .catch(error => {
        if (!alive) return;

        setVerifyError(
          error.message ||
          '인증 상태를 불러오지 못했어요.'
        );
      })
      .finally(() => {
        if (alive) {
          setTokenStateLoading(false);
        }
      });

    return () => {
      alive = false;
    };
  }, [
    session,
    isAdmin,
    t,
    invite.status,
    tokenGroupId,
    tokenVisibility
  ]);

  /* =========================================
     F18 — 토큰 방식 인증코드 검증
     ========================================= */

  const handleVerifyJoinCode = async e => {
    e.preventDefault();

    if (verifying || tokenStateLoading) return;

    const groupId = invite.group?.groupId;

    if (!isValidGroupId(groupId)) {
      setVerifyError('모임 정보를 확인할 수 없어요.');
      return;
    }

    if (!/^\d{6}$/.test(joinCode)) {
      setVerifyError('6자리 숫자 인증코드를 입력해 주세요.');
      return;
    }

    setVerifying(true);
    setVerifyError('');
    setVerifyResult(null);

    try {
      const result = await groups.verifyJoinCode(
        groupId,
        joinCode
      );

      setVerifyResult(result);

      if (isVerificationSuccessful(result)) {
        setJoinCode('');
      }
    } catch (error) {
      setVerifyError(
        error.message ||
        '인증 중 오류가 발생했어요.'
      );
    } finally {
      setVerifying(false);
    }
  };

  /* =========================================
     F16 — 토큰 방식 가입 신청
     ========================================= */

  const handleJoinRequest = async () => {
    if (joining || joinResult || tokenStateLoading) {
      return;
    }

    const groupId = invite.group?.groupId;

    if (!isValidGroupId(groupId)) {
      setJoinError('모임 정보를 확인할 수 없어요.');
      return;
    }

    const isPrivate =
      invite.group.visibility === 'PRIVATE';

    if (
      isPrivate &&
      !canRequestJoinWithVerification(verifyResult)
    ) {
      setJoinError(
        '먼저 비공개 모임 인증을 완료해 주세요.'
      );
      return;
    }

    setJoining(true);
    setJoinError('');

    try {
      const result = await groups.requestJoinGroup(
        groupId,
        isPrivate ? 'INVITE' : 'SEARCH'
      );

      setJoinResult(result);
    } catch (error) {
      setJoinError(
        error.message ||
        '가입 신청 중 오류가 발생했어요.'
      );
    } finally {
      setJoining(false);
    }
  };

  /* =========================================
     비로그인 화면
     ========================================= */

  // 초대 링크(?t=) 없이 들어오면 보여 줄 화면이 없다 → 로그인 전엔 서비스 소개, 로그인 후엔 계모임 찾기
  if (!t) {
    return <Navigate to={session && !isAdmin ? '/groups' : '/'} replace />;
  }

  if (!session) {
    return (
      <div className="moava-guest-wrap">
        <div className="moava-guest-card">
          <h1>MOAVA 모임에 초대되었어요!</h1>

          <p className="muted">
            초대받은 모임을 확인하려면 MOAVA 계정이 필요합니다. 로그인 또는 회원가입 후 이 모임으로 돌아옵니다.
          </p>

          <div className="actions">
            <Link
              className="btn primary"
              to={`/login${returnQuery}`}
            >
              기존 회원 · 로그인
            </Link>

            <Link
              className="btn soft"
              to={`/signup${returnQuery}`}
            >
              처음이에요 · 회원가입
            </Link>
          </div>

          <div
            className="actions"
            style={{ marginTop: 12 }}
          >
            <Link className="btn soft" to="/">
              서비스 소개로
            </Link>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================
     관리자 접근 제한
     ========================================= */

  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  /* =========================================
     토큰 기반 초대 화면
     /invite?t=토큰
     ========================================= */

  const g = invite.group;

  const verified = isVerificationSuccessful(verifyResult);
  const locked = isLocked(verifyResult);

  const canRequestJoin =
    canRequestJoinWithVerification(verifyResult);

  return (
    <>
      <PageHead
        kicker="GROUP INVITATION"
        title="초대받은 계모임"
        sub="가입 승인 전에는 채팅과 납입 정보에 접근할 수 없습니다."
      />

      <Card>
        <LoadState
          status={invite.status}
          error={invite.error}
          onRetry={() => setRetry(x => x + 1)}
          loadingText="초대받은 모임을 확인하는 중이에요."
        >
          {g && (
            <div className="policy-invite-card">
              <span className="pill">
                {g.visibility === 'PRIVATE'
                  ? '비공개 모임'
                  : '공개 모임'}
              </span>

              <h2>{g.title}</h2>

              <p>
                {formatRegionFromServer(g)}
                {' · '}
                {groups.purposeLabel(g.purpose)}
              </p>

              {/* 가입 절차 (MOA-105): ① 인증코드 확인(비공개만) → ② 가입 신청.
                  끝난 단계는 초록 체크 한 줄로 접고, 지금 할 단계만 크게 보여 준다 (예전엔 주황 상자 두 개가 나란히 있었다) */}
              <ol className="invite-steps">
                {g.visibility === 'PRIVATE' && (
                  <li className={`invite-step ${verified ? 'done' : 'current'}`}>
                    <div className="invite-step-head">
                      <span className="invite-step-no" aria-hidden="true">{verified ? <Icon name="tick" size={16} /> : 1}</span>
                      <div>
                        <b>인증코드 확인</b>
                        <small>{verified ? '모임장이 보낸 인증코드가 확인됐어요.' : '모임장에게 받은 6자리 인증코드를 입력해 주세요.'}</small>
                      </div>
                      {verified && <span className="invite-step-badge">완료</span>}
                    </div>

                    {tokenStateLoading && (
                      <p className="muted mini" role="status">인증 상태를 확인하는 중이에요.</p>
                    )}

                    {!verified && !tokenStateLoading && (
                      <form className="invite-form" onSubmit={handleVerifyJoinCode}>
                        <div className="invite-code-row">
                          <div className="field invite-code-only">
                            <label htmlFor="token-join-code" className="sr-only">6자리 인증코드</label>
                            <input
                              id="token-join-code"
                              className="code-input"
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={6}
                              placeholder="000000"
                              value={joinCode}
                              disabled={verifying || locked || tokenStateLoading}
                              onChange={e => {
                                setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                                setVerifyError('');
                              }}
                            />
                          </div>
                          <button
                            type="submit"
                            className="btn primary"
                            disabled={verifying || locked || joinCode.length !== 6}
                          >
                            {verifying ? '확인 중...' : '인증코드 확인'}
                          </button>
                        </div>
                      </form>
                    )}

                    {verifyError && <p className="invite-alert" role="alert">{verifyError}</p>}

                    {verifyResult && !verified && ['INVALID_CODE', 'LOCKED'].includes(verifyResult.status) && (
                      <p className="invite-alert" role="status">
                        {locked
                          ? '인증코드 입력에 3회 실패했어요. 모임장에게 인증코드 재발급을 요청해 주세요.'
                          : `${verifyResult.message || '인증코드가 맞지 않아요.'}${verifyResult.remainingAttempts != null ? ` (남은 시도 ${verifyResult.remainingAttempts}회)` : ''}`}
                      </p>
                    )}
                  </li>
                )}

                {/* F16 — 가입 신청 */}
                {(() => {
                  const waiting = g.visibility === 'PRIVATE' && !canRequestJoin;   // 앞 단계(인증)가 아직
                  const applied = joinResult?.status === 'PENDING';
                  const no = g.visibility === 'PRIVATE' ? 2 : 1;
                  return <li className={`invite-step ${applied ? 'done' : waiting ? 'locked' : 'current'}`}>
                    <div className="invite-step-head">
                      <span className="invite-step-no" aria-hidden="true">{applied ? <Icon name="tick" size={16} /> : no}</span>
                      <div>
                        <b>{applied ? '가입 신청 완료' : '가입 신청'}</b>
                        <small>
                          {applied
                            ? '모임장이 승인하면 알림으로 알려 드려요. 승인 전에는 채팅과 납입 기능을 쓸 수 없어요.'
                            : waiting
                              ? '인증코드를 확인하면 가입 신청할 수 있어요.'
                              : '신청하면 모임장이 확인한 뒤 승인해요.'}
                        </small>
                      </div>
                      {applied && <span className="invite-step-badge">승인 대기</span>}
                    </div>

                    {!applied && !waiting && (
                      <div className="invite-step-action">
                        <button
                          type="button"
                          className="btn primary"
                          onClick={handleJoinRequest}
                          disabled={joining || tokenStateLoading}
                        >
                          {joining ? '신청 중...' : '가입 신청하기'}
                        </button>
                      </div>
                    )}

                    {joinError && <p className="invite-alert" role="alert">{joinError}</p>}
                  </li>;
                })()}
              </ol>

              <div
                className="actions"
                style={{ marginTop: 12 }}
              >
                <Link
                  className="btn soft"
                  to="/dashboard"
                >
                  마이 홈
                </Link>
              </div>
            </div>
          )}
        </LoadState>
      </Card>
    </>
  );
}