-- 06. 승인(CONFIRMED)됐는데 참조번호가 없는 기존 증빙에 일괄 발급 (F24, 멘토링 피드백 반영)
-- 새 승인 건은 앱에서 모임장 승인 시 자동 발급되므로(ProofReviewService → RefNoService.issueOnConfirm)
-- 이 파일은 기존 데이터 정리용 1회 실행.
-- 승인 시각(REVIEWED_AT) 순서로 번호를 매기고, 관리자가 예전에 직접 넣은 번호와 겹치면 다음 번호로 넘어간다.
-- 번호 없는 승인 건만 대상이라 여러 번 실행해도 안전하다.
-- 실행 전 확인 (대상 건수):
--   SELECT COUNT(*) FROM PAYMENT_PROOF WHERE STATUS = 'CONFIRMED' AND REF_NO IS NULL;

DECLARE
    v_ref   VARCHAR2(20);
    v_used  PLS_INTEGER;
BEGIN
    FOR r IN (SELECT PAYMENT_PROOF_ID
                FROM PAYMENT_PROOF
               WHERE STATUS = 'CONFIRMED'
                 AND REF_NO IS NULL
               ORDER BY REVIEWED_AT, PAYMENT_PROOF_ID) LOOP
        LOOP
            SELECT 'MOAVA-' || LPAD(SEQ_REF_NO.NEXTVAL, 5, '0') INTO v_ref FROM DUAL;
            SELECT COUNT(*) INTO v_used FROM PAYMENT_PROOF WHERE REF_NO = v_ref;
            EXIT WHEN v_used = 0;
        END LOOP;
        UPDATE PAYMENT_PROOF
           SET REF_NO = v_ref,
               REF_ASSIGNED_AT = SYSDATE
         WHERE PAYMENT_PROOF_ID = r.PAYMENT_PROOF_ID
           AND STATUS = 'CONFIRMED'
           AND REF_NO IS NULL;
    END LOOP;
    COMMIT;
END;
/
