// tests/moava-server-tc.spec.js
const { test, expect } = require('@playwright/test');

const API_URL = process.env.API_URL || 'http://127.0.0.1:8080';
const MEMBER_EMAIL = process.env.MEMBER_EMAIL || '';
const MEMBER_PASSWORD = process.env.MEMBER_PASSWORD || '';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

let memberToken = '';
let adminToken = '';

test.describe('MOAVA 실제 서버 테스트 케이스', () => {
    // 사전 로그인 (토큰 확보)
    test.beforeAll(async ({ request }) => {
        if (MEMBER_EMAIL && MEMBER_PASSWORD) {
            const res = await request.post(`${API_URL}/api/auth/login`, {
                data: { email: MEMBER_EMAIL, password: MEMBER_PASSWORD },
            });
            if (res.ok()) {
                const body = await res.json();
                memberToken = body.accessToken || body.token || '';
            }
        }

        if (ADMIN_EMAIL && ADMIN_PASSWORD) {
            const res = await request.post(`${API_URL}/api/auth/admin/login`, {
                data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
            });
            if (res.ok()) {
                const body = await res.json();
                adminToken = body.accessToken || body.token || '';
            }
        }
    });

    // 1. 회원 / 인증 (김리원 시트)
    test('SIGNUP-003 | 이메일 형식 오류 가입 차단', async ({ request }) => {
        const res = await request.post(`${API_URL}/api/auth/signup`, {
            data: { email: 'test123', password: 'Password1!', name: '테스터' },
        });
        expect(res.status()).toBe(400);
    });

    // 2. 지역 계모임 매칭 (김종혁 시트)
    test('MATCH-01 | 공개 모집 모임 목록 초기 조회', async ({ request }) => {
        test.skip(!memberToken, 'BLOCK: 일반 회원 로그인 토큰 없음');
        const res = await request.get(`${API_URL}/api/groups`, {
            headers: { Authorization: `Bearer ${memberToken}` },
        });
        expect(res.status()).toBe(200);
    });

    test('MATCH-05 | 존재하지 않는 키워드 검색 시 0건 반환', async ({ request }) => {
        test.skip(!memberToken, 'BLOCK: 일반 회원 로그인 토큰 없음');
        const res = await request.get(`${API_URL}/api/groups?keyword=zzzz9999`, {
            headers: { Authorization: `Bearer ${memberToken}` },
        });
        expect(res.status()).toBe(200);
        const body = await res.json();
        const list = Array.isArray(body) ? body : (body.content || body.items || []);
        expect(list.length).toBe(0);
    });

    // 3. 금융 분석 (김예원 시트)
    test('FIN-05 | 금융 프로필 조회 API 정상 응답', async ({ request }) => {
        test.skip(!memberToken, 'BLOCK: 일반 회원 로그인 토큰 없음');
        const res = await request.get(`${API_URL}/api/v1/finance/profile`, {
            headers: { Authorization: `Bearer ${memberToken}` },
        });
        expect([200, 204]).toContain(res.status());
    });

    // 4. 오픈뱅킹 / 모의은행 (김종혁 시트)
    test('BANK-01 | 오픈뱅킹 화면 진입 및 초기 로딩', async ({ page }) => {
        const res = await page.goto('/openbanking');
        expect(res && res.status()).toBeLessThan(400);
    });

    // 5. 관리자 인증 및 권한 제어 (김종혁 시트)
    test('ADM-01 | 활성 관리자 로그인 성공', async () => {
        test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'BLOCK: 관리자 계정 환경변수 미설정');
        expect(adminToken).not.toBe('');
    });

    test('ADM-02 | 잘못된 관리자 비밀번호 로그인 차단', async ({ request }) => {
        const res = await request.post(`${API_URL}/api/auth/admin/login`, {
            data: { email: ADMIN_EMAIL || 'admin@moava.test', password: 'wrong-password-123' },
        });
        expect(res.status()).toBe(401);
    });

    test('ADM-03 | 일반 회원 토큰으로 관리자 대시보드 접근 차단', async ({ request }) => {
        test.skip(!memberToken, 'BLOCK: 일반 회원 로그인 토큰 없음');
        const res = await request.get(`${API_URL}/api/v1/admin/dashboard`, {
            headers: { Authorization: `Bearer ${memberToken}` },
        });
        expect(res.status()).toBe(403);
    });

    test('ADM-04 | 관리자 대시보드 통계 조회', async ({ request }) => {
        test.skip(!adminToken, 'BLOCK: 관리자 토큰 없음');
        const res = await request.get(`${API_URL}/api/v1/admin/dashboard`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(res.status()).toBe(200);
    });

    // 6. 미구현 / 수동 검증 필요 항목 (블락 처리 예시)
    test.skip('PROOF-01 | 납입 증빙 등록 (테스트 파일 및 ACTIVE 모임 ID 세팅 후 활성화)', async () => {
        // 모임 ID와 첨부 파일 준비 후 test.skip 해제
    });
});