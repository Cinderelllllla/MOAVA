/* 회원 탈퇴 (F04) — 내 정보 화면에서 고객센터 FAQ '회원 탈퇴는 어떻게 하나요?' 아래로 옮겼다 (MOA-105).
   - 일반(이메일) 가입은 현재 비밀번호 확인 후 탈퇴, 간편 로그인 가입은 비밀번호 없이
   - 참여 중인 모임이 있으면 서버가 거절한다 ('참여 중인 모임을 먼저 정리해 주세요.') */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { auth } from '../api';
import { askConfirm } from './PromptDialog';

export default function AccountWithdraw() {
  const { user, run, toast } = useApp();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  // 처음엔 [탈퇴하시겠습니까?] 버튼만 보이고, 눌러야 비밀번호 칸·탈퇴 버튼이 펼쳐진다 (MOA-105)
  const [open, setOpen] = useState(false);
  const isSocialOnly = Boolean(user?.signupType && user.signupType !== 'EMAIL');

  const handleWithdraw = async () => {
    if (withdrawing) return;
    if (!isSocialOnly && !password.trim()) {
      toast('탈퇴하려면 비밀번호를 입력해 주세요.');
      return;
    }
    const confirmed = await askConfirm(
      '정말 탈퇴하시겠습니까?\n\n탈퇴하면 되돌릴 수 없습니다. 계정과 금융 정보, 모임 기록에 다시 들어올 수 없고 같은 계정으로 복구할 수 없어요.',
      { confirmText: '탈퇴', danger: true }
    );
    if (!confirmed) return;
    setWithdrawing(true);
    try {
      const result = await run(() => auth.withdrawAccount(isSocialOnly ? '' : password), '회원 탈퇴가 완료되었습니다.');
      if (result.ok) navigate('/login', { replace: true });
    } finally {
      setWithdrawing(false);
    }
  };

  if (!open) {
    return <div className="account-withdraw">
      <div className="actions">
        <button className="btn soft" type="button" onClick={() => setOpen(true)}>탈퇴하시겠습니까?</button>
      </div>
    </div>;
  }

  return <div className="account-withdraw">
    {isSocialOnly ? (
      <p className="muted mini">간편 로그인({user.signupType})으로 가입한 계정이에요. 비밀번호 입력 없이 탈퇴할 수 있어요.</p>
    ) : (
      <div className="field">
        <label htmlFor="withdrawPassword">비밀번호 확인</label>
        <input id="withdrawPassword" type="password" value={password} onChange={e => setPassword(e.target.value)}
          placeholder="현재 비밀번호 입력" autoComplete="current-password" />
      </div>
    )}
    <div className="actions">
      <button className="btn danger" type="button" onClick={handleWithdraw} disabled={withdrawing}>
        {withdrawing ? '탈퇴 처리 중...' : '회원 탈퇴'}
      </button>
      <button className="btn soft" type="button" disabled={withdrawing} onClick={() => { setOpen(false); setPassword(''); }}>취소</button>
    </div>
  </div>;
}
