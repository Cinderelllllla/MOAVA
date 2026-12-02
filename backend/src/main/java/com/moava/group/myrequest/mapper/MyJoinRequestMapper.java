package com.moava.group.myrequest.mapper;

import com.moava.group.myrequest.dto.MyJoinRequestResponse;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

/** 내 가입 신청 조회·취소 전용 쿼리 (MOA-105). 다른 팀원 Mapper(create·query)는 고치지 않고 여기서 새로 쓴다. */
@Mapper
public interface MyJoinRequestMapper {

    /** 로그인 회원의 승인 대기(PENDING) 가입 신청 + 모임 요약, 최근 신청 순 */
    List<MyJoinRequestResponse> findMyPendingRequests(@Param("memberId") long memberId);

    /** 내 신청 1건을 잠그고 읽는다 {GROUP_ID, STATUS}. 내 것이 아니거나 없으면 null */
    Map<String, Object> selectMyRequestForUpdate(@Param("requestId") long requestId, @Param("memberId") long memberId);

    /** 내 승인 대기 신청 삭제. 지운 행 수 */
    int deletePendingRequest(@Param("requestId") long requestId, @Param("memberId") long memberId);

    /** AUDIT_LOG 회원 행위 기록 (ACTOR_ADMIN_ID 는 NULL) */
    int insertAuditLog(@Param("groupId") long groupId, @Param("actorMemberId") long actorMemberId,
                       @Param("eventType") String eventType, @Param("description") String description);
}
