/* 작은 공용 UI 조각: PageHead · Card · Pill · Field · Input · Select · Flow · Empty */
// sub 는 일반 텍스트로만 보여 준다 (HTML 해석 X → XSS 방지). 줄바꿈·강조가 필요하면 HTML 문자열 대신 JSX 로 넘길 것.
import { GroupSwitcher } from './GroupTabs';
/** 화면 제목. 모임 화면(모임 상세·절차·채팅·증빙)이면 제목 옆에 모임 선택이 자동으로 붙는다 (GroupSwitcher, MOA-105) */
export function PageHead({ kicker, title, sub, children }) {
  return <div className="head"><div><div className="eyebrow">{kicker}</div><div className="head-title"><h1>{title}</h1><GroupSwitcher /></div><p>{sub || ''}</p></div><div className="actions">{children}</div></div>;
}
export const Card = ({ className = '', children, ...rest }) => <div className={`card ${className}`} {...rest}>{children}</div>;
export const Pill = ({ kind = '', children }) => <span className={`pill ${kind}`}>{children}</span>;
export function Field({ label, children }) { return <div className="field"><label>{label}</label>{children}</div>; }
export function Input({ label, ...props }) { return <div className="field"><label htmlFor={props.name}>{label}</label><input id={props.name} {...props} /></div>; }
export function Select({ label, options, ...props }) { return <div className="field"><label htmlFor={props.name}>{label}</label><select id={props.name} {...props}>{options.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>)}</select></div>; }
export function Flow({ steps }) { return <div className="proc-flow">{steps.map((s, i) => <span key={i}><b>{i + 1}. {s[0]}</b>{s[1]}</span>)}</div>; }
export const Empty = ({ children }) => <div className="empty">{children}</div>;
