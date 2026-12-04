/* 모임 계좌 거래내역 (모임 상세 /operations, 모임장·회원 모두 조회)
   - 모의 은행 원장에서 모임 계좌(모임장 계좌)의 입출금 내역을 보여 준다
   - 상대방이 모임 회원이면 "모임 회원 · 이름"으로 표시 (일반 회원에게는 다른 회원 이름을 가린다)
   - 조회 전용, 10건씩 페이지 */
import { useCallback, useEffect, useState } from 'react';
import { fetchGroupAccountLedger } from '../api/groupOperations';
import { LoadState } from './shared';
import Pager from './Pager';

const PAGE_SIZE = 10;
const won = n => `${Number(n || 0).toLocaleString('ko-KR')}원`;

export default function GroupAccountLedger({ groupId, refreshKey = 0 }) {
  const [page, setPage] = useState(0);
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  const load = useCallback(async (p = page) => {
    setState(prev => ({ ...prev, status: 'loading', error: '' }));
    try {
      const data = await fetchGroupAccountLedger(groupId, { page: p + 1, size: PAGE_SIZE });
      setState({ status: 'ready', data, error: '' });
    } catch (err) {
      setState({ status: 'error', data: null, error: err?.message || '거래내역을 불러오지 못했어요.' });
    }
  }, [groupId, page]);

  useEffect(() => { setPage(0); }, [groupId]);
  useEffect(() => { load(page); }, [load, page, refreshKey]);

  const data = state.data;
  const items = data?.items || [];

  return (
    <div className="policy-panel" style={{ marginTop: 16 }}>
      <div className="item-head">
        <h3>입출금 내역</h3>
        {state.status === 'ready' && data?.linked && (
          <span className="pill">{data.bankName} {data.accountMasked} · 잔액 {won(data.balance)}</span>
        )}
      </div>
      <p className="muted mini" style={{ marginTop: 6 }}>
        모임 계좌의 회비 입금과 곗돈 지급 내역만 보여 줘요. 회비 회차는 회원별 입금 순서예요.
      </p>

      <LoadState status={state.status} error={state.error} onRetry={() => load(page)} loadingText="거래내역을 불러오는 중이에요.">
        {!data?.linked ? (
          <p className="muted mini" style={{ marginTop: 10 }}>{data?.message || '모임 계좌와 연결되지 않았어요.'}</p>
        ) : items.length === 0 ? (
          <p className="muted mini" style={{ marginTop: 10 }}>아직 회비 입금이나 곗돈 지급 내역이 없어요.</p>
        ) : (
          <>
            <div className="list" style={{ marginTop: 10 }}>
              {items.map(tx => {
                const isIn = tx.inoutType === '입금';
                return (
                  <div className="list-item item-head" key={tx.txId}>
                    <div>
                      <b>{tx.title || tx.who}</b>
                      <p className="muted mini" style={{ marginTop: 4 }}>
                        {tx.tranAt}{tx.printContent && ` · ${tx.printContent}`}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <b style={{ color: isIn ? '#1a7f4b' : '#c0392b' }}>
                        {isIn ? '+' : '-'}{won(tx.tranAmt)}
                      </b>
                      <p className="muted mini" style={{ marginTop: 4 }}>잔액 {won(tx.afterBalanceAmt)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pager page={page} totalPages={data.totalPages} onChange={setPage} />
          </>
        )}
      </LoadState>
    </div>
  );
}
