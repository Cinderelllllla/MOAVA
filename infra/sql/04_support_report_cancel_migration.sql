-- 04. 신고 접수 취소 (MOA-105)
-- SUPPORT_REPORT.STATUS 에 CANCELED(신고자 취소)를 추가한다.
-- 신고자는 관리자가 검토를 시작하기 전(STATUS = 'RECEIVED')에만 취소할 수 있다 (검사는 서버 SupportReportService).
-- 여러 번 실행해도 안전하다 (이미 CANCELED 가 들어간 제약이면 건너뜀).
-- 실행: SQL Developer 에서 C##MOAVA 로 접속 → 이 파일 전체를 붙여 넣고 F5(스크립트 실행)

DECLARE
    has_canceled PLS_INTEGER;
BEGIN
    SELECT COUNT(*)
      INTO has_canceled
      FROM USER_CONSTRAINTS
     WHERE TABLE_NAME = 'SUPPORT_REPORT'
       AND CONSTRAINT_NAME = 'CK_SUPPORT_REPORT_2'
       AND SEARCH_CONDITION_VC LIKE '%CANCELED%';

    IF has_canceled = 0 THEN
        EXECUTE IMMEDIATE 'ALTER TABLE SUPPORT_REPORT DROP CONSTRAINT CK_SUPPORT_REPORT_2';
        EXECUTE IMMEDIATE q'[ALTER TABLE SUPPORT_REPORT ADD CONSTRAINT CK_SUPPORT_REPORT_2
            CHECK (STATUS IN ('RECEIVED','REVIEWING','MORE_INFO','CLOSED','REJECTED','CANCELED'))]';
    END IF;
END;
/

COMMENT ON COLUMN SUPPORT_REPORT.STATUS IS 'RECEIVED(접수) / REVIEWING(검토 중) / MORE_INFO(추가 자료 요청) / CLOSED(처리 완료) / REJECTED(반려) / CANCELED(신고자 취소, 접수 상태에서만)';
