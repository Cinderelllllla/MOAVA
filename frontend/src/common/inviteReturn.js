/* 간편 로그인(카카오·네이버·구글) 중에도 초대 링크를 잃지 않게 (MOA-105)
   간편 로그인은 서버 → 카카오 등 → 서버 → /oauth/callback 으로 페이지를 떠났다 돌아오므로
   주소의 ?t=초대토큰 이 사라진다. 떠나기 직전에 토큰을 이 탭의 sessionStorage 에 잠깐 적어 두고,
   돌아와 로그인이 끝나면 꺼내서 /invite?t=토큰 으로 보낸다. (꺼내면 바로 지운다 → 한 번만 쓰임) */

const KEY = 'moava-pending-invite';
// 초대 토큰 = 32자리 16진수 (모임 운영 관리의 초대 링크 복사와 같은 규칙)
const TOKEN_RE = /^[0-9a-fA-F]{32}$/;

/** 간편 로그인 버튼을 누를 때: 주소에 초대 토큰이 있으면 기억해 둔다 */
export function rememberInviteToken(token) {
  try {
    if (TOKEN_RE.test(String(token || ''))) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch { /* 저장소를 못 쓰는 환경이면 그냥 마이 홈으로 간다 */ }
}

/** 간편 로그인이 끝났을 때: 기억해 둔 초대가 있으면 그 주소, 없으면 null (꺼내면서 지운다) */
export function takeInviteReturnPath() {
  try {
    const token = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return TOKEN_RE.test(String(token || '')) ? `/invite?t=${token}` : null;
  } catch {
    return null;
  }
}
