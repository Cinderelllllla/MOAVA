/* 작은 공용 UI 조각: PageHead · Card · Pill · Field · Input · Select · Flow · Empty */
// sub 는 일반 텍스트로만 보여 준다 (HTML 해석 X → XSS 방지). 줄바꿈·강조가 필요하면 HTML 문자열 대신 JSX 로 넘길 것.
import { GroupSwitcher } from './GroupTabs';
import SelectBox from './SelectBox';
import Getsuni from './Getsuni';
/** 화면 제목. 모임 화면(모임 상세·절차·채팅·증빙)이면 제목 옆에 모임 선택이 자동으로 붙는다 (GroupSwitcher, MOA-105) */
/** pose: 머리 오른쪽에 곗순이(72px)를 둔다 (MOA-49, 없으면 안 그림) */
export function PageHead({ kicker, title, sub, pose, children }) {
  return <div className="head"><div><div className="eyebrow">{kicker}</div><div className="head-title"><h1>{title}</h1><GroupSwitcher /></div><p>{sub || ''}</p></div><div className="actions">{children}{pose && <Getsuni pose={pose} size={72} className="head-getsuni" />}</div></div>;
}
export const Card = ({ className = '', children, ...rest }) => <div className={`card ${className}`} {...rest}>{children}</div>;
export const Pill = ({ kind = '', children }) => <span className={`pill ${kind}`}>{children}</span>;
export function Field({ label, children }) { return <div className="field"><label>{label}</label>{children}</div>; }
/** 칸 아래 안내 (MOA-105): error 에 문구를 넘기면 칸 바로 아래에 보여 주고, 화면 낭독기도 그 칸의 설명으로 읽는다 */
const errorProps = (name, error) => (error ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` } : {});
const FieldError = ({ name, error }) => (error ? <small id={`${name}-error`} className="field-error">{error}</small> : null);
/** unit: 칸 안 오른쪽에 붙는 단위(예: '만 원'), hint: 칸 아래 회색 도움말 (MOA-105)
    숫자 칸(type=number)은 단위가 없어도 같은 모양(화살표 없음 · 큰 남색 숫자)으로 감싼다 */
export function Input({ label, error, unit, hint, ...props }) {
  const hintId = hint ? `${props.name}-hint` : undefined;
  const input = <input id={props.name} aria-describedby={hintId} {...props} {...errorProps(props.name, error)} />;
  return <div className="field"><label htmlFor={props.name}>{label}</label>
    {unit || props.type === 'number'
      ? <span className={`input-unit${unit ? ' has-unit' : ''}`}>{input}{unit && <span className="input-unit-text" aria-hidden="true">{unit}</span>}</span>
      : input}
    {hint && !error && <small id={hintId} className="field-hint">{hint}</small>}
    <FieldError name={props.name} error={error} /></div>;
}
/** 드롭다운: 브라우저 기본 select 대신 앱 디자인 목록(SelectBox, MOA-105). 쓰는 법은 예전과 같다 (onChange 의 e.target.value) */
export function Select({ label, options, error, name, value, onChange, onBlur, disabled }) {
  return <div className="field"><label htmlFor={name}>{label}</label>
    <SelectBox id={name} name={name} value={value} onChange={onChange} onBlur={onBlur} disabled={disabled} options={options} invalidProps={errorProps(name, error)} />
    <FieldError name={name} error={error} /></div>;
}
export function Flow({ steps }) { return <div className="proc-flow">{steps.map((s, i) => <span key={i}><b>{i + 1}. {s[0]}</b>{s[1]}</span>)}</div>; }
/** 빈 화면 안내. pose: 글자 위 가운데 곗순이(96px) — 기본 'wave', 표 안·좁은 칸에서는 pose={false} 로 끈다 (MOA-49) */
export const Empty = ({ children, pose = 'wave' }) => <div className="empty">
  {pose && <div className="empty-art"><Getsuni pose={pose} size={96} /></div>}
  {children}
</div>;
