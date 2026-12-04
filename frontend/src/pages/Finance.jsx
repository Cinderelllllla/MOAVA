/* S04 AI 금융 분석 /finance · S05 월별 데이터 /finance/monthly · F06 F08 F09 F10 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import useMlFinanceAssessment from '../common/useMlFinanceAssessment';
import { finance } from '../api';
import { PageHead, Card, Input, Select } from '../components/ui';
import { BarChart, FallbackNotice, FinanceAssessmentStatus, LoadState, MonthlyChart, RecommendCalc, RiskBadge, RiskExplanation } from '../components/shared';
import { won, digitsOnlyKeyDown } from '../common/format';
import { askConfirm } from '../components/PromptDialog';

export function Finance() {
  const mlAssessment = useMlFinanceAssessment();
  const nav = useNavigate(); const f = finance.getFinance(), a = finance.affordability();
  const assessment = finance.getMlAssessment();
  const hasProfile = finance.hasFinanceProfile(f);
  const expense = Number(f.fixed) + Number(f.variable), setAside = Number(f.saving);   // 비상예비금은 매달 나가는 돈이 아니라 빼지 않는다
  // 금융정보 수정: 맞춤 추천 1단계로 (신용 질문은 저장하지 않으므로 다시 답한다)
  const editProfile = () => { finance.setJourneyStep(1).finally(() => nav('/journey')); };

  return <><PageHead kicker="AI FINANCIAL ANALYSIS" title="AI 금융 분석" sub="내 금융정보로 계산한 추천 납입액과 월별 수입·지출 흐름이에요.">
      <button className="btn soft" onClick={editProfile}>금융정보 수정</button>
    </PageHead>
    {/* 분석 중·오류·다시 답해야 할 때만 안내 (끝났을 때는 숨김) */}
    {mlAssessment.status !== 'success' && <FinanceAssessmentStatus {...mlAssessment} />}
    <FallbackNotice />

    {/* 1. 결론: 추천액 · 위험 등급 · 이유 · 계산 과정 */}
    <Card className="fin-summary">
      {assessment && a ? <>
        <div className="fin-summary-main">
          <div>
            <small>추천 월 납입액</small>
            <div className="fin-summary-amount">{a.rec > 0 ? won(a.rec) : '지금은 추천 어려움'}</div>
            <p className="fin-summary-goal">{goalText(f.goal, a)}</p>
          </div>
          <div className="fin-summary-risk">
            <small>연체 위험 등급</small>
            <div><RiskBadge risk={assessment.risk} />{assessment.risk.safety_factor != null && <span className="muted mini"> 안전계수 {assessment.risk.safety_factor}</span>}</div>
          </div>
        </div>
        <p className="fin-summary-why"><RiskExplanation /></p>
        {a.free > 0 && <details className="fin-summary-calc"><summary>계산 과정 보기</summary><RecommendCalc free={a.free} k={assessment.risk.safety_factor} rec={a.rec} /></details>}
      </> : <div className="empty">
        {hasProfile ? '아직 AI 분석 결과가 없어요.' : '아직 입력한 금융정보가 없어요.'}
        <div className="actions" style={{ justifyContent: 'center', marginTop: 12 }}><button type="button" className="btn primary" onClick={() => nav('/journey')}>맞춤 추천에서 분석하기 →</button></div>
      </div>}
    </Card>

    {/* 2. 숫자 한 줄 */}
    {hasProfile && <div className="fin-stats section">
      {[['월수입', won(f.income)], ['월지출', won(expense)], ['월 저축', won(setAside)], ['매달 남는 돈', a ? finance.freeText(a.free) : '분석 전']].map(([t, v]) =>
        <div key={t} className="fin-stat"><small>{t}</small><b>{v}</b></div>)}
    </div>}

    {/* 3. 월별 흐름 */}
    <Card className="section">
      <div className="item-head" style={{ alignItems: 'center', marginBottom: 6 }}><h2 style={{ margin: 0 }}>월별 수입 · 지출</h2><button className="btn small soft" onClick={() => nav('/finance/monthly')}>월별 데이터 입력 →</button></div>
      <MonthlyChart />
    </Card>
    <p className="muted mini" style={{ marginTop: 12 }}>추천액과 연체 위험 등급은 입력한 금융정보를 AI가 분석한 참고 결과예요. 실제 신용평가와 다를 수 있어요.</p></>;
}

/** 희망 납입액과 추천액 비교 한 줄 */
function goalText(goal, a) {
  if (a.rec <= 0) return finance.noRecommendReason(a);
  const g = Number(goal);
  if (!Number.isFinite(g) || g <= 0) return '희망 월 납입액을 입력하면 추천액과 비교해 드려요.';
  return g > a.rec ? `희망 ${won(g)}은 추천액보다 ${won(g - a.rec)} 많아요.` : `희망 ${won(g)}은 추천 범위 안이에요.`;
}

export function FinanceMonthly() {
  const { run, ui, setUi } = useApp();
  const months = finance.recentMonths();   // 오래된 달 → 이번 달
  // 기억해 둔 대상 월(yearMonth)이 최근 12개월이 아니면(예전 '11월' 값 등) 이번 달
  const initialMonth = finance.isRecentMonth(ui.financeMonth) ? ui.financeMonth : finance.currentYearMonth();
  const [v, setV] = useState({ month: initialMonth, income: '', expense: '' });
  // 화면에 들어올 때 서버의 최신 월별 기록을 받아 온다(실패하면 오류 안내 + 다시 시도)
  useEffect(() => { finance.refreshMonthly().catch(() => {}); }, []);
  const monthly = finance.getMonthlyState();

  const submit = async e => {
    e.preventDefault();
    const r = await run(() => finance.saveMonth(v.month, Number(v.income), Number(v.expense)), `${finance.yearMonthLabel(v.month)} 데이터가 저장되었어요.`);
    if (!r.ok) return;
    // 저장 후 다음 달로 이동 (이미 이번 달이면 그대로). 다음 달에 기록이 있어도 이동한다(덮어쓰기 안내는 그대로)
    const i = months.findIndex(m => m.yearMonth === v.month);
    const next = i >= 0 && i < months.length - 1 ? months[i + 1].yearMonth : v.month;
    setUi({ financeMonth: next });
    setV({ month: next, income: '', expense: '' });
  };

  return <><PageHead kicker="MONTHLY DATA" title="월별 금융 데이터 관리" sub="월별 수입·지출 데이터를 추가하고 저장합니다." />
    <Card><form className="form-grid" onSubmit={submit}><Select label="대상 월" name="month" options={months.map(m => [m.yearMonth, m.label])} value={v.month} onChange={e => setV({ ...v, month: e.target.value })} /><Input label="월수입" unit="만 원" name="income" type="number" inputMode="numeric" onKeyDown={digitsOnlyKeyDown} min={0} required value={v.income} onChange={e => setV({ ...v, income: e.target.value })} /><Input label="월지출" unit="만 원" name="expense" type="number" inputMode="numeric" onKeyDown={digitsOnlyKeyDown} min={0} required value={v.expense} onChange={e => setV({ ...v, expense: e.target.value })} /><div className="field"><label>데이터 저장</label><button className="btn primary">이 월 데이터 저장</button></div></form>
      <p className="info mini">같은 달을 다시 저장하면 덮어써요. 오늘 기준 최근 12개월({months[0].label} ~ {months[months.length - 1].label})만 저장할 수 있어요.</p>
      <MonthlyBatchInput months={months} items={monthly.items} />
    </Card>
    <div className="section"><Card><h2>저장된 월별 데이터</h2>
      <LoadState status={monthly.status} error={monthly.error} onRetry={() => finance.refreshMonthly().catch(() => {})} loadingText="월별 기록을 불러오는 중이에요.">
        <BarChart data={monthly.items} />
        {monthly.items.length > 0 && <div className="tablewrap"><table><thead><tr><th>월</th><th>수입</th><th>지출</th><th>잔여</th><th>관리</th></tr></thead><tbody>{monthly.items.map(x => <tr key={x.yearMonth}><td>{x.label}</td><td>{won(x.income)}</td><td>{won(x.expense)}</td><td>{won(x.income - x.expense)}</td><td><button className="btn small danger" onClick={async () => await askConfirm(`${x.label} 데이터를 삭제할까요?`) && run(() => finance.removeMonth(x.yearMonth), `${x.label} 데이터를 삭제했어요.`)}>삭제</button></td></tr>)}</tbody></table></div>}
      </LoadState></Card></div></>;
}

/** MOA-102 여러 달 한 번에 입력 + CSV 불러오기. 이미 저장된 달은 현재 값으로 미리 채운다 */
function MonthlyBatchInput({ months, items }) {
  const { run } = useApp();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState({});          // { [yearMonth]: { income:'', expense:'' } } (문자열, 만 원)
  const [csvErrors, setCsvErrors] = useState([]);
  const [saving, setSaving] = useState(false);

  const fromSaved = () => Object.fromEntries(months.map(m => {
    const saved = items.find(x => x.yearMonth === m.yearMonth);
    return [m.yearMonth, { income: saved ? String(saved.income) : '', expense: saved ? String(saved.expense) : '' }];
  }));
  const toggle = () => { if (!open) { setRows(fromSaved()); setCsvErrors([]); } setOpen(o => !o); };
  const setCell = (ym, key, value) => setRows(r => ({ ...r, [ym]: { ...(r[ym] || { income: '', expense: '' }), [key]: value } }));

  const filled = x => String(x ?? '').trim() !== '';
  const rowState = ym => {
    const r = rows[ym] || {};
    const fi = filled(r.income), fe = filled(r.expense);
    if (!fi && !fe) return 'empty';
    if (fi !== fe) return 'half';
    const a = Number(r.income), b = Number(r.expense);
    return Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 ? 'ok' : 'bad';
  };
  const ready = months.filter(m => rowState(m.yearMonth) === 'ok');
  const blocked = months.filter(m => ['half', 'bad'].includes(rowState(m.yearMonth)));

  const save = async () => {
    if (blocked.length || !ready.length) return;
    setSaving(true);
    try {
      const r = await run(() => finance.saveMonths(ready.map(m => ({ yearMonth: m.yearMonth, income: Number(rows[m.yearMonth].income), expense: Number(rows[m.yearMonth].expense) }))),
        `${ready.length}개월 데이터를 한 번에 저장했어요.`);
      if (r.ok) setCsvErrors([]);
    } finally { setSaving(false); }
  };

  const loadCsv = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';   // 같은 파일을 다시 골라도 동작하게
    if (!file) return;
    // 메모장에서 고친 EUC-KR(CP949) 파일도 읽히게 바이트로 읽어 인코딩을 고른다
    const { rows: parsed, errors } = finance.parseMonthlyCsv(await finance.readCsvFileText(file));
    setRows(r => {
      const next = { ...r };
      parsed.forEach(x => { next[x.yearMonth] = { income: String(x.income), expense: String(x.expense) }; });
      return next;
    });
    setCsvErrors([`${parsed.length}개월을 표에 채웠어요. 확인한 뒤 아래 저장 버튼을 눌러 주세요.`, ...errors]);
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([finance.monthlyCsvTemplate()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = '월별_수입지출_양식.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <div style={{ marginTop: 14 }}>
    <button type="button" className="btn soft small" aria-expanded={open} onClick={toggle}>{open ? '여러 달 입력 닫기' : '여러 달 한 번에 입력'}</button>
    {open && <div className="mb-wrap">
      <div className="mb-toolbar">
        <span className="muted mini">수입·지출을 둘 다 채운 달만 저장돼요. 단위: 만 원 · CSV {finance.CSV_FORMAT_HINT}</span>
        <div className="mb-tools">
          <label className="mb-link">CSV 불러오기<input type="file" accept=".csv,text/csv" onChange={loadCsv} hidden /></label>
          <button type="button" className="mb-link" onClick={downloadTemplate}>CSV 양식 받기</button>
        </div>
      </div>
      {csvErrors.length > 0 && <div className="info mini" style={{ margin: '0 0 10px' }} role="status">{csvErrors.map((t, i) => <div key={i}>{t}</div>)}</div>}
      <table className="mb-table"><thead><tr><th>월</th><th>수입</th><th>지출</th></tr></thead><tbody>
        {months.map(m => {
          const st = rowState(m.yearMonth), r = rows[m.yearMonth] || { income: '', expense: '' };
          const bad = st === 'half' || st === 'bad';
          return <tr key={m.yearMonth} className={bad ? 'mb-bad' : st === 'ok' ? 'mb-ok' : ''}>
            <th scope="row">{m.label}{bad && <small className="mb-msg">{st === 'half' ? '수입·지출을 둘 다 채우거나 비워 주세요' : '0 이상의 숫자만 넣을 수 있어요'}</small>}</th>
            <td><input className="mb-input" type="number" inputMode="numeric" min={0} placeholder="-" onKeyDown={digitsOnlyKeyDown} aria-label={`${m.label} 수입 (만 원)`} aria-invalid={bad || undefined} value={r.income} onChange={e => setCell(m.yearMonth, 'income', e.target.value)} /></td>
            <td><input className="mb-input" type="number" inputMode="numeric" min={0} placeholder="-" onKeyDown={digitsOnlyKeyDown} aria-label={`${m.label} 지출 (만 원)`} aria-invalid={bad || undefined} value={r.expense} onChange={e => setCell(m.yearMonth, 'expense', e.target.value)} /></td>
          </tr>;
        })}
      </tbody></table>
      <div className="mb-foot">
        {blocked.length > 0 && <span className="mb-foot-msg">{blocked.map(m => m.label).join(', ')}을(를) 확인해 주세요</span>}
        <button type="button" className="btn primary" disabled={saving || !ready.length || blocked.length > 0} onClick={save}>{saving ? '저장 중…' : `${ready.length}개월 한 번에 저장`}</button>
      </div>
    </div>}
  </div>;
}
