/* 납입 증빙 목록 (MOA-105) — 납입 증빙 화면에서 모임 상세 > 납입 칸(납입 현황 아래)으로 옮겼다.
   - 5건씩 페이지, 납입 귀속 월 필터, 첨부파일 보기(가로로 나란히), 모임장 승인·보완 요청
   - '보완 재제출'은 납입 증빙 화면(/evidence?groupId=…&redo=증빙번호)으로 보내 그곳에서 다시 올린다 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { proofs } from '../api';
import { getAccessTokenMemberId } from '../api/auth';
import { Empty } from './ui';
import { ProofAttachment } from './shared';
import SelectBox from './SelectBox';
import Pager, { pageSlice } from './Pager';
import { krw } from '../common/format';

const STATUS_FROM_BE = { PENDING: '확인 대기', CONFIRMED: '납입 확인', REVISION: '보완 요청' };
const PAGE_SIZE = 5;
/** 상태 칩 색: 납입 현황 표(PaymentStatusPanel)와 같게 */
const STATUS_PILL = { '납입 확인': 'mine', '확인 대기': 'warn', '보완 요청': 'danger' };
/** '2026-12' → '2026년 12월분' */
const periodLabel = (period) => `${String(period).replace('-', '년 ')}월분`;

export default function ProofList({ groupId, isOwner }) {
  const { run } = useApp();
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [attachmentsByProof, setAttachmentsByProof] = useState({});
  const objectUrlsRef = useRef([]);
  const [reviewingId, setReviewingId] = useState(null);
  const [revision, setRevision] = useState({ id: null, memo: '' });
  const [periodFilter, setPeriodFilter] = useState('');
  const [page, setPage] = useState(0);
  // 첨부파일을 펼쳐 둔 증빙 (한 번 받아 온 파일은 접어도 기억해 두고, 다시 펼칠 때 바로 보여 준다)
  const [openIds, setOpenIds] = useState([]);
  const toggleFiles = (proof) => {
    if (openIds.includes(proof.id)) { setOpenIds((ids) => ids.filter((id) => id !== proof.id)); return; }
    setOpenIds((ids) => [...ids, proof.id]);
    void loadAttachments(proof);
  };

  const revokeAll = () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  };
  useEffect(() => () => revokeAll(), []);

  useEffect(() => {
    if (!groupId) return undefined;
    let cancelled = false;
    revokeAll();
    setAttachmentsByProof({});
    setLoading(true);
    setError('');
    proofs.fetchProofsFromServer(groupId)
      .then((list) => {
        if (cancelled) return;
        setItems((list || []).map((p) => ({ ...p, status: STATUS_FROM_BE[p.status] || p.status, files: p.files || [] })).reverse());
      })
      .catch((e) => { if (!cancelled) setError(e.message || '증빙 목록을 불러오지 못했습니다.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [groupId, refresh]);

  // 필터·목록이 바뀌면 첫 페이지로
  useEffect(() => { setPage(0); }, [periodFilter, groupId]);

  const loadAttachments = async (proof) => {
    const current = attachmentsByProof[proof.id];
    if (current?.loading || current?.loaded) return;
    setAttachmentsByProof((prev) => ({ ...prev, [proof.id]: { loading: true, loaded: false, files: [], error: '' } }));
    try {
      const detail = await proofs.fetchProofDetailFromServer(groupId, proof.id);
      const loadedFiles = await Promise.all((detail.files || []).map(async (file) => {
        const blob = await proofs.fetchProofFileFromServer(groupId, proof.id, file.fileId);
        const url = URL.createObjectURL(blob);
        objectUrlsRef.current.push(url);
        return { ...file, url };
      }));
      setItems((prev) => prev.map((item) => (item.id === proof.id ? {
        ...item,
        memberName: detail.memberName || item.memberName,
        reviewMemo: detail.reviewMemo || item.reviewMemo,
        resubmitCount: detail.resubmitCount ?? item.resubmitCount,
        status: STATUS_FROM_BE[detail.status] || detail.status || item.status,
      } : item)));
      setAttachmentsByProof((prev) => ({ ...prev, [proof.id]: { loading: false, loaded: true, files: loadedFiles, error: '' } }));
    } catch (e) {
      setAttachmentsByProof((prev) => ({ ...prev, [proof.id]: { loading: false, loaded: false, files: [], error: e?.message || '첨부 파일을 불러오지 못했습니다.' } }));
    }
  };

  const review = async (proof, decision, reviewMemo = '') => {
    if (reviewingId != null) return;
    setReviewingId(proof.id);
    try {
      await run(async () => {
        await proofs.reviewProofOnServer(groupId, proof.id, decision, reviewMemo);
        setRefresh((c) => c + 1);
      }, decision === 'CONFIRMED' ? '납입을 승인했어요.' : '보완 요청을 보냈어요.');
    } finally {
      setReviewingId(null);
    }
  };
  const sendRevision = (proof) => {
    const memo = revision.memo.trim();
    if (!memo || reviewingId != null) return;
    setRevision({ id: null, memo: '' });
    void review(proof, 'REVISION', memo);
  };

  const filtered = items.filter((p) => !periodFilter || p.period === periodFilter);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const myId = getAccessTokenMemberId();

  return <div className="proof-list-section">
    <div className="item-head proof-list-head">
      <h3>증빙 목록</h3>
      {items.length > 0 && <div className="proof-period-filter">
        <SelectBox value={periodFilter} aria-label="납입 귀속 월로 거르기" onChange={(e) => setPeriodFilter(e.target.value)}>
          <option value="">전체 기간</option>
          {[...new Set(items.map((p) => p.period).filter(Boolean))].sort().reverse().map((period) => (
            <option key={period} value={period}>{periodLabel(period)}</option>
          ))}
        </SelectBox>
      </div>}
    </div>

    {loading ? <p className="muted mini">증빙 목록을 불러오는 중입니다.</p>
      : error ? <p className="warning mini" role="alert">{error}{' '}
        <button type="button" className="btn small soft" onClick={() => setRefresh((c) => c + 1)}>다시 시도</button></p>
        : items.length === 0 ? <Empty pose={false}>이 모임에 등록된 납입 증빙이 없습니다.</Empty>
          : filtered.length === 0 ? <Empty pose={false}>{periodLabel(periodFilter)} 증빙이 없어요.</Empty>
            : <>
              <div className="proof-cards">
                {pageSlice(filtered, page, PAGE_SIZE).map((proof) => {
                  const att = attachmentsByProof[proof.id];
                  return <div className="proof-card" key={proof.id}>
                    {/* 제목 줄: 몇 월분 · 회차 · 낸 사람 + 상태 (납입 현황 표와 같은 색) */}
                    <div className="proof-card-head">
                      <b>{proof.period ? periodLabel(proof.period) : '귀속 월 미지정'} · {proof.round}회차 · {proof.memberName}</b>
                      <span className={`pill ${STATUS_PILL[proof.status] || ''}`}>{proof.status}</span>
                    </div>
                    <p className="proof-card-meta">
                      {krw(proof.amount)} · 납입일 {proof.date}
                      {proof.ref ? ` · 참조번호 ${proof.ref}` : ''}
                      {proof.resubmitCount > 0 && ` · 재제출 ${proof.resubmitCount}회`}
                    </p>
                    {proof.reviewMemo && <div className="redo-reason proof-card-reason"><span>보완 사유</span><p>{proof.reviewMemo}</p></div>}

                    {/* 첨부파일은 가로로 나란히 (MOA-105) */}
                    {att?.loaded && openIds.includes(proof.id) && (att.files.length === 0
                      ? <p className="muted mini">첨부 파일이 없습니다.</p>
                      : <div className="proof-files">
                        {att.files.map((file) => file.url && (file.mimeType === 'application/pdf'
                          ? <a className="pdf-proof-link" href={file.url} target="_blank" rel="noopener noreferrer" key={file.fileId}>PDF 증빙 보기</a>
                          : <ProofAttachment key={file.fileId} data={file.url} />))}
                      </div>)}
                    {att?.error && <p className="warning mini">{att.error}</p>}

                    {/* 버튼은 한 줄: 왼쪽 첨부파일 보기, 오른쪽 할 일(승인·보완 요청 / 보완 재제출) */}
                    <div className="proof-card-actions">
                      {/* 첨부파일 보기 ↔ 첨부파일 닫기 (MOA-105) */}
                      <button type="button" className="btn small soft" disabled={att?.loading} onClick={() => toggleFiles(proof)}>
                        {att?.loading ? '불러오는 중...' : openIds.includes(proof.id) && att?.loaded ? '첨부파일 닫기' : '첨부파일 보기'}
                      </button>
                      <div className="proof-card-actions-right">
                        {proof.status === '보완 요청' && Number(proof.memberId) === myId && (
                          <button type="button" className="btn small primary"
                            onClick={() => nav(`/evidence?groupId=${groupId}&redo=${proof.id}`)}>보완 재제출</button>
                        )}
                        {proof.status === '확인 대기' && isOwner && revision.id !== proof.id && <>
                          <button type="button" className="btn small soft" disabled={reviewingId != null} onClick={() => setRevision({ id: proof.id, memo: '' })}>보완 요청</button>
                          <button type="button" className="btn small primary" disabled={reviewingId != null} onClick={() => void review(proof, 'CONFIRMED')}>
                            {reviewingId === proof.id ? '처리 중...' : '납입 승인'}
                          </button>
                        </>}
                      </div>
                    </div>
                    {revision.id === proof.id && <form className="revision-form" onSubmit={(e) => { e.preventDefault(); sendRevision(proof); }}>
                      <input className="control" autoFocus maxLength={200} placeholder="보완 요청 사유 (예: 입금자명 불일치, 금액 식별 불가)"
                        aria-label="보완 요청 사유" value={revision.memo} onChange={(e) => setRevision((r) => ({ ...r, memo: e.target.value }))} />
                      <button type="submit" className="btn small primary" disabled={reviewingId != null || !revision.memo.trim()}>보내기</button>
                      <button type="button" className="btn small soft" disabled={reviewingId != null} onClick={() => setRevision({ id: null, memo: '' })}>취소</button>
                    </form>}
                  </div>;
                })}
              </div>
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>}
  </div>;
}
