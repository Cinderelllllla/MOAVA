# 🏦 MOAVA : AI 기반 지역 계모임 운영 솔루션

> **"고객의 수입·지출 데이터 분석 기반의 안전한 지역 계모임 관리 및 AI 납입 위험 감지 플랫폼"**

기존 사적 계모임의 '곗돈 먹튀'와 '불투명한 정산 분쟁' 문제를 해결하기 위해, 사용자의 재무 정보를 분석해
적정 납입액을 추천하고 AI 연체 위험도와 다자간 동의 절차로 투명한 계모임 운영을 돕는 핀테크 서비스입니다.

> ⚠️ 교육용 프로젝트입니다. AI 모델은 합성(가상) 신용 데이터로 학습했으며 실제 신용평가가 아니고,
> 이체·계좌 기능은 실제 금융망이 아닌 **모의 은행(Mock 오픈뱅킹)** 위에서 동작합니다.

---

## 프로젝트 개요
* **팀명:** 신데렐라 (4조)
* **프로젝트명:** MOAVA (모아바)
* **주요 목표:**
    1. AI 연체 위험도 분석을 통한 **위험 사전 감지 및 적정 납입액 추천**
    2. 시스템 차원의 **'전원 동의' 워크플로우**(수령 순서·중도 탈퇴·계좌 변경 등)를 통한 운영 투명성 확보
    3. 위치 기반(Kakao Map) 지역 계모임 탐색과 Elasticsearch 검색으로 내게 맞는 모임 매칭
    4. 개인정보 암호화·감사 로그·권한 분리 등 보안과 규정을 지키는 서비스 설계

---

## 팀원 구성 및 역할

<table>
  <tr>
    <td align="center" width="16%"><img src="/docs/images/members/parkian.png" width="100" alt="박이안"></td>
    <td align="center" width="16%"><img src="/docs/images/members/kimjonghyeok.png" width="100" alt="김종혁"></td>
    <td align="center" width="16%"><img src="/docs/images/members/kimriwon.png" width="100" alt="김리원"></td>
    <td align="center" width="16%"><img src="/docs/images/members/joseohyeon.png" width="100" alt="조서현"></td>
    <td align="center" width="16%"><img src="/docs/images/members/parkgitae.png" width="100" alt="박기태"></td>
    <td align="center" width="16%"><img src="/docs/images/members/kimyewon.png" width="100" alt="김예원"></td>
  </tr>
  <tr>
    <td align="center"><b>박이안</b></td>
    <td align="center"><b>김종혁</b></td>
    <td align="center"><b>김리원</b></td>
    <td align="center"><b>조서현</b></td>
    <td align="center"><b>박기태</b></td>
    <td align="center"><b>김예원</b></td>
  </tr>
  <tr>
    <td align="center"><code>조장</code></td>
    <td align="center"><code>형상 관리</code></td>
    <td align="center"><code>DB 관리</code></td>
    <td align="center"><code>이슈 관리</code></td>
    <td align="center"><code>문서 관리</code></td>
    <td align="center"><code>일정 관리</code></td>
  </tr>
  <tr>
    <td align="center"><a href="https://github.com/seoyeonbag45-spec">@seoyeonbag45-spec</a></td>
    <td align="center"><a href="https://github.com/Jonyk101">@Jonyk101</a></td>
    <td align="center"><a href="https://github.com/amsnlrw-maker">@amsnlrw-maker</a></td>
    <td align="center"><a href="https://github.com/ongshu8027-svg">@ongshu8027-svg</a></td>
    <td align="center"><a href="https://github.com/theeverchosun">@theeverchosun</a></td>
    <td align="center"><a href="https://github.com/yennie14">@yennie14</a></td>
  </tr>
  <tr>
    <td align="center"><sub>프로젝트 총괄<br>요구사항 정의<br>기획 리드</sub></td>
    <td align="center"><sub>브랜치/PR 전략<br>CI/CD 인프라<br>배포 관리</sub></td>
    <td align="center"><sub>ERD 설계<br>테이블 정의<br>DDL/DML 구축</sub></td>
    <td align="center"><sub>Jira 티켓 관리<br>통합 테스트 리드<br>트러블슈팅 추적</sub></td>
    <td align="center"><sub>Notion 아카이빙<br>회의록 작성<br>산출물 취합</sub></td>
    <td align="center"><sub>WBS 작성<br>스프린트 진척 관리<br>마감일 트래킹</sub></td>
  </tr>
</table>

---

## 기술 스택 (Tech Stack)

### Frontend
* **Core:** React 19, React Router 7, Vite 6, JavaScript (CSR)
* **State / HTTP:** Zustand 5, Axios
* **Style:** 직접 작성한 CSS + Tailwind CSS 4 (레이아웃 보조)
* **Library:** Kakao Maps JavaScript SDK (모임 지도), `@stomp/stompjs` 7 (채팅 웹소켓 클라이언트)

### Backend
* **Core:** Spring Boot 4.1.0 (Java 17, Maven)
* **Security & Auth:** Spring Security, JWT (jjwt 0.12.6), BCrypt, 소셜 로그인 (카카오·네이버·구글 OAuth 2.0)
* **Data:** MyBatis (mybatis-spring-boot-starter 4.0.1), Oracle JDBC (ojdbc17)
* **Features:** WebSocket/STOMP (`/ws`, 모임 채팅), `@Scheduled` (KOSIS 통계 월간 갱신·가입 신청 만료·연체 감지·알림 정리·탈퇴 회원 파기), `@Async` (SMS 발송·검색 색인 동기화)
* **보안:** 계좌번호·예금주 AES 암호화 + HMAC 해시, 감사 로그(AUDIT_LOG)

### AI / Data
* **Core:** Python 3.11, FastAPI, Uvicorn (모델 서빙, Docker 컨테이너)
* **ML/Data:** scikit-learn 1.9.1 (`HistGradientBoostingClassifier`), Pandas, NumPy, joblib
* **모델:** 189개 신용 지표 모델 + 자가 응답 4문항 모델 (합성 신용 데이터 155,746명 학습)

### Database & Search
* **RDBMS:** Oracle DB (MyBatis XML 매퍼)
* **Search Engine:** Elasticsearch 8.15.0 + `analysis-nori` (한국어 모임 검색, 장애 시 DB LIKE 검색으로 폴백)

### External APIs
* **KOSIS 국가통계포털:** 가계 소득·지출 통계 수집 (매월 1일 자동 갱신) → 재무 입력 기본값
* **Kakao:** Maps JavaScript SDK (지도), Local API (주소 → 좌표 지오코딩), 카카오 로그인
* **Naver / Google:** 간편 로그인 (OAuth 2.0)
* **CODEF:** 은행 계좌 연결·계좌 확인 (개발용 샌드박스)
* **SOLAPI:** SMS 발송 (기본 꺼짐, `moava.sms.enabled=true` 시 동작)
* **모의 오픈뱅킹 (자체 구현):** 금융결제원 오픈뱅킹 API 형식을 흉내 낸 Mock 서버를 백엔드 안에 두고 계좌 연결·회비 이체·곗돈 지급에 사용

### DevOps / 협업 툴
* **Docker Compose:** Elasticsearch · ML 서버 실행
* **GitHub Actions:** develop PR 시 백엔드 테스트 · 프론트 빌드 · ML 문법 검사, main PR·push 시 백엔드 패키징 · 프론트 빌드
* Git / GitHub (코드 리뷰 및 형상 관리), Jira (이슈 및 스프린트 추적), Notion (문서 아카이빙), Discord (실시간 소통)

---

## 주요 기능

1. **회원·인증**
    * 이메일 회원가입/로그인(JWT), 카카오·네이버·구글 간편 로그인, 약관 동의, 회원 탈퇴 30일 유예 후 개인정보 파기.
2. **AI 기반 납입액 추천 및 위험도 감지**
    * 월 소득·지출·저축·비상금과 자가 응답 4문항으로 **연체 확률 → 위험 등급(안정/주의/위험) → 추천 납입액**을 계산.
    * KOSIS 소득 분위 통계로 지출 기본값을 채워 주고, AI가 연체 위험이 높은 회원부터 앞 회차로 **수령 순서를 추천**.
3. **카카오맵 기반 지역 모임 탐색·검색 및 시뮬레이터**
    * 지도 핀으로 내 주변 모임 탐색, Elasticsearch(nori) 키워드 검색, 지역(시/구/동) 필터.
    * 계모임 시뮬레이터로 회차별 수령액을 계산하고, DB에 등록된 적금 상품 금리와 비교.
4. **모임 생성·가입**
    * 모임 생성(계좌 암호화 저장, 초대 링크), 공개/비공개(인증코드) 모임, 가입 신청 → 모임장 승인, 7일 지난 신청 자동 만료.
5. **모의 은행 이체와 납입 증빙**
    * 모의 오픈뱅킹 계좌 연결 후 회비 이체, 이체 내역으로 납입 증빙 제출.
    * 모임장이 증빙을 승인하면 **거래 참조번호(`MOAVA-00001` 형식) 자동 발급**, 관리자가 번호를 확인·정정.
    * 모임장의 곗돈 지급(모임 계좌 → 수령자 계좌 이체)과 수령 확인.
6. **다자간 동의 절차**
    * **수령 순서 확정:** 신청 → 동의 요청 → 대상 회원 **전원 동의** 시 확정, 1명이라도 거부하면 반려.
    * **중도 탈퇴·정산:** 탈퇴 신청 → 모임장 정산안 → 회원 동의 → 승인.
    * **모임장 승계:** 승계 요청 → 대상자 수락 → 회원 동의 → 확정.
    * **모임 계좌 변경:** 새 계좌 확인 → 회원 동의 → 최종 반영.
    * **해산:** 모임장 신청 → 관리자 최종 승인/반려.
7. **운영·경고·감사 로그**
    * 운영 규칙 등록·수정, 연체 자동 감지와 경고, 모임 감사 로그(누가 언제 무엇을 바꿨는지) 조회.
8. **실시간 채팅과 알림**
    * 모임별 STOMP 채팅방(읽음 상태, 시스템 메시지), 인앱 알림함(25종 알림 코드), SOLAPI SMS 발송(설정 시).
9. **고객지원과 관리자(ADMIN)**
    * FAQ, 신고 접수·취소.
    * 관리자: 대시보드, 모임·감사 로그 조회, 회원 제재, 해산 승인, 참조번호 관리, 연체 현황, 신고 처리(채팅 열람).

---

## 시스템 아키텍처 요약

```mermaid
flowchart LR
    User(["👤 사용자 / 관리자"])

    subgraph FE["Frontend · React 19 + Vite (:3000)"]
        FE1["재무 입력 · 자가 응답 4문항"]
        FE2["Kakao Maps 모임 지도 · 검색"]
        FE3["모임 운영 · 증빙 · 동의 절차"]
        FE4["STOMP 채팅 · 알림함"]
    end

    subgraph BE["Backend · Spring Boot 4 (:8080)"]
        BE1["인증 · 권한<br/>JWT · 소셜 로그인"]
        BE2["모임 운영<br/>가입 · 증빙 · 전원 동의 절차 · 해산"]
        BE3["모의 오픈뱅킹<br/>계좌 연결 · 회비 이체 · 곗돈 지급"]
        BE4["채팅 · 알림<br/>STOMP · 인앱 알림 · SMS"]
        BE5["배치<br/>KOSIS 갱신 · 연체 감지 · 신청 만료"]
    end

    subgraph ML["ML 서버 · FastAPI (:8000, Docker)"]
        ML1["/risk/score 연체 확률 · 위험 등급"]
        ML2["/risk/contribution 추천 납입액"]
        ML3["/risk/payout-order 수령 순서 추천"]
    end

    DB[("Oracle DB<br/>회원 · 모임 · 증빙 · 동의<br/>모의 은행 계좌 · 거래<br/>알림 · 채팅 · 감사 로그")]
    ES[("Elasticsearch 8.15 + nori<br/>moava_group 색인 (Docker)")]

    subgraph EXT["외부 API"]
        K["Kakao<br/>지오코딩 · 로그인"]
        NG["Naver · Google 로그인"]
        KO["KOSIS 가계 통계"]
        CO["CODEF 계좌 확인"]
        SO["SOLAPI 문자"]
    end

    User --> FE
    FE -- "REST /api (Vite 프록시)" --> BE
    FE <-. "WebSocket /ws (STOMP)" .-> BE
    BE -- "JDBC / MyBatis" --> DB
    BE -- "색인 · 검색 (장애 시 DB 폴백)" --> ES
    BE -- "REST + X-Internal-Key" --> ML
    BE --> EXT
```

* 브라우저는 ML 서버를 직접 부르지 않습니다. 백엔드 `/api/v1/finance/ai/...` 가 내부 공유 키(`X-Internal-Key`)를 붙여 대신 호출합니다.
* 회비 납부와 곗돈 지급은 실제 은행이 아니라 백엔드 안의 **모의 오픈뱅킹** 계좌 사이에서 이체됩니다.
* 납입 증빙을 모임장이 승인하면 거래 참조번호(`MOAVA-00001` 형식)가 자동 발급됩니다.

---

## 폴더 구조

```text
MOAVA/
├ backend/        Spring Boot API 서버 (com.moava.*: member, group, finance, proofs, chat, notification, openbanking, admin, support ...)
├ frontend/       React + Vite 화면 (pages/, components/, api/)
├ ml/             FastAPI 모델 서버 (src/, models/, tests/) — 자세한 내용은 ml/README.md
├ infra/
│  ├ docker/      docker-compose.yml (Elasticsearch + ML)
│  └ sql/         Oracle DDL 및 마이그레이션 스크립트 (01~07)
├ docs/           PRD, API 명세, ERD 테이블 정의, 오픈뱅킹 API 명세 등
├ start-dev.bat   개발 환경 한 번에 실행 (Windows)
└ stop-dev.bat    Docker 컨테이너 정리
```

---

## 실행 방법 (로컬 개발)

<details>
<summary><b>펼쳐서 보기</b> — 준비물 · 비밀 설정 · DB 스크립트 · 실행 명령</summary>


#### 1. 준비물
* JDK 17, Node.js(npm), Docker Desktop, Oracle DB (로컬 XE 또는 팀 공용 서버)

#### 2. 비밀 설정 파일 (git에 올라가지 않음, 값은 팀 Notion/채널에서 받기)
| 파일 | 내용 |
| :--- | :--- |
| `backend/src/main/resources/application-secret.properties` | DB 접속 정보, `moava.jwt.secret`, 외부 API 키(Kakao·KOSIS·CODEF·SOLAPI·소셜 로그인), 암호화 키, `moava.ml.internal-key` |
| `ml/.env` (`ml/.env.example` 복사) | `MOAVA_INTERNAL_KEY` — 백엔드의 `moava.ml.internal-key` 와 같은 값 |
| `frontend/.env.local` (`frontend/.env.example` 참고) | `VITE_KAKAO_MAP_APP_KEY` — Kakao JavaScript 키 |

#### 3. DB 스크립트 (Oracle)
* **새 DB:** `infra/sql/01_moava_ddl.sql` 하나만 실행하면 됩니다. 02~07 마이그레이션 내용이 모두 반영되어 있습니다.
* **기존 DB:** 01을 예전에 실행한 DB라면 `02` → `07` 을 번호 순서대로 실행하세요. 이미 반영된 항목은 건너뛰므로 여러 번 실행해도 안전합니다.
  (`06_payment_proof_ref_no_backfill.sql` 은 참조번호가 없는 예전 승인 증빙에 번호를 채우는 데이터 정리용입니다.)

#### 4. 한 번에 실행 (Windows)
```bat
start-dev.bat
```
Docker로 Elasticsearch(:9200)와 ML 서버(:8000)를 띄우고, 백엔드(:8080)와 프론트엔드(:3000)를 각각 새 창에서 실행합니다. 종료는 `stop-dev.bat`.

#### 5. 따로 실행할 때
```bash
# Elasticsearch + ML 서버
docker compose -f infra/docker/docker-compose.yml up -d --build

# 백엔드
cd backend && ./mvnw spring-boot:run        # Windows: mvnw.cmd spring-boot:run

# 프론트엔드
cd frontend && npm install && npm run dev   # http://localhost:3000 (/api, /ws 는 :8080 으로 프록시)
```

| 서비스 | 주소 |
| :--- | :--- |
| Frontend | http://localhost:3000 |
| Backend | http://localhost:8080 |
| ML Health | http://localhost:8000/health |
| Elasticsearch | http://localhost:9200 |

#### 참고
* **Elasticsearch가 꺼져 있어도** 모임 검색은 DB LIKE 검색으로 폴백합니다. 기동 시 모임 색인을 자동 동기화합니다(`moava.elasticsearch.sync-on-startup`).
* **SMS**는 기본 꺼짐입니다. `moava.sms.enabled=true` 와 SOLAPI 키를 넣어야 실제 발송됩니다.
* **운영(prod) 프로필**(`spring.profiles.active=prod`)에서는 시연용 API(관리자 데모·테스트 컨트롤러)가 비활성화되고, 세션 쿠키 `Secure`·오류 상세 숨김이 적용됩니다. HTTPS 환경에서만 사용하세요.
* ML 서버 API와 모델 상세는 [`ml/README.md`](ml/README.md), 화면 구성은 [`frontend/README.md`](frontend/README.md), API 명세는 [`docs/API_SPEC.md`](docs/API_SPEC.md) 를 참고하세요.

</details>
