# MOAVA 전체 테스트 코드 계획서

> 작성 기준: `develop` 99dec20 (2026-12-04) · 팀 테스트 케이스 시트 「신데렐라 테스트 케이스」
> 목적: 발표 전 남은 시간 안에 **"돈·권한·로그인이 깨지지 않는다"를 자동 테스트로 증명**하고, 시트의 수동 TC를 자동 테스트와 연결한다.
> 범위: 이 문서는 계획만 담는다. 테스트 코드 작성·소스 수정은 항목별로 Dean 승인 후 진행한다.

---

## 1. 현재 상태 요약

### 1-1. 백엔드 (Spring Boot 4.1 / MyBatis / Oracle)
| 항목 | 현황 |
|---|---|
| 테스트 파일 | 81개, `@Test` 약 636개 |
| 방식 | 전부 **JUnit5 + Mockito 단위 테스트** (`MockitoExtension` 108곳). 컨트롤러는 `MockMvcBuilders.standaloneSetup` 19곳 (예: `GroupQueryControllerTest`) |
| 없는 것 | `@SpringBootTest` / `@WebMvcTest` / `@MybatisTest` **0건**, `src/test/resources` 없음 → **SecurityConfig 필터 체인·JWT 필터·MyBatis XML 쿼리는 한 번도 자동 검증되지 않음** |
| 잘 덮인 영역 | 관리자(대시보드·제재·감사), 채팅, 금융/AI 폴백, 계좌·계좌변경, 납입증빙, 연체, 경고, 탈퇴/해산, 알림, 오픈뱅킹 Mock |
| 테스트 없는 핵심 영역 | **회원/인증** (`MemberController`, `SocialAuthController`, `AdminAuthController`, `JwtTokenProvider`, `JwtAuthenticationFilter`, `SecurityConfig`), **곗돈 지급** (`PayoutTransferService`/`Controller`, `PayoutOrderController`, `AiPayoutOrderController`), `PaymentStatusController`, `GroupCreateController`, `GroupJoinRequestController`, `KftcOAuthController` |

### 1-2. 프론트엔드 (React 19 / Vite 6 / Zustand)
- 테스트 도구·테스트 파일 **없음**. CI는 `npm run build`만 확인.

### 1-3. ML 서비스 (Python, Docker)
- `ml/tests/test_risk_factors.py` 1개, `pytest`는 `requirements-dev.txt`에 있음.
- CI는 `compileall`(문법 검사)만 하고 **pytest는 실행하지 않음**.

### 1-4. E2E
- 12/02 `moava-e2e/`(Playwright, SIGNUP·MATCH·FIN·BANK·ADM 9건 API 시나리오 + 시트용 summary reporter)가 추가됐다가 12/03 커밋(07cfd4e)에서 `node_modules`와 함께 삭제됨. 시트의 「코드 테스트 이력」 탭이 그 실행 결과 기록으로 보임.

### 1-5. 테스트 케이스 시트
- 담당자별 탭, 총 **약 568건** (SIGNUP·AUTH·MEM / GRP·JOIN·PRIV·ACCT·ACHG·TRANS / PROOF·APPR·REF·PAY·OVD·WARN / MATCH·MAP·OP·BANK·ADM·SUP / FIN·AI·MON·CHAT 등).
- 결과 칸 대부분이 **N/T 또는 Block** → 수동으로는 발표 전에 다 못 돈다. 자동화로 Block을 줄이는 것이 이 계획의 실질적 목표.

---

## 2. 테스트 피라미드와 우선순위

```
            ▲  E2E (Playwright)        : 데모 시나리오 3~5개만
           ▲▲  통합 (@WebMvcTest+Security, @MybatisTest) : 보안·돈·핵심 쿼리
        ▲▲▲▲▲  단위 (JUnit/Mockito, Vitest)  : 이미 636개 → 빈 곳만 메움
```

**원칙**
1. 새로 많이 쓰기보다 **이미 있는 단위 테스트 패턴을 복제**해 빈 영역(인증·지급)을 먼저 메운다.
2. "단위 테스트로는 절대 못 잡는 것" = **보안 설정, SQL** → 이 두 개만 통합 테스트로 추가한다.
3. 프론트·E2E는 발표 데모 경로만 최소로.

**우선순위 (위에서부터)**
| 순위 | 대상 | 이유 |
|---|---|---|
| P0 | 로그인·JWT·인가(권한) | 뚫리면 다른 테스트가 무의미. 현재 0건 |
| P0 | 곗돈 지급(payout transfer/order)·납입 상태 | 돈이 움직이는 경로인데 transfer 테스트 없음 |
| P1 | 모임 생성·가입 신청·모집 마감 컨트롤러 | 데모 메인 흐름 |
| P1 | MyBatis 핵심 쿼리 (모임 조회/검색, 납입, 지급 순서) | Oracle 문법·매핑 오류는 런타임에만 터짐 |
| P2 | 프론트 핵심 로직 (API client 토큰 처리, auth store, 금액 포맷) | 다중 세션 차단(07cfd4e) 같은 로직 회귀 방지 |
| P2 | ML pytest CI 연결 | 이미 있는 테스트를 돌리기만 하면 됨 |
| P3 | Playwright E2E 데모 시나리오 | 발표 리허설 자동화 |

---

## 3. 보안·돈 관련 테스트 (P0 상세)

### 3-1. 인증 (시트: SIGNUP·AUTH·ADM)
| 테스트 | 종류 | 검증 내용 | 시트 TC |
|---|---|---|---|
| `JwtTokenProviderTest` | 단위 | 발급/파싱, 만료 토큰, 서명 위조, role 클레임 | AUTH-* |
| `JwtAuthenticationFilterTest` | 단위 | 헤더 없음/Bearer 아님/위조 → 인증 없음, 정상 → SecurityContext 설정, **다중 세션 차단** 규칙 | AUTH-* |
| `MemberControllerTest` | 단위(MockMvc) | 가입 201, 이메일 형식 오류·중복 400/409, 로그인 실패 401, 비밀번호 응답 미노출 | SIGNUP-001~003, AUTH |
| `AdminAuthControllerTest` | 단위 | 활성 관리자 로그인, 잘못된 비번, 비활성 관리자 차단 | ADM-01~02 |

### 3-2. 인가 (SecurityConfig) — **유일하게 필터 체인을 실제로 태우는 테스트**
- `SecurityConfigAuthorizationTest` : `@WebMvcTest` + `@Import(SecurityConfig, JwtAuthenticationFilter)` + 서비스는 Mock.
- 표 형태(`@ParameterizedTest`)로 **URL × 역할 → 기대 상태코드** 매트릭스 검증:

| 요청 | 비로그인 | MEMBER | ADMIN |
|---|---|---|---|
| `GET /api/groups` | 401 | 200 | (설정대로) |
| `/api/admin/**` | 401 | **403** | 200 |
| 회원가입/로그인 (permitAll) | 200류 | — | — |
| 지급 실행·순서 변경 | 401 | 모임장만 200 / 일반 멤버 403 | — |

- 시트 ADM-03(일반 회원 토큰으로 관리자 대시보드 접근 차단) 을 이 테스트가 그대로 대체.
- **모임 내 권한**(모임장 vs 일반 멤버 vs 비멤버)은 URL 규칙이 아니라 서비스에서 판단하므로 각 서비스 단위 테스트에 "남의 모임 → 예외" 케이스를 필수로 넣는다 (기존 `ProceduresControllerAuthTest`, `FinanceMonthlyControllerAuthTest` 패턴 재사용).

### 3-3. 곗돈 지급 (시트: PAY·TRANS·ORD·OP)
| 테스트 | 검증 내용 |
|---|---|
| `PayoutTransferServiceTest` | 이번 차례 수령자에게만 지급, 잔액 부족 시 실패·롤백, **같은 회차 중복 지급 차단(멱등)**, 모임장 아닌 사용자 요청 거부, 원장(`GroupAccountLedgerService`) 기록 |
| `PayoutTransferControllerTest` | 정상 200, 예외 → `PayoutTransferExceptionHandler` 응답 형식 |
| `PayoutOrderController/AiPayoutOrderController` | 순서 확정 후 변경 차단, AI 추천 실패 시 폴백 |
| `PaymentStatusController` | 회차별 납입 상태 집계, 본인 모임만 조회 |

- 금액은 `BigDecimal`/원 단위 경계값(0원, 음수, 최대값) 케이스 포함.

---

## 4. 계층별 도구

| 계층 | 도구 | 비고 |
|---|---|---|
| 백엔드 단위 | JUnit5, Mockito, AssertJ, MockMvc standalone | 이미 사용 중. 추가 의존성 없음 |
| 백엔드 웹+보안 | `@WebMvcTest` + `spring-security-test` (`jwt()`/`with(user())` 또는 실제 토큰 발급) | pom에 `spring-boot-starter-security-test`, `webmvc-test` 이미 있음 |
| MyBatis 쿼리 | `@MybatisTest` + **Testcontainers Oracle Free** | pom에 `mybatis-spring-boot-starter-test` 있음. Testcontainers 의존성만 추가 필요. Oracle 컨테이너는 기동이 느리므로(수십 초~1분+) **별도 Maven 프로필/태그**로 분리해 기본 `mvn test`에서는 제외 |
| 외부 연동 | Mock 유지 (CODEF·KFTC·Solapi·Kakao·ES·ML) | 이미 Mock/Fake 구조가 있음. 실제 호출 테스트는 하지 않음 |
| 프론트 | **Vitest + React Testing Library + jsdom**, API는 MSW 또는 `vi.mock` | Vite 설정을 그대로 재사용 가능. 기존 `src/api/mock/db.js` 활용 검토 |
| ML | pytest | CI에 `pip install -r requirements-dev.txt && pytest`만 추가 |
| E2E | Playwright (선택) | 삭제된 `moava-e2e`를 `node_modules` 없이 복구. 로컬/수동 실행 전용 |

> 테스트 계정·비밀번호는 코드에 넣지 않는다. E2E는 기존처럼 `MEMBER_EMAIL` 등 **환경변수**로 받고, `.env`는 커밋하지 않는다.

---

## 5. 시트 TC ↔ 자동 테스트 매핑 규칙

1. **이름 규칙**: 자동 테스트의 `@DisplayName` 앞에 시트 TC ID를 붙인다.
   예) `@DisplayName("[ADM-03] 일반 회원 토큰으로 관리자 대시보드 접근 시 403")`
   프론트/Playwright도 동일: `test('MATCH-05 | 존재하지 않는 키워드 검색 시 0건', ...)`.
2. **매핑 기준**
   | 시트 TC 성격 | 자동화 위치 |
   |---|---|
   | 입력 검증·에러 메시지·상태코드 (예: SIGNUP-003, AUTH 실패) | 컨트롤러 단위 테스트 |
   | 권한 차단 (ADM-03, 남의 모임 접근) | SecurityConfig 매트릭스 / 서비스 권한 테스트 |
   | 계산·상태 전이 (PAY, OVD, WARN, OP-01 모집→ACTIVE) | 서비스 단위 테스트 |
   | 목록·검색·필터 결과 (MATCH, MAP) | `@MybatisTest` 또는 ES 클라이언트 Mock 테스트 |
   | 화면 표시·UX (THEME, UI, 버튼 노출) | 수동 유지 또는 Vitest 컴포넌트 테스트 |
   | 실제 은행/SMS/지도 연동 | **수동 유지** (자동화 대상 아님) |
3. **결과 반영**: 시트에 "자동화" 열(테스트 클래스명)을 하나 추가하고, 자동화된 TC는 CI 결과(Pass/Fail)를 기준으로 기록. 「코드 테스트 이력」 탭은 Playwright summary reporter를 복구해 계속 사용.
4. **목표치**: 발표 전 시트의 Block/N/T 중 **보안·돈 관련 TC(AUTH·ADM·PAY·TRANS·OP 일부)는 100% 자동화 또는 Pass 확인**.

---

## 6. CI 실행 방법

현재 `ci-develop.yml`: 백엔드 `./mvnw -B test` / 프론트 build / ML compileall.

| 변경 | 내용 |
|---|---|
| 백엔드 | 그대로 `./mvnw -B test` (단위 + `@WebMvcTest`). Testcontainers 쿼리 테스트는 `@Tag("db")`로 묶어 기본 제외, `workflow_dispatch` 또는 `ci-main`에서만 `-Pdb-test`로 실행 |
| 프론트 | `npm ci` → **`npm run test -- --run`** → `npm run build` |
| ML | `pip install -r requirements-dev.txt` → **`pytest`** (compileall은 유지) |
| E2E | CI 미포함. 발표 전 로컬에서 `npx playwright test`로 리허설 |
| 공통 | 실패 시 머지 금지는 develop 브랜치 보호 규칙으로 (팀 합의 필요) |

---

## 7. 단계별 일정 (발표 전 현실안)

| 단계 | 기간 | 할 일 | 완료 기준 |
|---|---|---|---|
| **Phase 0** | 0.5일 | 이 계획 합의, 시트에 "자동화" 열 추가, 기존 `mvn test` 전체 통과 확인 | 현재 636개 그린 |
| **Phase 1 (P0)** | 2일 | JWT·필터·회원/관리자 인증 단위 테스트, SecurityConfig 권한 매트릭스, Payout transfer/order 서비스·컨트롤러 테스트 | AUTH·ADM·PAY·TRANS 핵심 TC 자동화, CI 그린 |
| **Phase 2 (P1)** | 1.5일 | 모임 생성·가입 신청·모집 마감 컨트롤러 테스트, ML pytest CI 연결 | GRP·JOIN·OP-01 핵심 TC 자동화 |
| **Phase 3 (P2)** | 1일 | Vitest 세팅 + API client(토큰/다중 세션), auth store, 금액 포맷 테스트, CI에 프론트 테스트 추가 | 프론트 테스트 CI 실행 |
| **Phase 4 (선택)** | 1일 | Playwright 데모 시나리오 3~5개 복구(가입→로그인→모임 찾기→가입신청→관리자 차단), Testcontainers 쿼리 테스트 2~3개 | 발표 리허설 자동 실행 |

- 시간이 부족하면 **Phase 1만은 반드시** 끝내고, Phase 3·4는 발표 후로 미룬다.
- 각 Phase는 MOA 이슈 단위 브랜치 → PR → CI 그린 → 머지. 테스트 작성 중 발견한 버그는 테스트로 재현만 하고, 소스 수정은 별도 승인 후 진행.

---

## 8. 리스크와 대응
| 리스크 | 대응 |
|---|---|
| Oracle Testcontainers가 느리고 무거움 | 기본 빌드에서 분리(태그/프로필), 쿼리 테스트는 핵심 2~3개만 |
| `@WebMvcTest`가 다른 Bean 의존성 때문에 안 뜸 | 필요한 Bean만 `@MockitoBean`으로 주입, 그래도 막히면 해당 컨트롤러는 standalone 방식 유지 |
| 외부 API 키 필요 | 테스트에서는 전부 Mock. 실제 키는 CI에 넣지 않음 |
| 시트와 코드 불일치 | TC ID를 DisplayName에 박아 검색으로 역추적 |
