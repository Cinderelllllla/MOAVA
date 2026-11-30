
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
          onClick={() => {
            if (returnPath) sessionStorage.setItem('MOAVA_OAUTH_RETURN', returnPath);
            else sessionStorage.removeItem('MOAVA_OAUTH_RETURN');
          }}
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
          onClick={() => {
            if (returnPath) sessionStorage.setItem('MOAVA_OAUTH_RETURN', returnPath);
            else sessionStorage.removeItem('MOAVA_OAUTH_RETURN');
          }}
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
          onClick={() => {
            if (returnPath) sessionStorage.setItem('MOAVA_OAUTH_RETURN', returnPath);
            else sessionStorage.removeItem('MOAVA_OAUTH_RETURN');
          }}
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

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/social/terms')
      .then(res => (res.ok ? res.json() : []))
      .then(data => {
        if (alive && Array.isArray(data) && data.length > 0) {
          setTermsList(data);
        }
      })
      .catch(() => {});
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
  const allRequiredTermsChecked = termsList.length > 0
    ? requiredTerms.every(t => agreedTermsIds.includes(t.termsId))
    : (f.termsAgreed && f.privacyAgreed);

  const submit = async e => {
    e.preventDefault();

    if (submitting) return;

    if (!allRequiredTermsChecked) {
      return;
    }

    setSubmitting(true);

    try {
      const payload = termsList.length > 0
        ? { ...f, termsAgreed: true, privacyAgreed: true, agreedTermsIds }
        : f;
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
    <AuthCard invite={hasInviteTarget}>
      <h1>함께 시작해 볼까요?</h1>

      <p className="muted">
        회원가입 후 누구나 모임을 만들 수 있어요.
      </p>

      <form onSubmit={submit}>
        <Input
          label="이름"
          name="name"
          required
          minLength={2}
          value={f.name}
          onChange={on('name')}
        />

        <Input
          label="이메일"
          name="email"
          type="email"
          required
          value={f.email}
          onChange={on('email')}
        />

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

        {termsList.length > 0 ? (
          <>
            <label className="checkline">
              <input
                type="checkbox"
                checked={termsList.every(t => agreedTermsIds.includes(t.termsId))}
                onChange={e =>
                  setAgreedTermsIds(e.target.checked ? termsList.map(t => t.termsId) : [])
                }
              />
              <span>전체 약관에 동의합니다.</span>
            </label>
            {termsList.map(term => (
              <label key={term.termsId} className="checkline">
                <input
                  type="checkbox"
                  required={term.requiredYn === 'Y'}
                  checked={agreedTermsIds.includes(term.termsId)}
                  onChange={e => toggleTerm(term.termsId, e.target.checked)}
                />
                <span>
                  {term.title} ({term.requiredYn === 'Y' ? '필수' : '선택'})
                </span>
              </label>
            ))}
          </>
        ) : (
          <>
            <label className="checkline">
              <input
                type="checkbox"
                required
                checked={f.termsAgreed}
                onChange={e =>
                  setF(prev => ({
                    ...prev,
                    termsAgreed: e.target.checked
                  }))
                }
              />

              <span>
                서비스 이용약관에 동의합니다. (필수)
              </span>
            </label>

            <label className="checkline">
              <input
                type="checkbox"
                required
                checked={f.privacyAgreed}
                onChange={e =>
                  setF(prev => ({
                    ...prev,
                    privacyAgreed: e.target.checked
                  }))
                }
              />

              <span>
                개인정보 수집·이용에 동의합니다.
                (필수 · 연락처는 암호화 저장)
              </span>
            </label>
          </>
        )}

        <button
          className="btn primary"
          type="submit"
          disabled={submitting}
        >
          {submitting ? '회원가입 중...' : '회원가입'}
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
  );
}
