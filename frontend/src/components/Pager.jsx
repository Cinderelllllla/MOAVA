/* 페이지 번호 줄 (MOA-105) — « ‹ 1 2 … 10 › »
   - 번호는 10개씩 한 묶음으로 보여 준다 (1~10, 11~20 …). 지금 페이지가 속한 묶음이 보인다
   - ‹ › = 한 페이지 앞뒤, « » = 맨 앞·맨 뒤 페이지 (페이지가 10개를 넘을 때만 보인다)
   - page 는 0부터 센다. 페이지가 1개 이하면 아무것도 그리지 않는다.
   사용: <Pager page={page} totalPages={n} onChange={setPage} /> */

const BLOCK = 10;

export default function Pager({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;
  const start = Math.floor(page / BLOCK) * BLOCK;
  const end = Math.min(totalPages - 1, start + BLOCK - 1);
  const nums = [];
  for (let i = start; i <= end; i += 1) nums.push(i);
  const many = totalPages > BLOCK;
  const first = page <= 0, last = page >= totalPages - 1;

  return <nav className="pager" aria-label="페이지">
    {many && <button type="button" className="pager-btn" disabled={first} onClick={() => onChange(0)} aria-label="맨 앞 페이지">«</button>}
    <button type="button" className="pager-btn" disabled={first} onClick={() => onChange(page - 1)} aria-label="이전 페이지">‹</button>
    {nums.map(num => (
      <button key={num} type="button" aria-current={num === page ? 'page' : undefined}
        className={`pager-btn${num === page ? ' active' : ''}`} onClick={() => onChange(num)}>
        {num + 1}
      </button>
    ))}
    <button type="button" className="pager-btn" disabled={last} onClick={() => onChange(page + 1)} aria-label="다음 페이지">›</button>
    {many && <button type="button" className="pager-btn" disabled={last} onClick={() => onChange(totalPages - 1)} aria-label="맨 뒤 페이지">»</button>}
  </nav>;
}

/** 목록을 한 페이지 크기로 잘라 준다 */
export function pageSlice(items, page, size) {
  return items.slice(page * size, page * size + size);
}
