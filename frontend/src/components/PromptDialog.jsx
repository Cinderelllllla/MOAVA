/* 앱 디자인에 맞춘 입력 창 · 확인 창 (MOA-105) — 브라우저 기본 팝업 prompt() / confirm() 대신 쓴다.
   - 입력: const text = await askText({ title, message, defaultValue, required })
           → 확인하면 입력한 글자, 취소·Esc·바깥 클릭이면 null (prompt() 와 같은 규칙)
   - 확인: if (!(await askConfirm('정말 삭제할까요?'))) return;
           → 확인 true, 취소·Esc·바깥 클릭 false (confirm() 과 같은 규칙)
           문구에 빈 줄(\n\n)이 있으면 첫 문단을 제목, 나머지를 설명으로 보여 준다.
   PromptHost 를 화면에 한 번만 두면(Shell) 어느 화면에서든 띄울 수 있다.
   글자는 JSX 로만 그린다(자동 이스케이프). */
import { useEffect, useRef, useState } from 'react';

let openDialog = null;   // PromptHost 가 등록한다

/**
 * @param {{ title: string, message?: string, defaultValue?: string, placeholder?: string,
 *           required?: boolean, multiline?: boolean, readOnly?: boolean, confirmText?: string, cancelText?: string|null,
 *           inputType?: string }} options   inputType: 'password' 면 글자를 가린다 (MOA-105)
 * @returns {Promise<string|null>}
 */
export function askText(options) {
  if (!openDialog) return Promise.resolve(null);
  return new Promise(resolve => openDialog({ ...options, resolve }));
}

/**
 * 확인 창. 예전 confirm(문구) 자리에 그대로 넣어 쓴다.
 * @param {string} text 질문 문구 (빈 줄 앞 = 제목, 뒤 = 설명)
 * @param {{ title?: string, confirmText?: string, cancelText?: string, danger?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export function askConfirm(text, options = {}) {
  // PromptHost 가 아직 없으면(화면 밖 호출) 브라우저 기본 확인으로 대신한다
  if (!openDialog) return Promise.resolve(window.confirm(text));
  const [head, ...rest] = String(text).split(/\n\s*\n/);
  const title = options.title || head.trim();
  const message = options.title ? String(text) : rest.join('\n\n').trim();
  return new Promise(resolve => openDialog({
    ...options, title, message, confirm: true,
    resolve: v => resolve(v !== null),
  }));
}

export function PromptHost() {
  const [dlg, setDlg] = useState(null);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  const okRef = useRef(null);

  useEffect(() => {
    openDialog = opts => { setValue(opts.defaultValue ?? ''); setDlg(opts); };
    return () => { openDialog = null; };
  }, []);
  useEffect(() => {
    if (!dlg) return;
    const t = setTimeout(() => {
      if (dlg.confirm) { okRef.current?.focus(); return; }
      inputRef.current?.focus(); if (dlg.readOnly) inputRef.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [dlg]);

  if (!dlg) return null;
  const close = result => { dlg.resolve(result); setDlg(null); };
  const blocked = !dlg.confirm && dlg.required && !value.trim();
  const submit = e => { e.preventDefault(); if (!blocked) close(dlg.confirm || dlg.readOnly ? '' : value); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
  const Field = dlg.multiline ? 'textarea' : 'input';
  // 위험한 동작(삭제·거부·탈퇴 등)은 확인 버튼을 빨간색으로
  const danger = dlg.danger ?? (dlg.confirm && /삭제|거부|탈퇴|해산|해제|초기화|강제/.test(`${dlg.title} ${dlg.confirmText || ''}`));

  return <div className="modal-backdrop show prompt-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(null); }} onKeyDown={onKey}>
    <form className={`modal-panel prompt-panel ${dlg.confirm ? 'confirm-panel' : ''}`} role={dlg.confirm ? 'alertdialog' : 'dialog'} aria-modal="true"
      aria-labelledby="prompt-title" aria-describedby={dlg.message ? 'prompt-message' : undefined} onSubmit={submit}>
      <h2 id="prompt-title">{dlg.title}</h2>
      {dlg.message && <p id="prompt-message" className="prompt-message">{dlg.message}</p>}
      {!dlg.confirm && <>
        <Field ref={inputRef} className="control prompt-input" value={value} readOnly={dlg.readOnly}
          type={dlg.multiline ? undefined : (dlg.inputType || 'text')}
          autoComplete={dlg.inputType === 'password' ? 'current-password' : undefined}
          placeholder={dlg.placeholder} aria-label={dlg.title} rows={dlg.multiline ? 3 : undefined}
          onChange={e => setValue(e.target.value)} />
        {dlg.required && <small className="muted mini">필수 입력이에요.</small>}
      </>}
      <div className="actions prompt-actions">
        {dlg.cancelText !== null && <button type="button" className="btn soft" onClick={() => close(null)}>{dlg.cancelText || '취소'}</button>}
        <button ref={okRef} type="submit" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={blocked}>{dlg.confirmText || '확인'}</button>
      </div>
    </form>
  </div>;
}
