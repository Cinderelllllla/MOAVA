/* S09 계모임 만들기 — /groups/new · F15 F19 (납입일 필수 · 1만 원 단위(최소 1만 원) · 2~30명 · 모임 계좌 필수) */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { groups, openbanking } from '../api';
import { PageHead, Card, Input, Select, Field } from '../components/ui';
import RegionSelector from '../components/RegionSelector';
import { parseRegionFromServer } from '../common/regions';
import { FALLBACK_BANKS } from '../common/banks';
import { invalidateMyGroups } from '../common/useMyGroups';
import { LimitedInput, LimitedTextarea, GROUP_TEXT_LIMIT as LIMIT } from '../components/LimitedField';

// 글자 수 한도는 LimitedField 의 GROUP_TEXT_LIMIT (운영 규칙 수정 화면과 같은 값, MOA-105)

export default function GroupNew() {
  const { user, run } = useApp();
  const nav = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [bankOptions, setBankOptions] = useState(FALLBACK_BANKS);
  const [f, setF] = useState(() => {
    const defaultRegion = parseRegionFromServer(
      user?.regionSido,
      user?.regionSigungu,
      user?.regionDong
    );
    return {
      title: '',
      purpose: '목돈 마련',
      regionSido: defaultRegion.sido,
      regionSigungu: defaultRegion.sigungu,
      regionDong: defaultRegion.dong,
      amount: 20,
      payDay: 5,
      max: 6,
      months: 6,
      rate: 0,   // 가정 이율은 화면에서 없앴다(MOA-105). 서버가 값을 요구해서 0 을 보낸다
      rulesTitle: '우리 모임 운영 규칙',
      description: '',
      rules: '',
      bank: FALLBACK_BANKS[0],
      accountNo: '',
      visibility: 'PUBLIC',
      overduePolicy: '5일차 알림'
    };
  });

  useEffect(() => {
    let alive = true;
    openbanking.fetchSupportedBanks()
      .then((list) => {
        if (!alive || !Array.isArray(list) || list.length === 0) return;
        const names = list.map((b) => b?.bankName).filter(Boolean);
        if (names.length > 0) {
          setBankOptions(names);
          setF((prev) => (names.includes(prev.bank) ? prev : { ...prev, bank: names[0] }));
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const on = k => e => setF(prev => ({ ...prev, [k]: e.target.value }));
  // 숫자 칸: 브라우저가 허용하는 지수(e·E)·부호(+·-)·소수점(.) 입력을 막아 숫자만 받는다
  const digitsOnly = e => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); };
  const submit = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError('');

    // run 이 오류를 토스트로 보여 주고 { ok:false, error } 를 돌려준다 → 폼 아래에도 같은 문구를 남긴다
    const r = await run(
      () => groups.createGroup(f),
      '계모임을 생성했어요. 이제 해당 모임의 모임장이에요.'
    );
    setIsSubmitting(false);

    if (!r.ok) {
      setSubmitError(r.error?.message || '모임을 만들지 못했어요. 입력값을 확인해 주세요.');
      return;
    }

    // 만든 뒤에는 모임 홈(내 계모임 목록)으로 간다 (MOA-105). 목록 캐시를 비워 새로고침 없이 새 모임이 보이게 한다
    invalidateMyGroups();
    nav('/my-groups');
  };
  return <><PageHead kicker="CREATE A GROUP" title="계모임 만들기" pose="leader" sub="일반 회원도 모임을 만들 수 있고, 생성 즉시 해당 모임의 모임장이 됩니다." />
    <Card><form onSubmit={submit}>
      <section className="group-create-section" aria-labelledby="group-basic-info-heading">
        <h2 id="group-basic-info-heading">1. 모임 기본 정보</h2>
        <div className="form-grid group-create-grid-two">
          <LimitedInput label="모임 이름" name="title" maxChars={LIMIT.title.chars} maxBytes={LIMIT.title.bytes} required value={f.title} onChange={on('title')} />
          <Select label="모임 목적" name="purpose" options={['목돈 마련', '재테크', '친목', '창업', '여행']} value={f.purpose} onChange={on('purpose')} />
        </div>
        <RegionSelector
          mode="required"
          namePrefix="groupRegion"
          className="region-selector-grid group-create-region-grid"
          labels={{ sido: '시/도', sigungu: '시/군/구', dong: '읍/면/동' }}
          sido={f.regionSido}
          sigungu={f.regionSigungu}
          dong={f.regionDong}
          disabled={isSubmitting}
          onChange={({ sido, sigungu, dong }) =>
            setF(prev => ({ ...prev, regionSido: sido, regionSigungu: sigungu, regionDong: dong }))
          }
        />
        <div className="group-create-full-field">
          <LimitedTextarea label="모임 소개" name="description" maxChars={LIMIT.description.chars} maxBytes={LIMIT.description.bytes} required placeholder="모임 소개를 입력해 주세요." value={f.description} onChange={on('description')} />
        </div>
      </section>

      <section className="group-create-section" aria-labelledby="group-payment-info-heading">
        <h2 id="group-payment-info-heading">2. 납입 및 운영 조건</h2>
        <div className="form-grid group-create-grid-two">
          {/* 단위는 칸 안에, 규칙은 칸 아래 도움말로 나눠 적는다 (MOA-105) */}
          <Input label="월 납입액" name="amount" type="number" inputMode="numeric" onKeyDown={digitsOnly} min={1} step={1} required unit="만 원"
            hint={Number(f.amount) >= 1 ? `매달 ${(Number(f.amount) * 10000).toLocaleString('ko-KR')}원씩 내요 · 1만 원 단위, 최소 1만 원` : '1만 원 단위로, 최소 1만 원부터 입력해요'}
            value={f.amount} onChange={on('amount')} />
          <Input label="매월 납입일" name="payDay" type="number" inputMode="numeric" onKeyDown={digitsOnly} min={1} max={28} required unit="일" hint="1일부터 28일 중에서 정해요" value={f.payDay} onChange={on('payDay')} />
        </div>
        <div className="form-grid group-create-grid-two group-create-gap">
          <Input label="최대 인원" name="max" type="number" inputMode="numeric" onKeyDown={digitsOnly} min={2} max={30} required unit="명" hint="2명부터 30명까지" value={f.max} onChange={on('max')} />
          <Input label="운영 기간" name="months" type="number" inputMode="numeric" onKeyDown={digitsOnly} min={2} max={36} required unit="개월" hint="2개월부터 36개월까지" value={f.months} onChange={on('months')} />
        </div>
      </section>

      <section className="group-create-section" aria-labelledby="group-rule-heading">
        <h2 id="group-rule-heading">3. 운영 규칙</h2>
        <div className="group-create-full-field">
          <LimitedInput label="운영 규칙 제목" name="rulesTitle" maxChars={LIMIT.rulesTitle.chars} maxBytes={LIMIT.rulesTitle.bytes} required value={f.rulesTitle} onChange={on('rulesTitle')} />
        </div>
        <div className="group-create-full-field">
          <LimitedTextarea label="운영 규칙" name="rules" maxChars={LIMIT.rules.chars} required placeholder="채팅에서 협의한 규칙을 정리해 주세요." value={f.rules} onChange={on('rules')} />
        </div>
      </section>
      <div className="policy-panel"><h3>모임 계좌 등록 · 모임장 전용</h3><p className="muted mini">본인 명의 계좌를 등록합니다. 모임 생성 후 오픈뱅킹에서 1원 인증을 완료하고 모임 상세에서 '계좌 소유 인증하기'를 누르면 인증 완료 상태로 전환돼요.</p>
        <div className="policy-grid">
          <Select label="은행명" name="bank" options={bankOptions} value={f.bank} onChange={on('bank')} />
          <Field label="예금주"><input value={user.name} readOnly /></Field>
          <Field label="계좌번호"><input required inputMode="numeric" maxLength={20} placeholder="숫자 8~20자리 입력" value={f.accountNo} onChange={e => setF(prev => ({ ...prev, accountNo: e.target.value.replace(/\D/g, '') }))} /></Field>
          <Select label="미납 대응 규칙" name="overduePolicy" options={['5일차 알림', '5일차 알림 + 채팅 제한·수령 후순위 검토']} value={f.overduePolicy} onChange={on('overduePolicy')} />
          <div className="policy-visibility-field">
            <Field label="모임 공개 설정">
              <label className="policy-visibility-toggle">
                <input
                  type="checkbox"
                  checked={f.visibility === 'PRIVATE'}
                  onChange={(e) => setF(prev => ({ ...prev, visibility: e.target.checked ? 'PRIVATE' : 'PUBLIC' }))}
                />
                <span>비공개로 모임을 만드시나요?</span>
              </label>
            </Field>
          </div>
        </div>
      </div>
      <div className="actions" style={{ marginTop: 18 }}>
        <button className="btn primary" disabled={isSubmitting}>
          {isSubmitting ? '만드는 중…' : '계모임 만들기'}
        </button>
      </div>
      {submitError && <p className="warning mini" role="alert" style={{ marginTop: 12 }}>{submitError}</p>}
    </form></Card></>;
}
