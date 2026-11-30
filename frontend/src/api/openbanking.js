/* 오픈뱅킹(모의 원장) + CODEF 실계좌인증 API 래퍼
   - CODEF 컨트롤러: /api/openbanking/codef/**
   - 모의은행 컨트롤러: /api/openbanking/accounts/** */
import { apiFetch } from './client';

const CODEF_BASE = '/api/openbanking/codef';
const ACCOUNTS_BASE = '/api/openbanking/accounts';

// ==================== 1. CODEF 실계좌인증 API ====================

export async function fetchSupportedBanks() {
  return apiFetch(`${CODEF_BASE}/banks`, { method: 'GET', cache: 'no-store' });
}

export async function disconnectBank(organization) {
  return apiFetch(`${CODEF_BASE}/connections/${encodeURIComponent(organization)}`, {
    method: 'DELETE',
    cache: 'no-store',
  });
}

// ==================== 2. 모의은행(KFTC 가상 원장) API ====================

export async function fetchOverview() {
  return apiFetch(`${ACCOUNTS_BASE}/overview`, { method: 'GET', cache: 'no-store' });
}

export async function syncFromCodef(payload) {
  return apiFetch(`${ACCOUNTS_BASE}/sync`, {
    method: 'POST',
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
}

export async function fetchAccountBalance(fintechUseNum) {
  return apiFetch(`${ACCOUNTS_BASE}/${encodeURIComponent(fintechUseNum)}/balance`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export async function fetchAccountTransactions(fintechUseNum, params = {}) {
  const qs = new URLSearchParams();
  if (params.inquiryType) qs.set('inquiryType', params.inquiryType);
  if (params.fromDate) qs.set('fromDate', params.fromDate);
  if (params.toDate) qs.set('toDate', params.toDate);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch(`${ACCOUNTS_BASE}/${encodeURIComponent(fintechUseNum)}/transactions${suffix}`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export async function updateLeaderFlag(fintechUseNum, leader) {
  return apiFetch(`${ACCOUNTS_BASE}/${encodeURIComponent(fintechUseNum)}/leader`, {
    method: 'PATCH',
    body: JSON.stringify({ leader: Boolean(leader) }),
    cache: 'no-store',
  });
}

export async function depositDemoFunds(fintechUseNum, payload) {
  return apiFetch(`${ACCOUNTS_BASE}/${encodeURIComponent(fintechUseNum)}/deposit-demo`, {
    method: 'POST',
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
}

export async function transferToLeader(payload) {
  return apiFetch(`${ACCOUNTS_BASE}/transfer`, {
    method: 'POST',
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
}

// ==================== 3. 간편 은행 연결 · 가상은행 1원 인증(4자리) API ====================

export async function startQuickConnect(payload) {
  return apiFetch(`${ACCOUNTS_BASE}/quick-connect/start`, {
    method: 'POST',
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
}

export async function fetchQuickConnectSession(sessionToken) {
  return apiFetch(`${ACCOUNTS_BASE}/quick-connect/${encodeURIComponent(sessionToken)}`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export async function resendQuickConnectCode(sessionToken) {
  return apiFetch(`${ACCOUNTS_BASE}/quick-connect/${encodeURIComponent(sessionToken)}/resend`, {
    method: 'POST',
    cache: 'no-store',
  });
}

export async function verifyQuickConnect(sessionToken, payload) {
  return apiFetch(`${ACCOUNTS_BASE}/quick-connect/${encodeURIComponent(sessionToken)}/verify`, {
    method: 'POST',
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
}
