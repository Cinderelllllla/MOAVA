
/* F11~F19 F20 F28 F33 F36 — 모임 조회·생성·가입·운영 */

import * as D from './mock/db';
import { getAccessToken } from './auth';
import { apiFetch } from './client';
import { encodeRegionForServer, parseRegionFromServer } from '../common/regions';

const { db, save, fail } = D;

/* ---- Spring Boot 모임 생성 DTO 변환 ---- */

const PURPOSE_CODES = {
  '목돈 마련': 'SAVINGS',
  '재테크': 'INVEST',
  '친목': 'SOCIAL',
  '창업': 'STARTUP',
  '여행': 'TRAVEL'
};

const OVERDUE_POLICY_CODES = {
  '5일차 알림': 'ALERT_ONLY',
  '5일차 알림 + 채팅 제한·수령 후순위 검토': 'ALERT_RESTRICT'
};

function toGroupCreateRequest(f) {
  let regionSido = '';
  let regionSigungu = '';
  let regionDong = null;

  if (f.regionSido || f.regionSigungu || f.regionDong) {
    const encoded = encodeRegionForServer({
      sido: f.regionSido,
      sigungu: f.regionSigungu,
      dong: f.regionDong
    });
    regionSido = encoded.regionSido;
    regionSigungu = encoded.regionSigungu;
    regionDong = encoded.regionDong;
  } else {
    const region = String(f.region || '').trim().split(/\s+/);
    regionSido = region[0] || '';
    regionSigungu = region[1] || '';
    regionDong = region.slice(2).join(' ') || null;
  }

  return {
    title: f.title.trim(),
    purpose: PURPOSE_CODES[f.purpose] || f.purpose,
    regionSido,
    regionSigungu,
    regionDong,
    amount: Number(f.amount) * 10000,
    maxMembers: Number(f.max),
    months: Number(f.months),
    payDay: Number(f.payDay),
    assumedRate: Number(f.rate),
    visibility: f.visibility,
    rulesTitle: f.rulesTitle.trim(),
    rulesBody: f.rules.trim(),
    description: f.description.trim(),
    overduePolicy: OVERDUE_POLICY_CODES[f.overduePolicy] || f.overduePolicy,
    bankName: f.bank.trim(),
    accountNumber: String(f.accountNo || '').replace(/\D/g, '')
  };
}

/* ---- 조회 ---- */

// Oracle DB에서 로그인한 회원이 모임장인 계모임 조회
export async function fetchMyGroups() {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const data = await apiFetch('/api/groups/my');

  if (!Array.isArray(data)) {
    throw new Error('내 계모임을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }

  return data;
}

/** 초대 링크 토큰으로 모임 조회 (GET /api/v1/invites/{token}, 로그인 필요) */
export async function fetchInvite(token) {
  if (!token) throw new Error('초대 주소가 올바르지 않아요.');
  try {
    return await apiFetch(`/api/v1/invites/${encodeURIComponent(token)}`);
  } catch (e) {
    if (e.status === 404) throw new Error('유효하지 않거나 만료된 초대 링크예요.');
    throw e;
  }
}

/** 서버 모임 상태 코드(GYE_GROUP.STATUS) → 화면 문구 */
export const GROUP_STATUS_LABEL = { RECRUITING: '모집 중', ACTIVE: '운영 중', DISSOLVE_PENDING: '해산 검토 중', DISSOLVED: '해산 완료' };
// 모집 상태 표시
// 정원에 도달한 경우 DB 상태 변경 없이 모집 종료로 표시
export const groupStatusLabel = (s, currentMembers, maxMembers) => {
  if (
    s === 'RECRUITING' &&
    Number.isInteger(currentMembers) &&
    Number.isInteger(maxMembers) &&
    maxMembers > 0 &&
    currentMembers >= maxMembers
  ) {
    return '모집 종료';
  }

  return GROUP_STATUS_LABEL[s] || '확인 중';
};
/** 모임 상태 칩 색 클래스 (MOA-105): 모집 중 초록 · 모집 종료 청록 · 운영 중 파랑 · 해산 검토 중 빨강 · 해산 완료 회색 */
export const groupStatusClass = (s, currentMembers, maxMembers) => {
  if (groupStatusLabel(s, currentMembers, maxMembers) === '모집 종료') return 'st-full';
  return { RECRUITING: 'st-recruiting', ACTIVE: 'st-active', DISSOLVE_PENDING: 'st-dissolving', DISSOLVED: 'st-dissolved' }[s] || '';
};
/** 서버 모임 목적 코드(GYE_GROUP.PURPOSE) → 화면 문구 */
export const PURPOSE_LABEL = { SAVINGS: '목돈 마련', INVEST: '재테크', SOCIAL: '친목', STARTUP: '창업', TRAVEL: '여행' };
export const purposeLabel = p => PURPOSE_LABEL[p] || p || '-';

/** 서버 공개 모임 DTO(PublicGroupResponse) → 화면(Groups / KakaoGroupMap / GroupCard / GroupInfo) 형식 변환 */
export function mapPublicGroup(dto) {
  const maxMembers = Number(dto.maxMembers || 0);
  const currentMembers = Number(dto.currentMembers ?? 1);
  const amountKrw = Number(dto.amount || 0);
  const rawSido = String(dto.regionSido || '').trim();
  const rawSigungu = String(dto.regionSigungu || '').trim();
  const rawDong = String(dto.regionDong || '').trim();
  const parsedRegion = parseRegionFromServer(rawSido, rawSigungu, rawDong);
  const regionSido = parsedRegion.sido || rawSido;
  const regionSigungu = parsedRegion.sigungu || rawSigungu;
  const regionDong = parsedRegion.dong || rawDong;
  const lat = dto.lat != null && dto.lat !== '' && Number.isFinite(Number(dto.lat)) ? Number(dto.lat) : null;
  const lng = dto.lng != null && dto.lng !== '' && Number.isFinite(Number(dto.lng)) ? Number(dto.lng) : null;

  return {
    id: dto.groupId,
    groupId: dto.groupId,
    title: dto.title || '',
    ownerId: dto.ownerId,
    ownerName: dto.ownerName || '회원',
    statusCode: dto.status || 'RECRUITING',
    status: groupStatusLabel(dto.status, currentMembers, maxMembers),
    purposeCode: dto.purpose || '',
    purpose: purposeLabel(dto.purpose),
    regionSido,
    regionSigungu,
    regionDong,
    region: parsedRegion.displayLabel || [regionSido, regionSigungu, regionDong].filter(Boolean).join(' '),
    lat,
    lng,
    amountKrw,
    amount: amountKrw / 10000,
    max: maxMembers,
    maxMembers,
    currentMembers,
    months: Number(dto.months || 0),
    payDay: Number(dto.payDay || 0),
    rate: Number(dto.assumedRate ?? 0),
    visibility: dto.visibility || 'PUBLIC',
    description: dto.description || '',
    rulesTitle: dto.rulesTitle || '운영 규칙',
    rules: dto.rulesBody || '',
    rulesBody: dto.rulesBody || '',
    orderConfirmed: Boolean(dto.orderConfirmed),
    role: dto.role || 'NONE',
    source: 'SERVER'
  };
}

/** 공개 모임 목록·지도 조회 (GET /api/groups?region=&purpose=&q=) */
export async function fetchPublicGroups({ region, purpose, q } = {}) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const params = new URLSearchParams();

  const normalizedRegion = String(region || '').trim();
  if (normalizedRegion && normalizedRegion !== '전체') {
    params.set('region', normalizedRegion);
  }

  const normalizedPurpose = String(purpose || '').trim();
  if (normalizedPurpose && normalizedPurpose !== '전체') {
    params.set('purpose', PURPOSE_CODES[normalizedPurpose] || normalizedPurpose);
  }

  const normalizedQuery = String(q || '').trim();
  if (normalizedQuery) {
    params.set('q', normalizedQuery);
  }

  const qs = params.toString();
  const data = await apiFetch(qs ? `/api/groups?${qs}` : '/api/groups');

  if (!Array.isArray(data)) {
    throw new Error('공개 모임 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }

  return data.map(mapPublicGroup);
}

/** F11 추천액·회원 활동 지역 기반 계모임 추천 조회 (GET /api/groups/recommendations) */
export async function fetchRecommendedGroups({ amountManwon, regionSido, regionSigungu } = {}) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const params = new URLSearchParams();
  if (amountManwon != null && Number.isFinite(Number(amountManwon)) && Number(amountManwon) >= 0) {
    params.set('amount', String(Math.round(Number(amountManwon) * 10000)));
  }
  const cleanSido = String(regionSido || '').trim();
  if (cleanSido && cleanSido !== '전체') {
    params.set('regionSido', cleanSido);
  }
  const cleanSigungu = String(regionSigungu || '').trim();
  if (cleanSigungu && cleanSigungu !== '전체') {
    params.set('regionSigungu', cleanSigungu);
  }

  const qs = params.toString();
  const data = await apiFetch(qs ? `/api/groups/recommendations?${qs}` : '/api/groups/recommendations');

  const items = Array.isArray(data?.items)
    ? data.items.map((item) => ({
        ...mapPublicGroup(item),
        healthScore: Number.isFinite(Number(item.healthScore)) ? Number(item.healthScore) : null,
        amountDiffKrw: Number.isFinite(Number(item.amountDiff)) ? Number(item.amountDiff) : 0,
        amountDiff: Number.isFinite(Number(item.amountDiff)) ? Number(item.amountDiff) / 10000 : 0,
      }))
    : [];

  const parsedRegion = parseRegionFromServer(data?.regionSido, data?.regionSigungu, data?.regionDong);
  return {
    recommendedAmountKrw: Number(data?.recommendedAmount || 0),
    recommendedAmount: Number(data?.recommendedAmount || 0) / 10000,
    maxAmountKrw: Number(data?.maxAmount || 0),
    maxAmount: Number(data?.maxAmount || 0) / 10000,
    regionSido: parsedRegion.sido || data?.regionSido || '',
    regionSigungu: parsedRegion.sigungu || data?.regionSigungu || '',
    regionDong: parsedRegion.dong || data?.regionDong || '',
    regionLabel: parsedRegion.displayLabel || [data?.regionSido, data?.regionSigungu, data?.regionDong].filter(Boolean).join(' '),
    matchedScope: data?.matchedScope || 'NONE',
    expandedToSido: Boolean(data?.expandedToSido),
    items,
  };
}

/* ---- 생성 (F15 F19) : Spring Boot API ---- */

export async function createGroup(f) {
  const amount = Number(f.amount);
  const payDay = Number(f.payDay);
  const max = Number(f.max);
  const months = Number(f.months);

  // 1. 필수 입력값 검증
  if (
      !f.title?.trim() ||
      !f.rules?.trim() ||
      !f.description?.trim() ||
      !f.rulesTitle?.trim()
  ) {
    fail('모임 필수 정보를 입력해 주세요.');
  }

  // 2. 월 납입액 검증 (최소 1만 원 · 1만 원 단위)
  if (
      !Number.isInteger(amount) ||
      amount < 1
  ) {
    fail('월 납입액은 1만 원 이상, 1만 원 단위로 입력해 주세요.');
  }

  // 3. 납입일 검증
  if (
      !Number.isInteger(payDay) ||
      payDay < 1 ||
      payDay > 28
  ) {
    fail('납입일은 1~28일 사이여야 합니다.');
  }

  // 4. 인원 검증
  if (
      !Number.isInteger(max) ||
      max < 2 ||
      max > 30
  ) {
    fail('인원은 2~30명입니다.');
  }

  // 5. 기간 검증
  if (
      !Number.isInteger(months) ||
      months < 2 ||
      months > 36
  ) {
    fail('기간은 2~36개월입니다.');
  }

  // 6. 모임 계좌 검증
  const accountNo = String(f.accountNo || '').replace(/\D/g, '');

  if (!f.bank?.trim() || accountNo.length < 8) {
    fail('모임 계좌를 확인해 주세요.');
  }

  // 7. Spring Boot DTO 변환
  const payload = toGroupCreateRequest(f);

  if (!payload.regionSido || !payload.regionSigungu || ('regionDong' in f && !payload.regionDong)) {
    fail('지역을 시/도, 시/군/구, 읍/면/동까지 선택해 주세요.');
  }

  // 8. 서버에 생성 요청 (오류는 apiFetch 가 사용자용 문장으로 바꿔 준다)
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const result = await apiFetch('/api/groups', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  // 9. 서버 응답을 프론트엔드 형식으로 변환
  if (result?.groupId == null) {
    throw new Error(
        '모임이 만들어졌는지 확인하지 못했어요. 내 계모임에서 확인해 주세요.'
    );
  }

  return {
    ...result,
    id: result.groupId
  };
}


/*
 * 아래 가입·운영 함수들은 기존 GitHub Mock DB 로직을 복구한 것.
 * 아직 Spring Boot API와 연결된 구현은 아님.
 */

/* ---- 가입 (F16 F18 F20) ---- */

// F16 - 기존 가입 및 탈퇴 이력 확인
function hasMembershipHistory(g, memberId) {
  const key = String(memberId);

  return (
    String(g.ownerId) === key ||

    (g.members ?? []).some(
      id => String(id) === key
    ) ||

    (g.joinRequests ?? []).some(
      r => String(r.userId) === key &&
           r.status === '승인'
    ) ||

    (g.withdrawals ?? []).some(
      w => String(w.userId) === key &&
           w.status === '완료'
    ) ||

    (g.formerMemberIds ?? []).some(
      id => String(id) === key
    )
  );
}

export async function joinRequest(id) {
  const g = D.group(id);

  if (!g) fail('모임을 찾을 수 없어요.');

  if (D.sanctioned(D.me())) {
    fail('플랫폼 가입 제한 상태입니다. 관리자에게 문의하세요.');
  }

  if (
    g.status !== '모집 중' ||
    g.started ||
    g.dissolution ||
    g.members.length >= g.max
  ) {
    fail('가입이 마감된 모임입니다.');
  }

  // F16 - 기존 가입 및 탈퇴 이력이 있으면 재가입 불가
  if (hasMembershipHistory(g, D.me())) {
    fail('이미 참여 중이거나 탈퇴 이력이 있는 모임입니다.');
  }

  if (
    g.joinRequests.some(
      x => x.userId === D.me() && x.status === '대기'
    )
  ) {
    fail('이미 신청했어요.');
  }

  if (g.visibility === 'PRIVATE') {
    const d = D.ensureJoinCode(g);
    const key = String(D.me());

    if ((d.attempts[key]?.count ?? 0) >= 3) {
      fail(
        '인증에 3회 실패했습니다. 모임장에게 인증코드 재발급을 요청해 주세요.'
      );
    }

    if (!d.verified[key]) {
      fail(
        '비공개 모임은 초대 링크와 인증코드로만 가입 신청할 수 있어요.'
      );
    }
  }

  g.joinRequests.push({
    id: D.uid(),
    userId: D.me(),
    status: '대기',
    codeVerified: g.visibility === 'PRIVATE'
  });

  D.notice(
    g.ownerId,
    '가입 검토 필요',
    `${g.title}에 가입 신청이 접수되었습니다.`
  );

  D.audit(
    '가입 신청',
    g.id,
    `${D.currentUser().name} 신청`
  );

  save();
}

/* ---- 수령 완료 (F28) ---- */

/* ---- 공개 전환 · 초대 (F18) ---- */

/* ---- 모임 계좌 변경 (F33) ---- */

/* ---- 승계 (F36) ---- */

/* ---- 규칙 · 경고 · 해산 (F24 F25 F31) ---- */

/* F31 운영 규칙 — 서버 연동 (MOA-76)
   GET /api/v1/groups/{groupId}/rules → { groupId, rulesTitle, rulesBody, leader, groupStatus }
   PUT /api/v1/groups/{groupId}/rules  { rulesTitle, rulesBody } → 같은 모양 (저장 후 규칙)
   오류는 apiFetch 가 서버의 한국어 문장(error.message)으로 throw 한다. */

/** 운영 규칙 제목 최대 바이트 (GYE_GROUP.RULES_TITLE VARCHAR2(100), 한글 1자 = 3바이트) */
export const RULES_TITLE_MAX_BYTES = 100;

/** UTF-8 바이트 수 (서버와 같은 기준으로 앞뒤 공백 제외) */
export const utf8Bytes = text => new TextEncoder().encode(String(text ?? '').trim()).length;

export async function fetchRules(groupId) {
  return apiFetch(`/api/v1/groups/${encodeURIComponent(groupId)}/rules`);
}

export async function updateRules(groupId, { rulesTitle, rulesBody }) {
  return apiFetch(`/api/v1/groups/${encodeURIComponent(groupId)}/rules`, {
    method: 'PUT',
    body: JSON.stringify({ rulesTitle, rulesBody }),
  });
}

/** F30 모임장 경고 — POST /api/v1/groups/{groupId}/members/{memberId}/warnings {reason} */
export async function warnMember(groupId, memberId, reason) {
  return apiFetch(`/api/v1/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}/warnings`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/** F30 강제 탈퇴 (경고 2회 회원만) — POST /api/v1/groups/{groupId}/members/{memberId}/expulsion {reason} */
export async function expelMember(groupId, memberId, reason) {
  return apiFetch(`/api/v1/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}/expulsion`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/** F30 나의 누적 경고 — GET /api/v1/groups/{groupId}/warnings/me */
export async function fetchMyWarnings(groupId) {
  return apiFetch(`/api/v1/groups/${encodeURIComponent(groupId)}/warnings/me`);
}

/* ==================================================
   F18 — 비공개 모임 인증코드 발급 및 검증 (Spring Boot)
   ================================================== */

/**
 * 모임장 전용
 * POST /api/groups/{groupId}/join-code
 *
 * 호출할 때마다 새 인증코드가 발급되므로
 * 사용자가 버튼을 클릭했을 때만 호출한다.
 */
export async function issueJoinCode(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  if (!Number.isSafeInteger(Number(groupId)) || Number(groupId) <= 0) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  return apiFetch(`/api/groups/${groupId}/join-code`, {
    method: 'POST'
  });
}


/**
 * [F18 추가] 비공개 모임 초대 링크 토큰 조회
 *
 * 모임장 전용
 * GET /api/groups/{groupId}/invite
 *
 * 서버에서 기존 초대 토큰을 조회한다.
 * 인증코드를 새로 발급하거나 변경하지 않는다.
 */
export async function fetchInviteLink(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  if (
    !Number.isSafeInteger(Number(groupId)) ||
    Number(groupId) <= 0
  ) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  return apiFetch(`/api/groups/${groupId}/invite`, {
    method: 'GET'
  });
}


/**
 * 참여 회원 전용
 * POST /api/groups/{groupId}/join-code/verify
 *
 * 인증 성공: VERIFIED / ALREADY_VERIFIED
 * 인증 실패: INVALID_CODE / LOCKED 등
 */
export async function verifyJoinCode(groupId, joinCode) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  if (!Number.isSafeInteger(Number(groupId)) || Number(groupId) <= 0) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  const code = String(joinCode ?? '').trim();

  if (!/^\d{6}$/.test(code)) {
    throw new Error('6자리 숫자 인증코드를 입력해 주세요.');
  }

  return apiFetch(`/api/groups/${groupId}/join-code/verify`, {
    method: 'POST',
    body: JSON.stringify({ joinCode: code })
  });
}


/**
 * F18 - 현재 회원의 비공개 모임 인증 상태 조회
 *
 * GET /api/groups/{groupId}/join-code/verification-state
 */
export async function fetchJoinCodeVerificationState(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = Number(groupId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  return apiFetch(
    `/api/groups/${id}/join-code/verification-state`,
    { method: 'GET' }
  );
}


/* ==================================================
   F16 — 모임 가입 신청 (Spring Boot)
   ================================================== */

/**
 * POST /api/groups/{groupId}/join-requests
 *
 * 비공개 초대 가입: INVITE
 * 공개 모임 검색 가입: SEARCH
 *
 * 가입 신청 성공 시 PENDING 반환
 */
export async function requestJoinGroup(groupId, via = 'INVITE') {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = Number(groupId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  if (!['INVITE', 'SEARCH'].includes(via)) {
    throw new Error('올바르지 않은 가입 경로입니다.');
  }

  return apiFetch(`/api/groups/${id}/join-requests`, {
    method: 'POST',
    body: JSON.stringify({ via })
  });
}


/* ==================================================
   F16 — 모임장 가입 신청 관리 (Spring Boot)
   ================================================== */

// 모임 ID 유효성 검사
function validateGroupId(groupId) {
  const id = Number(groupId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('올바르지 않은 모임 ID입니다.');
  }

  return id;
}

// 가입 신청 ID 유효성 검사
function validateRequestId(requestId) {
  const id = Number(requestId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('올바르지 않은 가입 신청 ID입니다.');
  }

  return id;
}


/**
 * F16: 모임장 전용 참여 회원 목록 조회
 * GET /api/groups/{groupId}/members
 */
export async function fetchGroupMembers(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);

  const result = await apiFetch(
    `/api/groups/${id}/members`
  );

  if (!Array.isArray(result)) {
    throw new Error(
      '참여 회원 목록 응답 형식이 올바르지 않아요.'
    );
  }

  return result;
}


/**
 * 모임장 전용: 가입 신청 목록 조회
 *
 * GET /api/groups/{groupId}/join-requests
 *
 * 반환:
 * [
 *   {
 *     joinRequestId: 4,
 *     groupId: 13,
 *     memberId: 12,
 *     via: 'INVITE',
 *     status: 'PENDING',
 *     createdAt: '2026-11-23T00:29:15'
 *   }
 * ]
 */
export async function fetchJoinRequests(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);

  const result = await apiFetch(
    `/api/groups/${id}/join-requests`
  );

  // 서버에서 배열로 반환
  if (Array.isArray(result)) {
    return result;
  }

  // 신청이 한 건이고 객체로 반환된 경우
  if (
    result &&
    typeof result === 'object' &&
    Number.isSafeInteger(Number(result.joinRequestId)) &&
    Number(result.joinRequestId) > 0
  ) {
    return [result];
  }

  // 빈 응답
  if (result == null) {
    return [];
  }

  throw new Error(
    '가입 신청 목록 응답 형식이 올바르지 않아요.'
  );
}

/**
 * 모임장 전용: 가입 신청 승인
 *
 * PATCH /api/groups/{groupId}/join-requests/{requestId}/approve
 */
export async function approveJoinRequest(groupId, requestId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);
  const rid = validateRequestId(requestId);

  return apiFetch(
    `/api/groups/${id}/join-requests/${rid}/approve`,
    {
      method: 'PATCH'
    }
  );
}

/**
 * 모임장 전용: 가입 신청 거절
 *
 * PATCH /api/groups/{groupId}/join-requests/{requestId}/reject
 */
export async function rejectJoinRequest(groupId, requestId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);
  const rid = validateRequestId(requestId);

  return apiFetch(
    `/api/groups/${id}/join-requests/${rid}/reject`,
    {
      method: 'PATCH'
    }
  );
}

/**
 * 내가 가입 신청한 모임 (승인 대기 중) — 모임 홈 '가입 신청한 모임' 탭 (MOA-105)
 * GET /api/v1/groups/join-requests/me → [{requestId, groupId, title, status, purpose, region*, amount(원), maxMembers,
 *   currentMembers, months, payDay, visibility, description, requestedAt}]
 */
export async function fetchMyJoinRequests() {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }
  const data = await apiFetch('/api/v1/groups/join-requests/me');
  return Array.isArray(data) ? data : [];
}

/** 내 승인 대기 가입 신청 취소 (MOA-105) — DELETE /api/v1/groups/join-requests/me/{requestId} */
export async function cancelMyJoinRequest(requestId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }
  const id = Number(requestId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('올바르지 않은 신청 번호예요.');
  }
  return apiFetch(`/api/v1/groups/join-requests/me/${id}`, { method: 'DELETE' });
}

/**
 * 모임장 전용: 모집 중 정원(최대 인원) 수정 (MOA-105)
 * PATCH /api/v1/groups/{groupId}/max-members  body {maxMembers}  → {groupId, maxMembers, currentMembers}
 * 2~30명, 지금 참여 인원보다 적게는 못 줄임 (서버가 검사)
 */
export async function updateMaxMembers(groupId, maxMembers) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }
  const id = validateGroupId(groupId);
  return apiFetch(`/api/v1/groups/${id}/max-members`, {
    method: 'PATCH',
    body: JSON.stringify({ maxMembers: Number(maxMembers) }),
  });
}

/**
 * 모임장 전용: 모집 마감 및 운영 시작 (정원의 절반 이상 충족 시)
 *
 * POST /api/groups/{groupId}/close-recruitment
 */
export async function closeGroupRecruitment(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);

  return apiFetch(
    `/api/groups/${id}/close-recruitment`,
    {
      method: 'POST'
    }
  );
}

// 모집 중 모임에서 회원이 바로 나가기 (정산 없음, 나중에 다시 가입 신청 가능)
export async function leaveRecruitingGroup(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);

  return apiFetch(
    `/api/groups/${id}/leave`,
    {
      method: 'POST'
    }
  );
}

// 모임장이 모집 중 모임을 취소 (모임은 '해산 완료한 모임'으로 옮겨짐)
export async function cancelGroupRecruitment(groupId) {
  if (!getAccessToken()) {
    throw new Error('로그인이 필요해요.');
  }

  const id = validateGroupId(groupId);

  return apiFetch(
    `/api/groups/${id}/cancel-recruitment`,
    {
      method: 'POST'
    }
  );
}
