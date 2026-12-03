/* S12 납입 증빙 — 서버에서 모임장 소유 모임과 증빙을 조회·심사 */
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../common/store';
import { useInitialGroupId } from '../common/useInitialGroupId';
import { groups, proofs } from '../api';
import { getAccessTokenMemberId } from '../api/auth';
import { PageHead, Card, Empty, Field, Input } from '../components/ui';
import ManageTabs, { ManageGate } from '../components/ManageTabs';
import { ProofAttachment } from '../components/shared';
import DatePicker from '../components/DatePicker';
import { krw, todayStr, won } from '../common/format';
import SelectBox from '../components/SelectBox';

const STATUS_FROM_BE = {
  PENDING: '확인 대기',
  CONFIRMED: '납입 확인',
  REVISION: '보완 요청',
};
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const currentPeriod = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
/** 'YYYY-MM-DD…' → 'YYYY-MM-DD' (서버 날짜 문자열 앞 10자리) */
const dayOf = (v) => (v ? String(v).slice(0, 10) : '');
/** '2026-12' → '2026년 12월분' */
const periodLabel = (period) => `${String(period).replace('-', '년 ')}월분`;
/** 회차 → 납입 귀속 월 'YYYY-MM'. 서버 PaymentProofService.validateRoundPayMonth 와 같은 계산 (MOA-105):
 *  운영 시작 달의 납입일이 시작일보다 앞이면 첫 회차는 다음 달, 아니면 시작 달. 그 뒤 회차마다 한 달씩 */
function periodOfRound(startedAt, payDay, round) {
  if (!startedAt || !payDay || !(Number(round) >= 1)) return '';
  const [y, m, d] = startedAt.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const firstOffset = Math.min(Number(payDay), lastDay) < d ? 1 : 0;
  const date = new Date(y, m - 1 + firstOffset + Number(round) - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export default function Evidence() {
  const { run, toast } = useApp();
  const [serverGroups, setServerGroups] = useState([]);
  const pickGroup = useInitialGroupId();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlGroupId = searchParams.get('groupId') || '';
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState('');
  const [groupsRefresh, setGroupsRefresh] = useState(0);
  const [items, setItems] = useState([]);
  const [proofsLoading, setProofsLoading] = useState(false);
  const [proofsError, setProofsError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState({ period: currentPeriod(), round: 1, date: todayStr() });
  // 고른 증빙 파일: { name: 파일 이름, data: data URL } (이름은 화면 표시용, 서버에는 data 만 보낸다)
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);
  const [redo, setRedo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [attachmentsByProof, setAttachmentsByProof] = useState({});
  const objectUrlsRef = useRef([]);
  // 증빙 목록 필터: 납입 귀속 월 ('' = 전체, MOA-105)
  const [periodFilter, setPeriodFilter] = useState('');
  // 파일을 끌어다 놓는 중인지 (드롭 영역 테두리 강조)
  const [dragging, setDragging] = useState(false);

  const revokeAllObjectUrls = () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  };

  useEffect(() => () => revokeAllObjectUrls(), []);

  useEffect(() => {
    let cancelled = false;
    setGroupsLoading(true);
    setGroupsError('');

    groups.fetchMyGroups()
      .then((result) => {
        if (cancelled) return;
        setServerGroups(result);
        // 알림에서 들어온 경우(?groupId=) 첫 로드에만 그 모임을 선택
        setSelectedGroupId(pickGroup(result));
      })
      .catch((error) => {
        if (!cancelled) setGroupsError(error.message || '모임 목록을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!cancelled) setGroupsLoading(false);
      });

    return () => { cancelled = true; };
  }, [groupsRefresh, pickGroup]);

  const selectedGroup = serverGroups.find(
    (group) => String(group.groupId) === String(selectedGroupId)
  );
  const isOwner = selectedGroup?.role === 'OWNER';   // 승인·보완 요청은 모임장만 (서버도 403으로 막음)
  const isActiveGroup = selectedGroup?.status === 'ACTIVE';
  // 실제 납입일은 모집이 끝난(운영 시작) 날부터 오늘까지만 고를 수 있다 (MOA-105).
  // 시작일은 내 계모임 목록 응답의 startedAt (모집 중이면 없음 → 오늘 이후만 막음)
  const minPayDate = dayOf(selectedGroup?.startedAt);
  // 이번 증빙의 귀속 월: 회차로 정해진다 (재제출이면 원래 귀속 월)
  const roundPeriod = redo ? redo.period : periodOfRound(minPayDate, selectedGroup?.payDay, form.round);
  const amountInManwon = Number(selectedGroup?.amount || 0) / 10000;

  useEffect(() => {
    revokeAllObjectUrls();
    setAttachmentsByProof({});

    if (!selectedGroup) {
      setItems([]);
      setProofsError('');
      setProofsLoading(false);
      return undefined;
    }

    let cancelled = false;
    setItems([]);
    setProofsError('');
    setProofsLoading(true);

    async function loadProofs() {
      try {
        const list = await proofs.fetchProofsFromServer(selectedGroup.groupId);
        if (!cancelled) {
          const normalized = (list || []).map((proof) => ({
            ...proof,
            status: STATUS_FROM_BE[proof.status] || proof.status,
            files: proof.files || [],
          }));
          setItems(normalized.reverse());
        }
      } catch (error) {
        if (!cancelled) {
          setProofsError(error.message || '증빙 목록을 불러오지 못했습니다.');
        }
      } finally {
        if (!cancelled) setProofsLoading(false);
      }
    }

    void loadProofs();
    return () => {
      cancelled = true;
      revokeAllObjectUrls();
    };
  }, [selectedGroup?.groupId, refresh]);

  const loadAttachments = async (proof) => {
    if (!selectedGroup) return;
    const current = attachmentsByProof[proof.id];
    if (current?.loading || current?.loaded) return;

    setAttachmentsByProof((prev) => ({
      ...prev,
      [proof.id]: { loading: true, loaded: false, files: [], error: '' },
    }));

    try {
      const detail = await proofs.fetchProofDetailFromServer(selectedGroup.groupId, proof.id);
      const loadedFiles = await Promise.all((detail.files || []).map(async (file) => {
        const blob = await proofs.fetchProofFileFromServer(
          selectedGroup.groupId,
          proof.id,
          file.fileId
        );
        const url = URL.createObjectURL(blob);
        objectUrlsRef.current.push(url);
        return { ...file, url };
      }));

      setItems((prev) => prev.map((item) => (
        item.id === proof.id
          ? {
            ...item,
            memberName: detail.memberName || item.memberName,
            reviewMemo: detail.reviewMemo || item.reviewMemo,
            resubmitCount: detail.resubmitCount ?? item.resubmitCount,
            status: STATUS_FROM_BE[detail.status] || detail.status || item.status,
          }
          : item
      )));

      setAttachmentsByProof((prev) => ({
        ...prev,
        [proof.id]: { loading: false, loaded: true, files: loadedFiles, error: '' },
      }));
    } catch (error) {
      setAttachmentsByProof((prev) => ({
        ...prev,
        [proof.id]: {
          loading: false,
          loaded: false,
          files: [],
          error: error?.message || '첨부 파일을 불러오지 못했습니다.',
        },
      }));
    }
  };

  const review = async (proof, decision, reviewMemo = '') => {
    if (reviewingId != null) return;
    setReviewingId(proof.id);
    try {
      await run(async () => {
        await proofs.reviewProofOnServer(
          selectedGroup.groupId,
          proof.id,
          decision,
          reviewMemo
        );
        setRefresh((current) => current + 1);
      }, decision === 'CONFIRMED' ? '납입을 승인했어요.' : '보완 요청을 보냈어요.');
    } finally {
      setReviewingId(null);
    }
  };

  // 보완 요청 사유는 그 증빙 아래 입력칸으로 받는다 (브라우저 기본 팝업 대신, MOA-105)
  const [revision, setRevision] = useState({ id: null, memo: '' });
  const requestRevision = (proof) => setRevision({ id: proof.id, memo: '' });
  const sendRevision = (proof) => {
    const memo = revision.memo.trim();
    if (!memo || reviewingId != null) return;
    setRevision({ id: null, memo: '' });
    void review(proof, 'REVISION', memo);
  };

  // 선택한 모임을 주소(?groupId=)에도 남긴다 → 상단 모임 탭(모임 홈·절차·채팅)이 같은 모임으로 이동 (MOA-105)
  useEffect(() => {
    if (selectedGroupId) setSearchParams({ groupId: String(selectedGroupId) }, { replace: true });
  }, [selectedGroupId, setSearchParams]);

  // 상단 모임 탭에서 모임을 바꾸면(주소의 ?groupId= 변경) 그 모임으로 바꾼다 (MOA-105)
  useEffect(() => {
    if (urlGroupId && serverGroups.some(g => String(g.groupId) === urlGroupId) && urlGroupId !== String(selectedGroupId)) {
      selectGroup(urlGroupId);
    }
  }, [urlGroupId, serverGroups]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectGroup = (groupId) => {
    setSelectedGroupId(groupId);
    setForm({ period: currentPeriod(), round: 1, date: todayStr() });
    setFiles([]);
    setRedo(null);
    setPeriodFilter('');
  };

  /** 파일 추가 (파일 선택 버튼 · 끌어다 놓기 공통) */
  const addFiles = async (fileList) => {
    const selected = [...(fileList || [])];
    if (!selected.length) return;
    if (selected.length + files.length > 5) {
      toast('증빙은 최대 5개까지 선택할 수 있어요.');
      return;
    }
    if (selected.some((file) => !ACCEPT.includes(file.type) || file.size > 1024 * 1024)) {
      toast('JPG, PNG, WebP, PDF만 파일당 1MB 이하로 올려 주세요.');
      return;
    }

    try {
      const data = await Promise.all(selected.map((file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('증빙 파일을 읽지 못했습니다.'));
        reader.readAsDataURL(file);
      })));
      if (data.some((item) => files.some((f) => f.data === item)) || new Set(data).size !== data.length) {
        toast('동일한 증빙 파일은 중복으로 추가할 수 없습니다.');
        return;
      }
      setFiles((current) => [...current, ...data.map((d, i) => ({ name: selected[i].name, data: d }))]);
    } catch (error) {
      toast(error.message);
    }
  };
  const pickFiles = (event) => {
    const list = event.target.files;
    void addFiles(list).finally(() => { event.target.value = ''; });
  };
  // 끌어다 놓기: dragover 에서 preventDefault 를 해야 drop 이 동작하고,
  // drop 에서도 preventDefault 를 해야 브라우저가 파일을 새 탭으로 열지 않는다
  const onDragOver = (event) => { event.preventDefault(); if (!dragging) setDragging(true); };
  const onDragLeave = (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); };
  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    void addFiles(event.dataTransfer.files);
  };

  const submitProof = async (event) => {
    event.preventDefault();
    if (submitting || !isActiveGroup) return;
    setSubmitting(true);
    try {
      const result = await run(
        () => redo
          ? proofs.resubmitProofOnServer(selectedGroup.groupId, redo.id, form.date, files.map((f) => f.data))
          // 귀속 월은 따로 고르지 않고 회차로 계산해 보낸다 (서버 검사와 같은 식). 시작일을 모르면 납입일의 달
          : proofs.registerProofOnServer(selectedGroup.groupId, selectedGroup, { ...form, period: roundPeriod || form.date.slice(0, 7) }, files.map((f) => f.data)),
        redo ? '보완 증빙을 재제출했어요.' : '증빙이 등록됐어요.'
      );
      if (result.ok) {
        setFiles([]);
        setRedo(null);
        setRefresh((current) => current + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return <>
    <PageHead
      kicker="PAYMENT EVIDENCE"
      title="납입 증빙"
      sub="회원은 납입 증빙을 올리고, 모임장은 올라온 증빙을 확인·심사해요."
    />
    {/* 모임 관리 탭 줄 (MOA-105) */}
    <ManageTabs current="evidence" />
    <ManageGate groupId={selectedGroupId || undefined}>
    <Card>
      {groupsLoading ? <p className="muted">모임 목록을 불러오는 중입니다.</p>
        : groupsError ? <div className="warning" role="alert">
          {groupsError}{' '}
          <button type="button" className="btn small soft" onClick={() => setGroupsRefresh((current) => current + 1)}>
            다시 시도
          </button>
        </div>
          : serverGroups.length === 0 ? <Empty>가입한 계모임이 없어요.</Empty>
            : <>
              {/* 모임 선택은 상단 모임 탭(GroupTabs)에서 한다 (MOA-105) */}
              <form className="section" onSubmit={submitProof}>
                {/* 보완 재제출 안내: 어떤 증빙인지 · 보완 사유 · 바꿀 수 있는 것 (MOA-105) */}
                {redo && <div className="redo-box" role="note">
                  <b className="redo-title">보완 재제출 · {periodLabel(redo.period)} {redo.round}회차</b>
                  <div className="redo-reason"><span>보완 사유</span><p>{redo.reviewMemo || '사유 없음'}</p></div>
                  <small className="muted">귀속 월·회차·약정액은 그대로예요. 실제 납입일과 증빙 파일만 다시 올려 주세요.</small>
                </div>}
                <div className="form-grid">
                  {/* 실제 납입일 (귀속 월 자리로 옮김). 모집 마감(운영 시작) 전 날짜와 미래 날짜는 고를 수 없다 (MOA-105) */}
                  <DatePicker
                    label="실제 납입일"
                    name="date"
                    value={form.date}
                    min={minPayDate || undefined}
                    max={todayStr()}
                    onChange={(date) => setForm((current) => ({ ...current, date }))}
                  />
                  <Input
                    label={redo ? '납입 회차 (변경 불가)' : '납입 회차'}
                    name="round"
                    type="number"
                    unit="회차"
                    hint={roundPeriod ? `${periodLabel(roundPeriod)} 납입이에요` : undefined}
                    min={1}
                    max={selectedGroup.months || 36}
                    required
                    readOnly={!!redo}
                    value={redo ? redo.round : form.round}
                    onChange={(event) => setForm((current) => ({ ...current, round: event.target.value }))}
                  />
                  <Field label="약정 납입액 (변경 불가)">
                    <div className="control">{won(amountInManwon)}</div>
                  </Field>
                  <Field label="거래 증빙 파일 (JPG/PNG/WebP/PDF · 최대 5개 · 파일당 1MB)">
                    {/* 파일 선택 + 끌어다 놓기 영역 (MOA-105) */}
                    <div
                      className={`proof-drop${dragging ? ' dragging' : ''}`}
                      onDragOver={onDragOver}
                      onDragLeave={onDragLeave}
                      onDrop={onDrop}
                    >
                      {/* 브라우저 기본 파일 칸은 '선택된 파일 없음' 글자를 지울 수 없어 숨기고, 버튼으로 연다 */}
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        hidden
                        accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                        onChange={pickFiles}
                      />
                      <button type="button" className="btn small soft" onClick={() => fileInputRef.current?.click()}>파일 선택</button>
                      {/* 평소엔 버튼만, 끌고 있을 때만 안내 */}
                      {dragging && <span className="proof-drop-hint">여기에 놓으면 추가돼요</span>}
                    </div>
                  </Field>
                  <Field label="선택한 증빙">
                    <div className="info mini proof-selected">
                      {files.length ? <div className="proof-multi-preview">
                        {files.map((file, index) => (
                          <div className="proof-preview-item" key={`${index}-${file.data.slice(-12)}`}>
                            {/* 상자 오른쪽 위 X = 이 파일 빼기 (사진 크기와 상관없이 같은 자리, MOA-105) */}
                            <button
                              type="button"
                              className="proof-remove"
                              aria-label={`${file.name} 빼기`}
                              onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                            >×</button>
                            <small className="proof-file-name" title={file.name}>{file.name}</small>
                            <ProofAttachment data={file.data} />
                          </div>
                        ))}
                      </div> : '증빙 파일을 선택해 주세요.'}
                    </div>
                  </Field>
                </div>
                {selectedGroup.status === 'RECRUITING' && (
                  <p className="info mini" style={{ marginBottom: 10 }}>
                    아직 <b>모집 중</b>인 모임이에요. 모임 대표 계좌 소유 인증을 완료하고 모집이 마감되어 운영이 시작된 뒤 납입 증빙을 등록할 수 있어요.
                  </p>
                )}
                {selectedGroup.status !== 'RECRUITING' && !isActiveGroup && (
                  <p className="info mini" style={{ marginBottom: 10 }}>
                    현재 모임 상태(<b>{selectedGroup.status}</b>)에서는 납입 증빙을 등록할 수 없어요.
                  </p>
                )}
                <p className="muted mini">
                  약정액(매월 {selectedGroup.payDay}일 · {won(amountInManwon)})에 맞는 증빙만 등록할 수 있습니다.
                </p>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button className="btn primary" disabled={submitting || !files.length || !isActiveGroup}>
                    {submitting ? '처리 중...' : (redo ? '보완 증빙 재제출' : '증빙 등록')}
                  </button>
                  {redo && (<button
                    type="button"
                    className="btn soft"
                    disabled={submitting}
                    onClick={() => setRedo(null)}
                  >재제출 취소</button>)}
                </div>
              </form>
              {proofsLoading ? <p className="muted section">증빙 목록을 불러오는 중입니다.</p>
                : proofsError ? <p className="warning section" role="alert">
                  {proofsError}{' '}
                  <button type="button" className="btn small soft" onClick={() => setRefresh((current) => current + 1)}>
                    다시 시도
                  </button>
                </p>
                  : items.length === 0 ? <Empty>이 모임에 등록된 납입 증빙이 없습니다.</Empty>
                    : <div className="section">
                      {/* 증빙 목록 + 납입 귀속 월 필터 (낸 달만 골라 보기, MOA-105) */}
                      <div className="item-head proof-list-head">
                        <h2>증빙 목록 · {selectedGroup?.title}</h2>
                        <div className="proof-period-filter">
                          <SelectBox
                            value={periodFilter}
                            aria-label="납입 귀속 월로 거르기"
                            onChange={(event) => setPeriodFilter(event.target.value)}
                          >
                            <option value="">전체 기간</option>
                            {[...new Set(items.map((proof) => proof.period).filter(Boolean))].sort().reverse().map((period) => (
                              <option key={period} value={period}>{periodLabel(period)}</option>
                            ))}
                          </SelectBox>
                        </div>
                      </div>
                      {items.filter((proof) => !periodFilter || proof.period === periodFilter).length === 0 &&
                        <Empty>{periodLabel(periodFilter)} 증빙이 없어요.</Empty>}
                      {items.filter((proof) => !periodFilter || proof.period === periodFilter).map((proof) => {
                        const att = attachmentsByProof[proof.id];
                        return (
                        <div className="list-item" key={proof.id}>
                          <div className="item-head">
                            <b>{proof.period || '귀속 월 미지정'}월분 · {proof.round}회차 · {proof.memberName}</b>
                            <span className={`pill ${proof.status === '보완 요청' ? 'warn' : ''}`}>
                              {proof.status}
                            </span>
                          </div>
                          <p className="muted mini">
                            납입액 {krw(proof.amount)} · 납입일 {proof.date} · 참조번호 {proof.ref || '미지정'}
                            {proof.resubmitCount > 0 && ` · 재제출 ${proof.resubmitCount}회`}
                          </p>
                          {proof.reviewMemo && <p className="warning mini">보완 사유: {proof.reviewMemo}</p>}
                          <div className="actions" style={{ marginTop: 6, marginBottom: 6 }}>
                            {!att?.loaded && (
                              <button
                                type="button"
                                className="btn small soft"
                                disabled={att?.loading}
                                onClick={() => void loadAttachments(proof)}
                              >
                                {att?.loading ? '첨부파일 불러오는 중...' : '첨부파일 보기'}
                              </button>
                            )}
                            {att?.error && <span className="warning mini">{att.error}</span>}
                          </div>
                          {att?.loaded && (att.files.length === 0
                            ? <p className="muted mini">첨부 파일이 없습니다.</p>
                            : att.files.map((file) => file.url && (
                              file.mimeType === 'application/pdf'
                                ? <a
                                  className="pdf-proof-link"
                                  href={file.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  key={file.fileId}
                                >PDF 증빙 보기</a>
                                : <ProofAttachment key={file.fileId} data={file.url} />
                            ))
                          )}
                          {proof.status === '보완 요청' &&
                            Number(proof.memberId) === getAccessTokenMemberId() && (
                              <button
                                type="button"
                                className="btn small primary"
                                disabled={submitting}
                                onClick={() => {
                                  setRedo(proof);
                                  setForm((current) => ({
                                    ...current,
                                    period: proof.period,
                                    round: proof.round,
                                    date: proof.date || todayStr(),
                                  }));
                                  setFiles([]);
                                  window.scrollTo(0, 0);
                                }}
                              >보완 재제출</button>
                            )}
                          {proof.status === '확인 대기' && isOwner && <div className="actions">
                            <button
                              type="button"
                              className="btn small primary"
                              disabled={reviewingId != null}
                              onClick={() => void review(proof, 'CONFIRMED')}
                            >{reviewingId === proof.id ? '처리 중...' : '납입 승인'}</button>
                            <button
                              type="button"
                              className="btn small soft"
                              disabled={reviewingId != null}
                              onClick={() => requestRevision(proof)}
                            >보완 요청</button>
                          </div>}
                          {revision.id === proof.id && <form className="revision-form" onSubmit={(e) => { e.preventDefault(); sendRevision(proof); }}>
                            <input className="control" autoFocus maxLength={200} placeholder="보완 요청 사유 (예: 입금자명 불일치, 금액 식별 불가)"
                              aria-label="보완 요청 사유" value={revision.memo} onChange={(e) => setRevision(r => ({ ...r, memo: e.target.value }))} />
                            <button type="submit" className="btn small primary" disabled={reviewingId != null || !revision.memo.trim()}>보내기</button>
                            <button type="button" className="btn small soft" disabled={reviewingId != null} onClick={() => setRevision({ id: null, memo: '' })}>취소</button>
                          </form>}
                        </div>
                        );
                      })}
                    </div>}
            </>}
    </Card>
    </ManageGate>
  </>;
}
