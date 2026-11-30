/* F25 계원별 납입 현황 — 모임 홈 > 모임 정보 (서버 GET /api/v1/groups/{groupId}/payments) */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { proofs } from '../api';
import { LoadState } from './shared';

const STATUS_LABEL = {
  CONFIRMED: '납입 확인',
  PENDING: '확인 대기',
  REVISION: '보완 요청',
  NONE: '미제출',
};
/** 상태별 표시 색 (기존 pill 색 재사용) · 요약 순서 (MOA-105) */
const STATUS_PILL = { CONFIRMED: 'mine', PENDING: 'warn', REVISION: 'danger', NONE: '' };
const SUMMARY_ORDER = ['CONFIRMED', 'PENDING', 'REVISION', 'NONE'];

export default function PaymentStatusPanel({ groupId }) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [key, setKey] = useState(0);   // '다시 시도' 누르면 +1 → 다시 불러옴
  const nav = useNavigate();
  const toEvidence = () => nav(`/evidence?groupId=${groupId}`);

  useEffect(() => {
    let alive = true;   // 모임을 바꾼 뒤 늦게 온 이전 응답은 무시
    setState({ status: 'loading', data: null, error: '' });
    proofs.fetchPaymentStatusFromServer(groupId)
      .then(data => { if (alive) setState({ status: 'ready', data, error: '' }); })
      .catch(e => { if (alive) setState({ status: 'error', data: null, error: e.message || '납입 현황을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [groupId, key]);

  if (state.status !== 'ready') {
    return <div className="policy-panel"><h3>납입 현황</h3>
      <LoadState status={state.status} error={state.error} onRetry={() => setKey(k => k + 1)} loadingText="납입 현황을 불러오는 중이에요." />
    </div>;
  }

  const { payMonth, locked, members } = state.data;
  const showWarning = members.some(m => m.warningCount != null);   // 경고 횟수는 모임장에게만 옴
  const counts = members.reduce((acc, m) => ({ ...acc, [m.status]: (acc[m.status] || 0) + 1 }), {});
  return (
    <div className="policy-panel">
      <div className="item-head" style={{ alignItems: 'center', marginBottom: 14 }}>
        <h3 style={{ margin: 0 }}>납입 현황 · {payMonth.slice(0, 4)}년 {Number(payMonth.slice(4))}월분</h3>
        <button type="button" className="btn small soft" onClick={toEvidence}>납입 증빙 보기 →</button>
      </div>
      {!locked && members.length > 0 && <div className="actions" style={{ margin: '10px 0 4px', gap: 6 }}>
        {SUMMARY_ORDER.filter(st => counts[st]).map(st => <span key={st} className={`pill ${STATUS_PILL[st]}`}>{STATUS_LABEL[st]} {counts[st]}명</span>)}
      </div>}
      {locked && <p className="policy-lock" style={{ marginTop: 0 }}>본인 납입이 확인되기 전에는 다른 회원의 납입 현황을 볼 수 없습니다.</p>}
      <div className="tablewrap"><table className="policy-table">
        <thead><tr><th>회원</th><th>납입 상태</th>{showWarning && <th>경고</th>}</tr></thead>
        <tbody>{members.map((m, i) => (
          <tr key={i}>
            <td>{m.memberName}{m.me && ' (나)'}</td>
            <td><span className={`pill ${STATUS_PILL[m.status] ?? ''}`}>{STATUS_LABEL[m.status] || m.status}</span></td>
            {showWarning && <td>경고 {m.warningCount}회</td>}
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
