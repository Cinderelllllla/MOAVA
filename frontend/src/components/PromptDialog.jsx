/* 앱 디자인에 맞춘 입력 창 (MOA-105) — 브라우저 기본 팝업 prompt() 대신 쓴다.
   사용: const text = await askText({ title, message, defaultValue, required })
         → 확인하면 입력한 글자, 취소·Esc·바깥 클릭이면 null (prompt() 와 같은 규칙)
   PromptHost 를 화면에 한 번만 두면(Shell) 어느 화면에서든 askText 로 띄울 수 있다.
   글자는 JSX 로만 그린다(자동 이스케이프). */
import { useEffect, useRef, useState } from 'react';

let openDialog = null;   // PromptHost 가 등록한다

/**
 * @param {{ title: string, message?: string, defaultValue?: string, placeholder?: string,
 *           required?: boolean, multiline?: boolean, readOnly?: boolean, confirmText?: string, cancelText?: string|null }} options
 * @returns {Promise<string|null>}
 */
export function askText(options) {
  if (!openDialog) return Promise.resolve(null);
  return new Promise(resolve => openDialog({ ...options, resolve }));
}

export function PromptHost() {
  const [dlg, setDlg] = useState(null);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    openDialog = opts => { setValue(opts.defaultValue ?? ''); setDlg(opts); };
    return () => { openDialog = null; };
  }, []);
  useEffect(() => {
    if (!dlg) return;
    const t = setTimeout(() => { inputRef.current?.focus(); if (dlg.readOnly) inputRef.current?.select(); }, 0);
    return () => clearTimeout(t);
  }, [dlg]);

  if (!dlg) return null;
  const close = result => { dlg.resolve(result); setDlg(null); };
  const blocked = dlg.required && !value.trim();
  const submit = e => { e.preventDefault(); if (!blocked) close(dlg.readOnly ? '' : value); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
  const Field = dlg.multiline ? 'textarea' : 'input';

  return <div className="modal-backdrop show prompt-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(null); }} onKeyDown={onKey}>
    <form className="modal-panel prompt-panel" role="dialog" aria-modal="true" aria-labelledby="prompt-title" onSubmit={submit}>
      <h2 id="prompt-title">{dlg.title}</h2>
      {dlg.message && <p className="prompt-message">{dlg.message}</p>}
      <Field ref={inputRef} className="control prompt-input" value={value} readOnly={dlg.readOnly}
        placeholder={dlg.placeholder} aria-label={dlg.title} rows={dlg.multiline ? 3 : undefined}
        onChange={e => setValue(e.target.value)} />
      {dlg.required && <small className="muted mini">필수 입력이에요.</small>}
      <div className="actions prompt-actions">
        {dlg.cancelText !== null && <button type="button" className="btn soft" onClick={() => close(null)}>{dlg.cancelText || '취소'}</button>}
        <button type="submit" className="btn primary" disabled={blocked}>{dlg.confirmText || '확인'}</button>
      </div>
    </form>
  </div>;
}
