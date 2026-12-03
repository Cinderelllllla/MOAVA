-- 05. 가입 신청 중복 방지 (F16, 멘토링 피드백 반영)
-- 같은 (모임, 회원)의 승인 대기(PENDING) 신청은 1건만 허용한다.
-- 서버(GroupJoinRequestService.requestJoin)의 모임 행 잠금 + 중복 검사에 더한 DB 최종 방어선.
-- PENDING 이 아닌 행(APPROVED/REJECTED/EXPIRED)은 인덱스 키가 NULL 이라 재신청 이력은 제한하지 않는다.
-- 실행 전 확인: 아래 쿼리 결과가 0건이어야 인덱스가 만들어진다.
--   SELECT GROUP_ID, MEMBER_ID, COUNT(*) FROM JOIN_REQUEST
--    WHERE STATUS = 'PENDING' GROUP BY GROUP_ID, MEMBER_ID HAVING COUNT(*) > 1;
-- 이미 인덱스가 있으면 건너뛰므로 여러 번 실행해도 안전하다.

DECLARE
    index_count PLS_INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO index_count
    FROM USER_INDEXES
    WHERE INDEX_NAME = 'UX_JOIN_REQUEST_PENDING';

    IF index_count = 0 THEN
        EXECUTE IMMEDIATE
            'CREATE UNIQUE INDEX UX_JOIN_REQUEST_PENDING ON JOIN_REQUEST ('
         || 'CASE WHEN STATUS = ''PENDING'' THEN GROUP_ID END, '
         || 'CASE WHEN STATUS = ''PENDING'' THEN MEMBER_ID END)';
    END IF;
END;
/
