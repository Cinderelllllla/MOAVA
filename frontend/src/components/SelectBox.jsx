/* 앱 디자인 드롭다운 (MOA-105) — 브라우저 기본 select 는 펼친 목록 모양을 바꿀 수 없어서 직접 그린다.
   공용 Select(ui.jsx)가 이걸 쓴다. 쓰는 쪽은 예전 select 와 똑같이 onChange(e) 에서 e.target.value 로 값을 받는다.
   - 키보드: ↓·Enter·Space 열기 / ↑↓ 이동 / Enter 고르기 / Esc 닫기 / Tab 닫고 다음 칸
   - 값이 '' 인 항목은 '선택해 주세요' 같은 안내로 보고 흐린 글씨로 보여 준다
   글자는 JSX 로만 그린다(자동 이스케이프). */
import { Children, isValidElement, useEffect, useRef, useState } from 'react';
import Icon from './Icon';

/** [값, 이름] 배열이나 글자 배열을 { value, label } 로 */
const normalize = options => options.map(o => (Array.isArray(o) ? { value: String(o[0]), label: o[1] } : { value: String(o), label: o }));

/** 예전 <select> 안의 <option value="..">이름</option> 자식들을 { value, label } 로 (map·조건부·Fragment 도 펼친다).
    덕분에 화면에서는 <select> → <SelectBox> 로 이름만 바꾸면 된다 */
function fromChildren(children) {
  const out = [];
  const walk = nodes => Children.forEach(nodes, node => {
    if (!isValidElement(node)) return;
    if (node.type === 'option') {
      const label = Children.toArray(node.props.children).join('');
      out.push({ value: String(node.props.value ?? label), label, disabled: !!node.props.disabled });
    } else if (node.props?.children) {
      walk(node.props.children);   // <> … </> 나 optgroup 안쪽
    }
  });
  walk(children);
  return out;
}

export default function SelectBox({ id, name, value, onChange, onBlur, options, children, disabled, className = '', invalidProps = {}, ...rest }) {
  const items = options ? normalize(options) : fromChildren(children);
  const current = items.find(o => o.value === String(value ?? ''));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);   // 키보드로 가리키는 항목
  const boxRef = useRef(null);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const listId = `${id || name}-list`;

  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
    onBlur?.({ target: { name, value } });
  };
  const choose = o => {
    if (o.disabled) return;   // <option disabled> 는 고를 수 없다
    if (o.value !== String(value ?? '')) onChange?.({ target: { name, value: o.value } });
    setOpen(false);
    btnRef.current?.focus();
    onBlur?.({ target: { name, value: o.value } });
  };
  const openList = () => {
    if (disabled) return;
    setActive(Math.max(0, items.findIndex(o => o.value === String(value ?? ''))));
    setOpen(true);
  };

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (boxRef.current && !boxRef.current.contains(e.target)) close(); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // 가리키는 항목이 목록 밖이면 보이게 스크롤
  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKey = e => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (items[active]) choose(items[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close();
  };

  // required 는 버튼에 없는 속성이라 빼고, aria-* 등 나머지는 버튼에 그대로 넘긴다
  const { required, ...buttonRest } = rest;   // eslint-disable-line no-unused-vars
  return <div className={`sb ${open ? 'open' : ''} ${className}`} ref={boxRef}>
    <button ref={btnRef} id={id} name={name} type="button" className={`sb-trigger ${current?.value ? '' : 'placeholder'}`}
      disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-activedescendant={open ? `${listId}-${active}` : undefined}
      {...buttonRest} {...invalidProps}
      onClick={() => (open ? close() : openList())} onKeyDown={onKey}
      onBlur={() => { if (!open) onBlur?.({ target: { name, value } }); }}>
      <span className="sb-text">{current?.label ?? '선택해 주세요'}</span>
      <Icon name="down" size={18} />
    </button>
    {open && <ul ref={listRef} id={listId} className="sb-list" role="listbox" aria-labelledby={id}>
      {items.map((o, i) => (
        <li key={o.value || `empty-${i}`} id={`${listId}-${i}`} role="option" aria-selected={o.value === String(value ?? '')}
          className={`sb-option ${i === active ? 'active' : ''} ${o.value === String(value ?? '') ? 'selected' : ''} ${o.value && !o.disabled ? '' : 'placeholder'}`} aria-disabled={o.disabled || undefined}
          onMouseEnter={() => setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}>
          <span>{o.label}</span>
          {o.value && o.value === String(value ?? '') && <Icon name="tick" size={16} />}
        </li>
      ))}
    </ul>}
  </div>;
}
