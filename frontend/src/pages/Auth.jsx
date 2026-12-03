
/*
 * S01 로그인 · 회원가입
 * /login /signup · F01 F02
 * Spring Boot 인증 API 연결
 * 로그인 / 회원가입 성공 후 페이지 이동
 * 기존 MOAVA 디자인 유지
 */

import { useEffect, useState } from 'react';
import {
  Link,
  Navigate,
  useNavigate,
  useSearchParams
} from 'react-router-dom';

import { useApp } from '../common/store';
import { auth } from '../api';
import { Input } from '../components/ui';
import { Wordmark } from '../components/Icon';
import { rememberInviteToken } from '../common/inviteReturn';
import RegionSelector from '../components/RegionSelector';
import TermsAgreementModal from '../components/TermsAgreementModal';

// 회원가입 이메일 도메인 선택 목록
const EMAIL_DOMAINS = [
  'naver.com', 'gmail.com', 'daum.net', 'hanmail.net', 'kakao.com',
  'nate.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'msn.com'
];
const CUSTOM_DOMAIN = '__custom__'; // 드롭다운의 "직접 입력"

// ========================================
// 공통 인증 화면
// ========================================

function AuthCard({ children, invite }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <Wordmark size={46} />
          <span>TOGETHER, BRIGHTER</span>
        </div>

        <div className="auth-back">
          <Link to="/">
            ← 서비스 소개로 돌아가기
          </Link>
        </div>

        {invite && (
          <p className="info mini">
            초대받은 모임이 있어요.
            인증 후 초대 화면으로 돌아갑니다.
          </p>
        )}

        {children}
      </div>
    </div>
  );
}

// ========================================
// 인증 성공 후 이동
// ========================================

function resolveInviteReturn(searchParams) {
  const t = (searchParams.get('t') || '').trim();
  const groupId = (searchParams.get('groupId') || '').trim();
  const next = (searchParams.get('next') || '').trim();
  const forward = new URLSearchParams();
  const inviteParams = new URLSearchParams();

  if (t) {
    forward.set('t', t);
    inviteParams.set('t', t);
  }
  if (/^[1-9]\d*$/.test(groupId)) {
    forward.set('groupId', groupId);
    inviteParams.set('groupId', groupId);
  }

  const hasInviteTarget = inviteParams.toString().length > 0 || next === '/invite';
  if (!inviteParams.toString() && next === '/invite') {
    forward.set('next', '/invite');
  }

  const query = forward.toString() ? `?${forward.toString()}` : '';
  const returnPath = hasInviteTarget
    ? `/invite${inviteParams.toString() ? `?${inviteParams.toString()}` : ''}`
    : null;

  return { hasInviteTarget, query, returnPath };
}

function useAfterAuth() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { returnPath } = resolveInviteReturn(searchParams);

  return session => {
    if (returnPath && session.type === 'MEMBER') {
      navigate(returnPath, { replace: true });
      return;
    }

    if (session.type === 'ADMIN') {
      navigate('/admin', { replace: true });
      return;
    }

    navigate('/dashboard', { replace: true });
  };
}

// ========================================
// 로그인
// ========================================

export function Login() {
  const { session, isAdmin, run } = useApp();
  const after = useAfterAuth();
  const [searchParams] = useSearchParams();

  const [f, setF] = useState({
    email: '',
    password: ''
  });

  const [submitting, setSubmitting] = useState(false);

  const { hasInviteTarget, query: q, returnPath } = resolveInviteReturn(searchParams);

  const submit = async e => {
    e.preventDefault();

    if (submitting) return;

    setSubmitting(true);

    try {
      const r = await run(() =>
        auth.loginWithServer(f.email.trim(), f.password)
      );

      if (r.ok) {
        // auth.js에서 JWT 저장 및 React 세션 연결 완료
        after(r.value);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (session) {
    return (
      <Navigate
        to={
          returnPath && !isAdmin
            ? returnPath
            : isAdmin
              ? '/admin'
              : '/dashboard'
        }
        replace
      />
    );
  }

  return (
    <AuthCard invite={hasInviteTarget}>
      <h1>다시 만나 반가워요</h1>

      <p className="muted">
        모아바와 함께 내일을 모아보세요.
      </p>

      <form onSubmit={submit}>
        <Input
          label="이메일"
          name="email"
          type="email"
          required
          autoComplete="username"
          value={f.email}
          onChange={e =>
            setF(prev => ({
              ...prev,
              email: e.target.value
            }))
          }
        />

        <Input
          label="비밀번호"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          value={f.password}
          onChange={e =>
            setF(prev => ({
              ...prev,
              password: e.target.value
            }))
          }
        />

        <button
          className="btn primary"
          type="submit"
          disabled={submitting}
        >
          {submitting ? '로그인 중...' : '로그인'}
        </button>
      </form>

      {/* 간편 로그인은 다른 사이트에 다녀오느라 주소의 초대 토큰(?t=)이 사라진다 → 누를 때 기억해 두고 돌아와서 이어 간다 (MOA-105) */}
      <div style={{
        display: 'grid',
        gap: '10px',
        marginTop: '20px'
      }} onClickCapture={() => rememberInviteToken(searchParams.get('t'))}>

      <div style={{
          textAlign: 'center',
          color: '#888',
          fontSize: '13px'
      }}>
          간편 로그인
      </div>

      <a
          href="/api/auth/social/kakao/authorize"
          className="btn"
          style={{
              background: '#FEE500',
              color: '#191919',
              textAlign: 'center'
          }}
      >
          카카오 로그인
      </a>

      <a
          href="/api/auth/social/naver/authorize"
          className="btn"
          style={{
              background: '#03C75A',
              color: '#FFFFFF',
              textAlign: 'center'
          }}
      >
          네이버 로그인
      </a>

      <a
          href="/api/auth/social/google/authorize"
          className="btn"
          style={{
              background: '#FFFFFF',
              color: '#333333',
              border: '1px solid #DADCE0',
              textAlign: 'center'
          }}
      >
          Google 로그인
      </a>

  </div>

      <div className="auth-link">
        아직 계정이 없나요?{' '}
        <Link
          className="toggle"
          to={'/signup' + q}
        >
          회원가입
        </Link>
      </div>

      <div className="auth-admin-entry">
        <Link to="/admin/login">관리자 로그인 →</Link>
      </div>
    </AuthCard>
  );
}

// ========================================
// 회원가입
// ========================================

export function Signup() {
  const { session, isAdmin, run } = useApp();
  const after = useAfterAuth();
  const [searchParams] = useSearchParams();

  const [f, setF] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    regionSido: '',
    regionSigungu: '',
    regionDong: '',
    termsAgreed: false,
    privacyAgreed: false
  });
  const [termsList, setTermsList] = useState([]);
  const [agreedTermsIds, setAgreedTermsIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [termsError, setTermsError] = useState('');

  // 이메일 아이디 · 도메인 선택, 비밀번호 확인 (확인값은 f 에 넣지 않아 서버로 보내지 않음)
  const [emailId, setEmailId] = useState('');
  const [emailDomain, setEmailDomain] = useState(EMAIL_DOMAINS[0]);
  const [customDomain, setCustomDomain] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  const isCustomDomain = emailDomain === CUSTOM_DOMAIN;
  const domain = isCustomDomain ? customDomain.trim() : emailDomain;
  const pwMismatch = passwordConfirm !== '' && passwordConfirm !== f.password;

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/social/terms')
      .then(res => {
        if (!res.ok) {
          throw new Error('약관 조회에 실패했습니다.');
        }
        return res.json();
      })
      .then(data => {
        if (!Array.isArray(data)) {
          throw new Error('약관 응답 형식이 올바르지 않습니다.');
        }
        if (alive) {
          setTermsList(data);
          if (data.length === 0) {
            setTermsError('활성 약관을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
          }
        }
      })
      .catch(() => {
        if (alive) {
          setTermsError('활성 약관을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
        }
      });
    return () => { alive = false; };
  }, []);

  const { hasInviteTarget, query: q, returnPath } = resolveInviteReturn(searchParams);

  const on = key => e => {
    setF(prev => ({
      ...prev,
      [key]: e.target.value
    }));
  };

  const toggleTerm = (termsId, checked) => {
    setAgreedTermsIds(prev => (
      checked
        ? Array.from(new Set([...prev, termsId]))
        : prev.filter(id => id !== termsId)
    ));
  };

  const requiredTerms = termsList.filter(t => t.requiredYn === 'Y');
  const allRequiredTermsChecked = termsList.length > 0 &&
    requiredTerms.every(t => agreedTermsIds.includes(t.termsId));

  const openTermsModal = e => {
    e.preventDefault();
    if (f.password !== passwordConfirm) return; // 비밀번호 확인 불일치면 약관창 열지 않음
    if (termsList.length > 0) {
      setTermsOpen(true);
    }
  };

  const submit = async () => {
    if (submitting || !allRequiredTermsChecked) return;

    setSubmitting(true);

    try {
      const payload = {
        ...f,
        email: `${emailId.trim()}@${domain}`, // 아이디@도메인 으로 합쳐 기존 API 로 전송
        termsAgreed: true,
        privacyAgreed: true,
        agreedTermsIds
      };
      const r = await run(() =>
        auth.signupWithServer(payload)
      );

      if (r.ok) {
        // 회원가입 성공 → JWT 저장 → React 세션 연결
        after(r.value);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (session) {
    return (
      <Navigate
        to={
          returnPath && !isAdmin
            ? returnPath
            : isAdmin
              ? '/admin'
              : '/dashboard'
        }
        replace
      />
    );
  }

  return (
    <>
    <AuthCard invite={hasInviteTarget}>
      <h1>함께 시작해 볼까요?</h1>

      <p className="muted">
        회원가입 후 누구나 모임을 만들 수 있어요.
      </p>

      <form onSubmit={openTermsModal}>
        <Input
          label="이름"
          name="name"
          required
          minLength={2}
          value={f.name}
          onChange={on('name')}
        />

        <div className="field">
          <label htmlFor="emailId">이메일</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              id="emailId"
              name="emailId"
              required
              pattern="[A-Za-z0-9._%+\-]+"
              title="@ 앞부분만 입력해 주세요"
              value={emailId}
              onChange={e => setEmailId(e.target.value)}
            />
            <span>@</span>
            <select
              name="emailDomain"
              aria-label="이메일 도메인"
              value={emailDomain}
              onChange={e => setEmailDomain(e.target.value)}
            >
              {EMAIL_DOMAINS.map(d => <option key={d} value={d}>{d}</option>)}
              <option value={CUSTOM_DOMAIN}>직접 입력</option>
            </select>
          </div>
          {isCustomDomain && (
            <input
              name="customDomain"
              aria-label="이메일 도메인 직접 입력"
              required
              placeholder="예: company.co.kr"
              pattern="[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}"
              title="도메인 형식으로 입력해 주세요 (예: company.co.kr)"
              value={customDomain}
              onChange={e => setCustomDomain(e.target.value)}
            />
          )}
        </div>

        <Input
          label="비밀번호 (8자 이상)"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={f.password}
          onChange={on('password')}
        />

        <Input
          label="비밀번호 확인"
          name="passwordConfirm"
          type="password"
          required
          autoComplete="new-password"
          value={passwordConfirm}
          onChange={e => setPasswordConfirm(e.target.value)}
          aria-invalid={pwMismatch || undefined}
          aria-describedby={pwMismatch ? 'passwordConfirm-mismatch' : undefined}
        />
        {pwMismatch && (
          <div
            id="passwordConfirm-mismatch"
            role="alert"
            style={{ marginTop: 4, color: '#e5484d', fontSize: 13, fontWeight: 600 }}
          >
            비밀번호가 일치하지 않아요.
          </div>
        )}

        <Input
          label="연락처"
          name="phone"
          type="tel"
          required
          placeholder="010-0000-0000"
          pattern="01[016789]-?\d{3,4}-?\d{4}"
          value={f.phone}
          onChange={on('phone')}
        />

        <RegionSelector
          mode="required"
          className="region-selector-grid region-selector-compact"
          sido={f.regionSido}
          sigungu={f.regionSigungu}
          dong={f.regionDong}
          disabled={submitting}
          onChange={({ sido, sigungu, dong }) =>
            setF(prev => ({
              ...prev,
              regionSido: sido,
              regionSigungu: sigungu,
              regionDong: dong
            }))
          }
        />

        {termsList.length === 0 && (
          <p className="terms-error-msg" role="alert">
            {termsError || '약관을 불러오는 중입니다.'}
          </p>
        )}

        <button
          className="btn primary"
          type="submit"
          disabled={submitting || termsList.length === 0}
        >
          {submitting ? '회원가입 중...' : '약관 동의하고 가입하기'}
        </button>
      </form>

      <div className="auth-link">
        이미 계정이 있나요?{' '}
        <Link
          className="toggle"
          to={'/login' + q}
        >
          로그인
        </Link>
      </div>
    </AuthCard>
    <TermsAgreementModal
      open={termsOpen}
      terms={termsList}
      agreedTermsIds={agreedTermsIds}
      onToggleTerm={toggleTerm}
      onToggleAll={checked =>
        setAgreedTermsIds(checked ? termsList.map(term => term.termsId) : [])
      }
      onClose={() => setTermsOpen(false)}
      onConfirm={submit}
      busy={submitting}
      confirmLabel="동의하고 가입하기"
    />
    </>
  );
}
