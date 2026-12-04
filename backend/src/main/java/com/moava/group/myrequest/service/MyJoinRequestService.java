package com.moava.group.myrequest.service;

import com.moava.group.myrequest.mapper.MyJoinRequestMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * 내 가입 신청 취소 (MOA-105).
 * JOIN_REQUEST.STATUS 에는 '취소' 값이 없어서(CK_JOIN_REQUEST_2) 승인 대기 신청 행을 지우고,
 * 모임 운영 기록(AUDIT_LOG)에 JOIN_CANCEL 로 남긴다. 지운 뒤에는 같은 모임에 다시 신청할 수 있다.
 */
@Service
public class MyJoinRequestService {

    public enum CancelResult { CANCELED, NOT_FOUND, NOT_PENDING }

    static final String EVENT_TYPE = "JOIN_CANCEL";

    private final MyJoinRequestMapper mapper;

    public MyJoinRequestService(MyJoinRequestMapper mapper) {
        this.mapper = mapper;
    }

    @Transactional
    public CancelResult cancel(long memberId, long requestId) {
        // 내 신청만 (다른 사람 신청 번호면 '없음'으로 답해 존재 여부를 알려 주지 않는다)
        Map<String, Object> row = mapper.selectMyRequestForUpdate(requestId, memberId);
        if (row == null) {
            return CancelResult.NOT_FOUND;
        }
        if (!"PENDING".equals(row.get("STATUS"))) {
            return CancelResult.NOT_PENDING;
        }
        if (mapper.deletePendingRequest(requestId, memberId) == 0) {
            return CancelResult.NOT_PENDING;   // 그사이 모임장이 승인·거절함
        }
        long groupId = ((Number) row.get("GROUP_ID")).longValue();
        mapper.insertAuditLog(groupId, memberId, EVENT_TYPE, "가입 신청 취소");
        return CancelResult.CANCELED;
    }
}
