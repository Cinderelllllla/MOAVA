/* 길이 제한 입력칸 (MOA-105)
   - 사용자에게는 '글자 수'(maxChars)로 보여 주고 그만큼만 입력된다. 한도는 DB 바이트 ÷ 3(한글 1자 = 3바이트)을 10 단위로 내린 값.
   - DB 컬럼은 VARCHAR2(n) = n '바이트'라서, 이모지(4바이트)처럼 큰 글자가 섞여도 넘치지 않게 maxBytes 로 한 번 더 자른다(안전장치).
   - 한글 조합 중에는 자르지 않고 조합이 끝난 뒤 자른다(글자 깨짐 방지). 칸 오른쪽 아래에 '지금 / 최대자' 를 보여 준다.
   - 여러 줄 칸(LimitedTextarea)은 크기 조절 손잡이를 없애고, 글 길이에 따라 높이가 저절로 늘고 준다. */
import { useLayoutEffect, useRef } from 'react';

/** 계모임 글자 수 한도 (모임 만들기 · 운영 규칙 수정이 같이 쓴다). chars = 화면 한도, bytes = DB 컬럼 크기(GYE_GROUP)
 *  chars 는 bytes ÷ 3(한글 1자) 을 10 단위로 내린 값. 운영 규칙 본문은 CLOB 이라 DB 한도가 없어 화면에서만 1000자 */
export const GROUP_TEXT_LIMIT = {
  title: { chars: 30, bytes: 100 },
  description: { chars: 330, bytes: 1000 },
  rulesTitle: { chars: 30, bytes: 100 },
  rules: { chars: 1000 },
};

const encoder = new TextEncoder();
export const utf8Bytes = (s) => encoder.encode(String(s ?? '')).length;

/** max 바이트를 넘지 않게 뒤에서 자른다 (글자 단위로 잘라 한글이 반쪽 나지 않게) */
export function clipBytes(s, max) {
  const text = String(s ?? '');
  if (utf8Bytes(text) <= max) return text;
  let out = '', used = 0;
  for (const ch of text) {
    const b = utf8Bytes(ch);
    if (used + b > max) break;
    out += ch; used += b;
  }
  return out;
}

/** 글자 수(maxChars) → 바이트(maxBytes) 순서로 자른다. 글자는 코드포인트 단위(이모지도 1자) */
export const charCount = (s) => Array.from(String(s ?? '')).length;
function clip(s, maxChars, maxBytes) {
  const byChars = Array.from(String(s ?? '')).slice(0, maxChars).join('');
  return maxBytes ? clipBytes(byChars, maxBytes) : byChars;
}

/** onChange 로 { target: { value } } 모양을 그대로 넘겨서, 부모의 on('필드') 핸들러를 바꾸지 않아도 된다 */
function useLimitedChange(maxChars, maxBytes, onChange) {
  const send = (value) => onChange?.({ target: { value } });
  return {
    onChange: (e) => {
      const v = e.target.value;
      send(e.nativeEvent?.isComposing ? v : clip(v, maxChars, maxBytes));
    },
    onCompositionEnd: (e) => send(clip(e.currentTarget.value, maxChars, maxBytes)),
  };
}

function Counter({ id, value, maxChars }) {
  const used = charCount(value);
  return <small id={id} className={`limit-counter${used >= maxChars ? ' full' : ''}`} aria-live="polite">
    {used} / {maxChars}
  </small>;
}

export function LimitedInput({ label, name, maxChars, maxBytes, value, onChange, ...props }) {
  const handlers = useLimitedChange(maxChars, maxBytes, onChange);
  return <div className="field limited-field">
    <label htmlFor={name}>{label}</label>
    <input id={name} name={name} value={value} aria-describedby={`${name}-count`} {...props} {...handlers} />
    <Counter id={`${name}-count`} value={value} maxChars={maxChars} />
  </div>;
}

export function LimitedTextarea({ label, name, maxChars, maxBytes, value, onChange, ...props }) {
  const handlers = useLimitedChange(maxChars, maxBytes, onChange);
  const ref = useRef(null);
  // 글이 바뀔 때마다 높이를 내용에 맞춘다 (줄면 줄어들도록 먼저 auto 로 되돌린 뒤 잰다)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 3}px`;   // +3: 테두리 두께만큼
  }, [value]);
  return <div className="field limited-field">
    <label htmlFor={name}>{label}</label>
    <textarea ref={ref} id={name} name={name} rows={3} className="auto-grow" value={value} aria-describedby={`${name}-count`} {...props} {...handlers} />
    <Counter id={`${name}-count`} value={value} maxChars={maxChars} />
  </div>;
}
