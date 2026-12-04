/* 여러 화면이 함께 쓰는 컴포넌트: BarChart · LoadState · GroupCard · GroupInfo · InlineSimulator · RecommendCalc · Risk* · ProofAttachment */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { finance, groups, joined, leader } from '../api';
import { won, krw, digitsOnlyKeyDown } from '../common/format';
import { Empty, Input } from './ui';
import Icon from './Icon';
import Getsuni from './Getsuni';
import { askConfirm } from './PromptDialog';

/** 차트 아래 라벨: 위에 "12월", 해가 바뀌는 칸(첫 칸·1월)에만 아래 작은 글씨로 "2025년" (MOA-102·105) */
const chartLabel = (x, i) => {
  const ym = String(x.yearMonth || '');
  if (!/^\d{6}$/.test(ym)) return x.month;
  const m = Number(ym.slice(4));
  return <>{m}월{(i === 0 || m === 1) && <small className="chart-year">{ym.slice(0, 4)}년</small>}</>;
};
/** 연월이 있는 기록이면 최근 12개월 칸을 모두 채운다(기록 없는 달은 빈칸) → 달 사이 간격이 실제 시간과 맞는다 */
const fillMonths = data => {
  if (!data.every(x => /^\d{6}$/.test(String(x.yearMonth || '')))) return data;
  const byYm = new Map(data.map(x => [x.yearMonth, x]));
  return finance.recentMonths().map(m => byYm.get(m.yearMonth)
    || { month: `${Number(m.yearMonth.slice(4))}월`, yearMonth: m.yearMonth, label: m.label, income: 0, expense: 0, empty: true });
};
/** emptyPose: 기록이 없을 때 곗순이 포즈 (기본 checkin, false 면 숨김 — MOA-49) */
export function BarChart({ data, limit, emptyPose = 'checkin' }) {
  if (!data?.length) return <Empty pose={emptyPose}>아직 월별 기록이 없어요. 월별 금융 데이터에서 수입·지출을 저장해 보세요.</Empty>;
  const all = fillMonths(data);
  const a = limit ? all.slice(-limit) : all, max = Math.max(1, ...a.flatMap(x => [x.income, x.expense]));
  const keyOf = x => x.yearMonth || x.month;
  const tip = x => (x.empty ? `${x.label || x.month} 기록 없음` : null);
  return <><div className="chart">{a.map(x => <div className={`bar-pair ${x.empty ? 'is-empty' : ''}`} key={keyOf(x)} title={tip(x) || undefined}><div className="bar income" style={{ height: `${x.income / max * 100}%` }} title={x.empty ? undefined : `${x.label || x.month} 수입 ${x.income}만 원`} /><div className="bar expense" style={{ height: `${x.expense / max * 100}%` }} title={x.empty ? undefined : `${x.label || x.month} 지출 ${x.expense}만 원`} /></div>)}</div>
    <div className="chart-labels">{a.map((x, i) => <span key={keyOf(x)} className={x.empty ? 'is-empty' : ''}>{chartLabel(x, i)}</span>)}</div>
    <p className="chart-legend"><span><i className="dot income" />수입</span><span><i className="dot expense" />지출</span><span>단위: 만 원{limit ? ` · 최근 ${a.length}개월` : ''}</span></p></>;
}

/** 서버 목록 공통 상태 표시: 불러오는 중 / 오류 + 다시 시도. 정상이면 children 을 그린다. */
export function LoadState({ status, error, onRetry, loadingText = '불러오는 중이에요.', children }) {
  // 불러오는 중에만 곗순이(settle 64px)를 문구 옆에 둔다. 오류 때는 넣지 않는다 (MOA-49)
  if (status === 'loading') return <div className="empty load-state" role="status"><Getsuni pose="settle" size={64} />{loadingText}</div>;
  if (status === 'error') return <div className="empty warning" role="alert">{error || '불러오지 못했어요.'}{onRetry && <>{' '}<button type="button" className="btn small soft" onClick={onRetry}>다시 시도</button></>}</div>;
  return children;
}

/** 월별 수입·지출 차트 (서버 값만). 불러오는 중·실패·기록 없음 상태를 함께 보여 준다. */
export function MonthlyChart({ limit, emptyPose }) {
  const { status, items, error } = finance.getMonthlyState();
  return <LoadState status={status} error={error} onRetry={() => finance.refreshMonthly().catch(() => {})} loadingText="월별 기록을 불러오는 중이에요.">
    <BarChart data={items} limit={limit} emptyPose={emptyPose} />
  </LoadState>;
}

function groupParticipation(g) {
  if (g?.role === 'OWNER') return { isJoined: true, isLeader: true };
  if (g?.role === 'MEMBER') return { isJoined: true, isLeader: false };
  if (g?.role === 'NONE') return { isJoined: false, isLeader: false };
  return { isJoined: joined(g), isLeader: leader(g) };
}

export function groupMemberCounts(g) {
  const current = Number.isFinite(Number(g?.currentMembers))
    ? Number(g.currentMembers)
    : (g?.members?.length ?? 0);
  const max = Number(g?.max ?? g?.maxMembers ?? 0);
  return { current, max };
}

export function GroupCard({ g, selected, onSelect, onSim }) {
  const nav = useNavigate(); const { setUi } = useApp();
  const { isJoined, isLeader } = groupParticipation(g);
  const { current, max } = groupMemberCounts(g);
  const targetId = g.groupId ?? g.id;
  return <div className={`list-item group-choice ${selected ? 'selected' : ''}`} role="button" tabIndex={0} aria-pressed={!!selected} onClick={() => onSelect(g.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(g.id); } }}>
    <div className="item-head"><b>{g.title}</b><span className={`pill ${isJoined ? 'mine' : ''}`}>{isJoined ? (isLeader ? '내 모임 · 모임장' : '참여 중') : g.status}</span></div>
    <p className="muted mini">{g.region} · {g.purpose} · 월 {won(g.amount)} · 매월 {g.payDay}일 · {current}/{max}명</p>
    <div className="group-card-actions"><button type="button" className="btn small primary" onClick={e => { e.stopPropagation(); onSelect(g.id); }}>상세 보기</button>{isJoined && <button type="button" className="btn small soft" onClick={e => { e.stopPropagation(); setUi({ selected: targetId }); nav(`/operations?groupId=${encodeURIComponent(targetId)}`); }}>모임 상세</button>}</div>
  </div>;
}

export function GroupInfo({ g, onSim }) {
  const nav = useNavigate(); const { ui, setUi, run, toast } = useApp();
  const [joining, setJoining] = useState(false);
  if (!g) return <div className="group-info-empty"><h3>모임을 선택해 주세요</h3><p>목록 카드 또는 지도 핀을 누르면 이곳에 모임 정보가 나타나요.</p></div>;
  const { isJoined, isLeader } = groupParticipation(g);
  const { current, max } = groupMemberCounts(g);
  const targetId = g.groupId ?? g.id;
  const isServerGroup = g.source === 'SERVER' || g.role != null;
  // 입력한 줄바꿈을 그대로 보여 준다 (글자 그대로 저장된 \n 도 줄바꿈으로)
  const rulesText = String(g.rules ?? g.rulesBody ?? '').replace(/\\n/g, '\n');
  const canJoin = isServerGroup
    ? g.statusCode === 'RECRUITING' && (max <= 0 || current < max)
    : true;

  // 가입 신청을 보낸 모임 번호 (이 브라우저 탭 동안 기억, 서버에 '내 신청 목록' API 가 없어서 화면이 기억한다)
  const pending = (ui.pendingJoins || []).map(String).includes(String(targetId));
  const markPending = () => setUi(prev => ({ pendingJoins: [...new Set([...(prev.pendingJoins || []).map(String), String(targetId)])] }));

  const handleJoin = async () => {
    if (joining || pending) return;
    // 추천 월 납입액보다 비싼 모임이면 확인창에 경고 한 줄 추가 (가입은 그대로 가능, 추천액이 없으면 경고 없음)
    const a = finance.affordability();
    const rec = a && Number(a.rec) > 0 ? Number(a.rec) : 0;
    const over = rec > 0 && Number(g.amount) > rec ? Number(g.amount) - rec : 0;
    const overWarn = over > 0
      ? `\n\n※ 내 추천 월 납입액(${won(rec)})보다 ${won(over)} 많아요. 매달 부담이 되지 않는지 확인해 주세요.`
      : '';
    // 바로 보내지 않고 한 번 확인 (MOA-105)
    const ok = await askConfirm(`'${g.title}' 모임에 가입 신청할까요?

모임장이 승인하면 모임에 참여하게 돼요. 월 ${won(g.amount)} · 매월 ${g.payDay}일 납입이에요.${overWarn}`);
    if (!ok) return;
    setJoining(true);
    try {
      if (!isServerGroup) {
        await run(() => groups.joinRequest(targetId), '모임장에게 가입 신청을 전송했어요.');
        return;
      }
      // 신청이 끝났거나 이미 신청해 둔 모임이면 알림 대신 버튼을 '승인 대기 중'으로 바꾼다 (MOA-105)
      try {
        await groups.requestJoinGroup(targetId, 'SEARCH');
        markPending();
      } catch (err) {
        if (String(err?.message || '').includes('승인 대기')) markPending();
        else toast(err?.message || '가입 신청을 보내지 못했어요.');
      }
    } finally {
      setJoining(false);
    }
  };

  const rows = [
    ['지역', g.region],
    ['목적', g.purpose],
    ['월 납입액', won(g.amount)],
    ['납입일', `매월 ${g.payDay}일`],
    ['운영 기간', `${g.months}개월`],
    ['참여 인원', `${current} / ${max}명`],
  ];
  return <div className="group-info-full"><span className={`pill ${isJoined ? 'mine' : ''}`}>{isJoined ? (isLeader ? '내 모임 · 모임장' : '참여 중 · ' + g.status) : g.status}</span><h2>{g.title}</h2><p style={{ whiteSpace: 'pre-line' }}>{String(g.description || '모임 소개가 등록되지 않았습니다.').replace(/\\n/g, '\n')}</p>
    <div className="group-info-rows">{rows.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
    <div className="info" style={{ marginTop: 14 }}><b>운영 규칙 · {g.rulesTitle || '운영 규칙'}</b><p style={{ whiteSpace: 'pre-line' }}>{rulesText || '등록된 규칙이 없습니다.'}</p></div>
    <div className="actions group-info-actions">{isJoined
      ? <button type="button" className="btn primary" onClick={() => { setUi({ selected: targetId }); nav(`/operations?groupId=${encodeURIComponent(targetId)}`); }}>모임 상세</button>
      : <button type="button" className="btn primary" disabled={joining || !canJoin || pending} onClick={handleJoin}>{!canJoin ? '모집 마감' : pending ? '승인 대기 중' : joining ? '신청 중…' : '가입 신청'}</button>
    }<button type="button" className="btn soft" onClick={() => onSim(g)}>시뮬레이션</button></div></div>;
}

/** 시뮬레이션 결과 카드: 받는 돈(크게) + 달력 줄(1~n번째 달, 받는 달 강조) + 풀어 쓴 한 문장 */
/** pose: 상자 안 오른쪽 위에 곗순이(72px)를 둔다 (MOA-49, 없으면 안 그림) */
export function SimResult({ amount, members, round, total, pose }) {
  return <div className="sim-result">
    <div className="sim-result-head">
      <div className="sim-result-head-text">
        <small className="sim-result-label">{round}번째 달에 받는 돈</small>
        <strong className="sim-result-value">{krw(total)}</strong>
      </div>
      {pose && <Getsuni pose={pose} size={72} />}
    </div>
    <ol className="sim-timeline" aria-label={`${members}개월 중 ${round}번째 달에 받아요`}>
      {Array.from({ length: members }, (_, i) => i + 1).map(m => (
        <li key={m} className={m === round ? 'get' : m < round ? 'before' : ''}>
          <span>{m}</span>{m === round && <em>받는 달</em>}
        </li>
      ))}
    </ol>
    <p className="sim-result-desc">매달 {krw(amount)}씩 {members}번 내고, {round}번째 달에 {krw(total)}을 받아요.</p>
  </div>;
}

export function InlineSimulator({ g, onClose }) {
  // 가정 이율·보정액은 MOA-105 에서 뺐다: 몇 회차에 얼마 받고, 그때까지 얼마 냈는지만
  const [v, setV] = useState({ amount: g.amount, members: g.max, round: Math.max(1, Math.min(g.max, Math.ceil(g.max / 2))) });
  const [saving, setSaving] = useState(null);
  const a = Number(v.amount), n = Number(v.members), r = Number(v.round);
  const valid =
    Number.isInteger(a) && a >= 1 &&
    Number.isInteger(n) && n >= 2 && n <= 30 &&
    Number.isInteger(r) && r >= 1 && r <= n;

  useEffect(() => {
    if (!Number.isInteger(n) || n < 2 || n > 30) {
      setSaving(null);
      return undefined;
    }
    let alive = true;
    finance.getSavingComparison(n)
      .then((res) => { if (alive) setSaving(res); })
      .catch(() => { if (alive) setSaving(null); });
    return () => { alive = false; };
  }, [n]);

  const total = a * n;
  const bankTop = saving?.available && saving.topMaxRate != null
    ? finance.savingMaturity(a, n, saving.topMaxRate)
    : null;
  const F = (label, key, props) => <Input label={label} name={`inline-sim-${key}`} type="number" inputMode="numeric" onKeyDown={digitsOnlyKeyDown} value={v[key]} onChange={e => setV({ ...v, [key]: e.target.value })} {...props} />;
  return <div className="inline-sim"><p className="muted mini">{g.title} · 추천 단계와 금융 정보는 그대로 유지돼요.</p>
    <div className="inline-sim-fields">{F('월 납입액', 'amount', { min: 1, step: 1, unit: '만 원' })}{F('참여 인원', 'members', { min: 2, max: 30, unit: '명' })}{F('수령 회차', 'round', { min: 1, max: n, unit: '회차' })}</div>
    {valid ? <>
      {/* 결과 (MOA-105): 숫자 칸 세 개 대신 '언제 얼마 받는지' 한 줄 + 달력 줄 (몇 번째 달에 받는지 그림으로) */}
      <SimResult amount={a} members={n} round={r} total={total} />
      {bankTop && (
        <p className="info mini" style={{ marginTop: 10 }}>
          시중 {saving.matchedTermMonths ?? n}개월 적금 비교: 평균 기본 <b>{saving.avgBasicRate?.toFixed(2)}%</b> · 최고 우대 <b>{saving.topMaxRate?.toFixed(2)}%</b> (동일 납입 만기 예상 <b>{krw(bankTop.maturity)}</b>, 세전)
        </p>
      )}
    </> : <p className="warning mini">월 납입액은 1만 원 단위(최소 1만 원), 인원 2~30명, 회차는 인원 이내로 입력하세요.</p>}
    <p className="muted mini">단순 계산 결과이며 실제 지급액이 아닙니다.</p><div className="actions"><button type="button" className="btn soft" onClick={onClose}>← 모임 상세로 돌아가기</button></div></div>;
}

const manwon1 = v => `${Math.round(v * 10) / 10}만 원`;   // 소수 첫째 자리까지 (예: 47.3만 원)
/** 추천 납입액 계산 과정: min(남는 돈 × 안전계수, 월수입 × 상한) → 절사 단위로 내림 */
export function RecommendCalc({ free, k, rec }) {
  const income = Number(finance.getFinance().income), policy = finance.getPolicy();
  const factor = Number(k);
  if (!Number.isFinite(income) || !Number.isFinite(factor)) return null;
  const byRisk = free * factor, cap = income * policy.incomeCapRatio;
  return <ol className="muted mini" style={{ margin: '10px 0 0', paddingLeft: 18, lineHeight: 1.8 }}>
    <li>매달 남는 돈 {manwon1(free)} × 안전계수 {factor} = <b>{manwon1(byRisk)}</b></li>
    <li>월수입 {manwon1(income)}의 {Math.round(policy.incomeCapRatio * 100)}% 상한 = <b>{manwon1(cap)}</b></li>
    <li>둘 중 작은 값 {manwon1(Math.min(byRisk, cap))}을 {policy.amountUnitManwon}만 원 단위로 내림 → <b>{won(rec)}</b></li>
  </ol>;
}
/* F09 위험 등급 배지 — 등급 코드(STABLE/CAUTION/RISK) 기준으로 색을 정한다. 라벨 글자로 비교하지 않는다.
   코드가 오는 곳: ML 실시간 응답 risk.risk_level / 저장된 결과(GET /finance/profile) assessment.riskLevel(= RISK_SCORE.TIER)
   → finance.js 가 둘 다 risk.risk_level 로 맞춰 저장한다. 혹시 다른 이름(riskLevel·tier)으로 와도 읽는다.
   색약 사용자를 위해 색과 함께 글자(안정/주의/위험)를 항상 보여 준다. */
const RISK_TIERS = { STABLE: { label: '안정', cls: 'stable' }, CAUTION: { label: '주의', cls: 'caution' }, RISK: { label: '위험', cls: 'risk' } };
/** risk 객체 → { code, label, cls }. 알 수 없는 코드면 cls 'unknown'(회색) + 받은 라벨 그대로 */
export function riskTierOf(risk) {
  const code = String(risk?.risk_level ?? risk?.riskLevel ?? risk?.tier ?? '').trim().toUpperCase();
  const known = RISK_TIERS[code];
  return known ? { code, ...known } : { code, label: risk?.risk_label ?? risk?.riskLabel ?? '알 수 없음', cls: 'unknown' };
}
export function RiskBadge({ risk }) {
  const t = riskTierOf(risk);
  return <span className={`risk-badge ${t.cls}`}>{t.label}</span>;
}
/* MOA-101 위험 등급 분석 근거. 문항 key → 짧은 문구 (질문 + 고른 답) */
const FACTOR_PHRASE = {
  late_count_12m: a => `최근 1년 30일 이상 연체 ${a}`,
  max_late_period: a => `최근 6개월 최장 연체 ${a}`,
  loan_count: a => `상환 중인 대출 ${a}`,
  card_usage: a => `카드 한도 사용 ${a}`,
};
const factorPhrase = f => (FACTOR_PHRASE[f?.key] ? FACTOR_PHRASE[f.key](f.answer_label) : `${f?.question || ''} ${f?.answer_label || ''}`.trim());
/** 위험 등급이 왜 나왔는지 한 문장. 요인 정보가 없으면(대체값·예전 결과·저장된 결과) 그리지 않는다 */
export function RiskExplanation() {
  const assessment = finance.getMlAssessment();
  const factors = assessment?.risk?.factors;
  if (!assessment || assessment.fallback || !Array.isArray(factors)) return null;
  const label = riskTierOf(assessment.risk).label;
  const text = factors.length
    ? `${factors.map(f => `'${factorPhrase(f)}'`).join(', ')} 요인으로 연체 위험 등급이 '${label}'(으)로 분석되었어요.`
    : `연체·대출·카드 사용 응답에서 위험을 크게 높이는 요인이 없어 '${label}'(으)로 분석되었어요.`;
  return <>
    <span style={{ display: 'block', marginTop: 6 }}>{text}</span>
    <small style={{ display: 'block', marginTop: 4, opacity: 0.85 }}>AI 모델이 신용 질문 응답을 바탕으로 계산한 참고 설명이에요. 실제 신용평가와 다를 수 있어요.</small>
  </>;
}
export const RiskLabel = () => { const assessment = finance.getMlAssessment(); return assessment ? <>연체 위험 등급 <RiskBadge risk={assessment.risk} /></> : <>아직 연체 위험 등급 분석 전이에요.</>; };

const FALLBACK_TEXT = {
  PREVIOUS: 'AI 분석 서버에 연결하지 못해 최근 연체 위험 등급으로 계산했어요. 잠시 후 다시 분석하면 최신 결과로 바뀌어요.',
  DEFAULT: "AI 분석 서버에 연결하지 못해 기본 '주의' 등급으로 계산했어요. 잠시 후 다시 분석하면 최신 결과로 바뀌어요.",
};
/** MOA-95 ML 장애 대체값 안내 (오류가 아니라 안내 색). 대체값이 아니면 아무것도 그리지 않는다 */
export function FallbackNotice() {
  const nav = useNavigate();
  const assessment = finance.getMlAssessment();
  if (!assessment?.fallback) return null;
  const hasAnswers = Boolean(finance.getSelfReport());
  // 신용 질문 답이 이 탭에 남아 있으면 바로 다시 분석, 없으면(새로고침 등) 1단계에서 다시 답하게 한다
  const reanalyze = () => {
    if (hasAnswers) { finance.clearMlAssessment(); return; }
    finance.setJourneyStep(1).then(() => nav('/journey')).catch(() => nav('/journey'));
  };
  return <p className="info mini" role="status" style={{ marginBottom: 12 }}>
    {FALLBACK_TEXT[assessment.fallbackSource] || FALLBACK_TEXT.DEFAULT}{' '}
    <button type="button" className="btn small soft" onClick={reanalyze}>{hasAnswers ? '다시 분석' : '1단계에서 다시 분석'}</button>
  </p>;
}

export function FinanceAssessmentStatus({ status, error, retry }) {
  if (status === 'success') return null;   // 분석이 끝났으면 결과가 화면에 있으니 안내는 숨긴다 (MOA-105)
  const text = status === 'loading' ? 'AI가 금융정보를 분석하고 있어요.'
    : status === 'success' ? 'AI 금융 분석이 끝났어요.'
      : status === 'needs-answers' ? '맞춤 추천 1단계에서 신용 관련 질문 4개에 답하면 AI 분석을 다시 할 수 있어요.'
      : status === 'error' ? `금융 분석을 하지 못했어요. ${error}`
        : '금융정보를 입력하고 이용에 동의하면 AI 분석을 시작해요.';
  return <p className={`info mini finance-api-status ${status === 'error' ? 'warning' : ''}`} role={status === 'error' ? 'alert' : 'status'}>
    {text}{status === 'error' && <>{' '}<button type="button" className="btn small soft" onClick={retry}>다시 시도</button></>}
  </p>;
}

export function ProofAttachment({ data }) {
  const [isImageOpen, setIsImageOpen] = useState(false);
  const triggerRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!isImageOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsImageOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [isImageOpen]);

  if (String(data || '').startsWith('data:application/pdf')) {
    // 미리 보기만 (저장 기능은 뺐다, MOA-105). 브라우저가 data: 주소를 새 탭으로 여는 걸 막아서 blob 주소로 바꿔 연다
    const openPdf = async e => {
      e.preventDefault();
      const blob = await (await fetch(data)).blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
    return <a className="pdf-proof-link" href="#pdf-preview" onClick={openPdf}><Icon name="file" size={16} />PDF 증빙 미리 보기</a>;
  }

  return (
    <>
      <button
        type="button"
        className="proof-image-trigger"
        ref={triggerRef}
        aria-label="거래 증빙 이미지 크게 보기"
        aria-haspopup="dialog"
        onClick={() => setIsImageOpen(true)}
      >
        <img className="upload-preview" src={data} alt="거래 증빙 이미지" />
      </button>
      {isImageOpen && (
        <div
          className="proof-image-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsImageOpen(false);
          }}
        >
          <div className="proof-image-dialog" role="dialog" aria-modal="true" aria-label="거래 증빙 이미지 확대 보기">
            <button
              type="button"
              className="proof-image-close"
              ref={closeButtonRef}
              aria-label="확대 이미지 닫기"
              onClick={() => setIsImageOpen(false)}
            >
              ×
            </button>
            <img src={data} alt="확대된 거래 증빙 이미지" />
          </div>
        </div>
      )}
    </>
  );
}
