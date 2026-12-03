/* 납입 증빙 화면 안의 모의 회비 이체 (모임 관리 > 납입 증빙, 회원 전용)
   - 출금: 내 모의 계좌 선택 / 수취: 이 모임 계좌로 고정 / 금액: 약정 납입액(원)으로 채움
   - 기존 모의 은행 API(overview · transferToLeader)를 그대로 쓴다. 서버 검증(잔액·중복 거래번호·모임장 계좌만)도 동일
   - 이체가 끝나면 onTransferred(결과)로 증빙 폼에 알려 준다 (납입일 채움 · 안내) */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { openbanking } from '../api';
import { formatKrw } from '../common/format';
import { Input, Select } from './ui';
import { askConfirm } from './PromptDialog';

const digitsOnly = e => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); };

function generateKftcBankTranId() {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const buf = new Uint32Array(9);
  crypto.getRandomValues(buf);
  let suffix = '';
  for (let i = 0; i < buf.length; i += 1) suffix += chars[buf[i] % chars.length];
  return `M202600001U${suffix}`;
}

export default function EvidenceTransferBox({ group, onTransferred }) {
  const nav = useNavigate();
  const { run } = useApp();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'idle', accounts: [], target: null, error: '' });
  const [fromFin, setFromFin] = useState('');
  const [amount, setAmount] = useState('');
  const [wdPrint, setWdPrint] = useState('모임 회비 납부');
  const [tranId, setTranId] = useState('');
  const [busy, setBusy] = useState(false);

  const groupId = group?.groupId;
  const monthly = Number(group?.amount || 0);

  useEffect(() => {
    setOpen(false);
    setState({ status: 'idle', accounts: [], target: null, error: '' });
    setAmount(monthly > 0 ? String(monthly) : '');
    setTranId('');
  }, [groupId, monthly]);

  const load = async () => {
    setState(s => ({ ...s, status: 'loading', error: '' }));
    try {
      const ov = await openbanking.fetchOverview();
      const accounts = (ov?.accounts || []).filter(a => !a.status || a.status === 'ACTIVE');
      const target = (ov?.leaderTargets || []).find(t => String(t.groupId) === String(groupId)) || null;
      const usable = accounts.filter(a => !target || a.fintechUseNum !== target.fintechUseNum);
      setState({ status: 'ready', accounts: usable, target, error: '' });
      setFromFin(prev => (usable.some(a => a.fintechUseNum === prev) ? prev : usable[0]?.fintechUseNum || ''));
    } catch (err) {
      setState({ status: 'error', accounts: [], target: null, error: err?.message || '모의 은행 정보를 불러오지 못했어요.' });
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && state.status !== 'ready') load();
  };

  const submit = async e => {
    e.preventDefault();
    const { target } = state;
    const amt = Number(amount);
    if (!target || !fromFin || !Number.isSafeInteger(amt) || amt <= 0 || busy) return;
    const acc = state.accounts.find(a => a.fintechUseNum === fromFin);
    const ok = await askConfirm(
      `${formatKrw(amt)}을 모임 계좌로 이체할까요?\n\n` +
        `출금: ${acc ? `${acc.bankName} ${acc.accountMasked}` : '-'}\n` +
        `수취: ${target.bankName} ${target.accountMasked} (${group?.title || '모임'})`
    );
    if (!ok) return;
    setBusy(true);
    const bankTranId = tranId || generateKftcBankTranId();
    if (!tranId) setTranId(bankTranId);
    const r = await run(
      () => openbanking.transferToLeader({
        bankTranId,
        fromFintechUseNum: fromFin,
        toFintechUseNum: target.fintechUseNum,
        amount: amt,
        wdPrintContent: wdPrint.trim() || '모임 회비 납부',
      }),
      res => `${res.toHolderNameMasked}님 계좌로 ${formatKrw(res.tranAmt)} 이체가 완료되었어요.`,
    );
    setBusy(false);
    if (r.ok) {
      setTranId('');
      setOpen(false);
      setState(s => ({ ...s, status: 'idle' }));
      onTransferred?.(r.value);
    }
  };

  const { status, accounts, target, error } = state;

  return (
    <div className="policy-panel" style={{ marginBottom: 14 }}>
      <div className="item-head">
        <b>모의 은행으로 회비 이체하기</b>
        <button type="button" className="btn small soft" onClick={toggle}>{open ? '닫기' : '열기'}</button>
      </div>
      {!open ? (
        <p className="muted mini" style={{ margin: '4px 0 0' }}>
          이 모임 계좌로 바로 모의 회비를 보내고, 이어서 아래에서 증빙을 등록할 수 있어요.
        </p>
      ) : status === 'loading' || status === 'idle' ? (
        <p className="muted mini" style={{ marginTop: 8 }}>모의 은행 정보를 불러오는 중이에요.</p>
      ) : status === 'error' ? (
        <p role="alert" className="mini" style={{ color: '#c0392b', marginTop: 8 }}>{error}</p>
      ) : !target ? (
        <p className="muted mini" style={{ marginTop: 8 }}>
          이 모임 계좌가 아직 모의 은행과 연결되지 않았어요. 모임장의 계좌 인증이 끝나면 이체할 수 있어요.
        </p>
      ) : accounts.length === 0 ? (
        <div style={{ marginTop: 8 }}>
          <p className="muted mini" style={{ margin: 0 }}>이체할 내 모의 계좌가 없어요. 모의 은행에서 계좌를 먼저 연결해 주세요.</p>
          <div className="actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn small soft" onClick={() => nav('/openbanking')}>모의 은행으로 →</button>
          </div>
        </div>
      ) : (
        <form className="list" onSubmit={submit} style={{ marginTop: 10 }}>
          <Select
            label="출금할 내 모의 계좌"
            name="evidenceFromFin"
            options={accounts.map(a => [a.fintechUseNum, `${a.bankName} ${a.accountMasked} (잔액 ${formatKrw(a.balanceAmt)})`])}
            value={fromFin}
            onChange={e => setFromFin(e.target.value)}
          />
          <p className="mini" style={{ margin: 0 }}>
            받는 계좌: <b>{target.bankName} {target.accountMasked}</b> · {target.holderNameMasked} ({group?.title || '이 모임'})
          </p>
          <div className="form-grid">
            <Input
              label="이체 금액"
              name="evidenceTransferAmt"
              type="number"
              inputMode="numeric"
              onKeyDown={digitsOnly}
              unit="원"
              min={1}
              max={100000000}
              required
              hint={Number(amount) >= 10000 ? `= ${(Number(amount) / 10000).toLocaleString('ko-KR')}만 원` : undefined}
              value={amount}
              onChange={e => setAmount(e.target.value)}
            />
            <Input
              label="내 통장 표시"
              name="evidenceWdPrint"
              maxLength={30}
              value={wdPrint}
              onChange={e => setWdPrint(e.target.value)}
            />
          </div>
          <div className="actions" style={{ marginTop: 4 }}>
            <button className="btn primary small" disabled={busy || !fromFin}>
              {busy ? '이체 중...' : '모의 회비 이체 실행'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
