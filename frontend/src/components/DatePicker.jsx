/* 날짜 선택 (MOA-105) — 브라우저 기본 달력(type="date")은 모양을 바꿀 수 없어서 앱 디자인으로 직접 그린다.
   값은 기본 날짜 칸과 같은 'YYYY-MM-DD' 글자. onChange 에는 그 글자를 바로 넘긴다.
   사용: <DatePicker label="실제 납입일" name="date" value={form.date} onChange={v => ...} max="2026-12-31" /> */
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const pad = n => String(n).padStart(2, '0');
const toStr = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** 'YYYY-MM-DD' → { y, m(0~11), d } (잘못된 값이면 null) */
function parse(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
}
const todayStr = () => { const t = new Date(); return toStr(t.getFullYear(), t.getMonth(), t.getDate()); };

export default function DatePicker({ label, name, value, onChange, min, max, disabled }) {
  const [open, setOpen] = useState(false);
  const sel = parse(value);
  const base = sel || parse(todayStr());
  const [view, setView] = useState({ y: base.y, m: base.m });   // 지금 보고 있는 달
  const boxRef = useRef(null);
  const btnRef = useRef(null);

  // 열 때 선택한 날짜가 있는 달을 보여 준다
  useEffect(() => { if (open) setView({ y: base.y, m: base.m }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // 바깥 클릭 · Esc 로 닫기
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const blocked = s => (min && s < min) || (max && s > max);   // 'YYYY-MM-DD' 는 글자 비교로 앞뒤를 알 수 있다
  const pick = s => { if (blocked(s)) return; onChange(s); setOpen(false); btnRef.current?.focus(); };
  const move = diff => setView(v => { const d = new Date(v.y, v.m + diff, 1); return { y: d.getFullYear(), m: d.getMonth() }; });

  // 달력 칸: 앞쪽 빈칸 + 그 달의 날짜
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const today = todayStr();
  const shown = sel ? `${sel.y}년 ${sel.m + 1}월 ${sel.d}일 (${WEEK[new Date(sel.y, sel.m, sel.d).getDay()]})` : '날짜를 골라 주세요';

  return <div className="field dp" ref={boxRef}>
    <label htmlFor={name}>{label}</label>
    <button ref={btnRef} id={name} type="button" className={`control dp-trigger ${sel ? '' : 'empty'}`} disabled={disabled}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <span>{shown}</span><Icon name="calendar" size={18} />
    </button>
    {open && <div className="dp-panel" role="dialog" aria-label={`${label} 달력`}>
      <div className="dp-head">
        <button type="button" className="dp-nav" onClick={() => move(-1)} aria-label="이전 달"><Icon name="left" size={18} /></button>
        <b>{view.y}년 {view.m + 1}월</b>
        <button type="button" className="dp-nav" onClick={() => move(1)} aria-label="다음 달"><Icon name="right" size={18} /></button>
      </div>
      <div className="dp-grid dp-week" aria-hidden="true">
        {WEEK.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}
      </div>
      <div className="dp-grid">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const s = toStr(view.y, view.m, d);
          const dow = (first + d - 1) % 7;
          return <button key={s} type="button" disabled={blocked(s)} aria-pressed={s === value}
            aria-label={`${view.m + 1}월 ${d}일`}
            className={`dp-day ${s === value ? 'on' : ''} ${s === today ? 'today' : ''} ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}`}
            onClick={() => pick(s)}>{d}</button>;
        })}
      </div>
      <div className="dp-foot">
        <button type="button" className="dp-text-btn" disabled={blocked(today)} onClick={() => pick(today)}>오늘</button>
      </div>
    </div>}
  </div>;
}
