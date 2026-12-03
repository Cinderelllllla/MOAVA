/* S07 계모임 시뮬레이터 — /simulator · F14 (1만 원 단위 · 2~30명 · 원 단위 결과 · 시중 적금 금리 비교)
   가정 이율·보정액은 MOA-105 에서 뺐다: 이자 보정 없이 '몇 회차에 얼마를 내고 얼마를 받는지'만 보여 준다 */
import { useEffect, useState } from 'react';
import { useApp } from '../common/store';
import { finance } from '../api';
import { PageHead, Card, Input } from '../components/ui';
import { krw, signed, digitsOnlyKeyDown } from '../common/format';
import { SimResult } from '../components/shared';

export default function Simulator() {
  const { ui, setUi } = useApp();
  const s = ui.sim;
  const a = Number(s.amount), m = Number(s.members), r = Number(s.round);
  const valid =
    Number.isInteger(a) && a >= 1 &&
    Number.isInteger(m) && m >= 2 && m <= 30 &&
    Number.isInteger(r) && r >= 1 && r <= m;

  const [savingState, setSavingState] = useState({ status: 'idle', data: null, error: '' });

  useEffect(() => {
    if (!Number.isInteger(m) || m < 2 || m > 30) {
      setSavingState({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    let alive = true;
    setSavingState((prev) => ({ status: 'loading', data: prev.data, error: '' }));
    finance.getSavingComparison(m)
      .then((data) => {
        if (!alive) return;
        setSavingState({ status: 'ready', data, error: '' });
      })
      .catch((err) => {
        if (!alive) return;
        setSavingState({
          status: 'error',
          data: null,
          error: err?.message || '시중 적금 금리 정보를 불러오지 못했어요.',
        });
      });
    return () => { alive = false; };
  }, [m]);

  const total = a * m;   // 받는 돈 = 월 납입액 × 인원 (이자 보정 없음)
  const expectedPayout = total;
  const saving = savingState.data;
  const avgMaturity = saving?.available && saving.avgBasicRate != null
    ? finance.savingMaturity(a, m, saving.avgBasicRate)
    : null;
  const topMaturity = saving?.available && saving.topMaxRate != null
    ? finance.savingMaturity(a, m, saving.topMaxRate)
    : null;

  const F = (label, key, props) => (
    <Input
      label={label}
      name={`sim-${key}`}
      type="number"
      inputMode="numeric"
      onKeyDown={digitsOnlyKeyDown}
      value={s[key]}
      onChange={(e) => setUi({ sim: { ...s, [key]: e.target.value } })}
      {...props}
    />
  );

  return (
    <>
      <PageHead
        kicker="PAYOUT SIMULATOR"
        title="계모임 시뮬레이터"
        sub="월 납입액은 1만 원 단위, 결과는 원 단위로 표시하며 시중 적금 금리와도 비교할 수 있어요."
      />
      <Card>
        <div className="form-grid">
          {F('월 납입액', 'amount', { min: 1, step: 1, unit: '만 원' })}
          {F('참여 인원', 'members', { min: 2, max: 30, unit: '명' })}
          {F('희망 수령 회차', 'round', { min: 1, max: m, unit: '회차' })}
        </div>
        <p className="muted mini">
          {valid
            ? '단순 계산 결과이며 실제 지급액이 아닙니다.'
            : '월 납입액은 1만 원 단위(최소 1만 원), 인원 2~30명, 회차는 인원 이내로 입력하세요.'}
        </p>
        {valid && (
          <>
            {/* 결과: 숫자 카드 세 개 대신 받는 돈 + 달력 줄 + 한 문장 (모임 정보의 간단 시뮬레이션과 같은 모양, MOA-105) */}
            {/* 결과 상자 안 오른쪽 위에 곗순이 payday (MOA-49) */}
            <div className="section"><SimResult amount={a} members={m} round={r} total={total} pose="payday" /></div>

            <div className="section">
              <div className="item-head" style={{ marginBottom: 8 }}>
                <h3>시중 적금 금리 비교</h3>
              </div>

              {savingState.status === 'loading' && !saving && (
                <p className="muted mini" role="status">시중 적금 금리를 불러오는 중이에요...</p>
              )}

              {savingState.status === 'error' && (
                <p className="muted mini">{savingState.error} 계모임 시뮬레이션은 그대로 이용할 수 있어요.</p>
              )}

              {savingState.status === 'ready' && !saving?.available && (
                <p className="muted mini">
                  비교할 시중 적금 금리 데이터가 아직 준비되지 않았어요.
                </p>
              )}

              {saving?.available && (
                <>
                  <p className="muted mini" style={{ marginBottom: 10 }}>
                    금감원 적금 금리 캐시 ({saving.matchedTermMonths ?? m}개월 만기 기준 · {saving.productCount}개 상품
                    {saving.fetchedAt ? ` · 기준일 ${saving.fetchedAt}` : ''}) — 동일 월 {krw(a)} · {m}개월 납입(세전 단리 참고치)
                  </p>
                  <div className="grid cols3">
                    <Card>
                      <small>계모임 ({r}회차에 받는 돈)</small>
                      <div className="metric" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {krw(expectedPayout)}
                      </div>
                    </Card>
                    <Card>
                      <small>시중 적금 평균 (연 {saving.avgBasicRate?.toFixed(2)}%)</small>
                      <div className="metric" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {avgMaturity ? krw(avgMaturity.maturity) : <span className="stat-empty">정보 없음</span>}
                      </div>
                      {avgMaturity && (
                        <small className="muted">
                          계모임 대비 {signed(expectedPayout - avgMaturity.maturity, krw)}
                        </small>
                      )}
                    </Card>
                    <Card>
                      <small>시중 적금 최고 우대 (연 {saving.topMaxRate?.toFixed(2)}%)</small>
                      <div className="metric" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {topMaturity ? krw(topMaturity.maturity) : <span className="stat-empty">정보 없음</span>}
                      </div>
                      {topMaturity && (
                        <small className="muted">
                          계모임 대비 {signed(expectedPayout - topMaturity.maturity, krw)}
                        </small>
                      )}
                    </Card>
                  </div>

                  {saving.topProducts.length > 0 && (
                    <div className="tablewrap" style={{ marginTop: 12 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>은행</th>
                            <th>상품명</th>
                            <th>만기</th>
                            <th>기본 금리</th>
                            <th>최고 우대</th>
                            <th>만기 예상액 (세전)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {saving.topProducts.map((p, idx) => {
                            const mat = finance.savingMaturity(a, m, p.rateMax);
                            return (
                              <tr key={`${p.bankName}-${p.productName}-${idx}`}>
                                <td>{p.bankName}</td>
                                <td>{p.productName}</td>
                                <td>{p.termMonths}개월</td>
                                <td>연 {p.rateBasic.toFixed(2)}%</td>
                                <td><b>연 {p.rateMax.toFixed(2)}%</b></td>
                                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{krw(mat.maturity)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 회차별 표는 뺐다 (MOA-105): 이율이 없어 모든 회차의 받는 돈이 같고, 받는 달은 위 달력 줄로 보인다 */}
          </>
        )}
      </Card>
    </>
  );
}
