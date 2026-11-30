/* 포맷·마스킹 유틸 — 화면 단위 만 원(won), API·DB 단위 원(krw) */
export const won = n => Number(n || 0).toLocaleString('ko-KR') + '만 원';
export const wonFromKrw = n => won(Number(n || 0) / 10000);
export const krw = man => Math.round(Number(man || 0) * 10000).toLocaleString('ko-KR') + '원';
export const formatKrw = n => Math.round(Number(n || 0)).toLocaleString('ko-KR') + '원';
export const signed = (n, fmt) => (n > 0 ? '+' : '') + fmt(n);
export const todayStr = () => new Date().toISOString().slice(0, 10);
