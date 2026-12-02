package com.moava.group.capacity.mapper;

import com.moava.group.capacity.dto.GroupCapacityRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 모집 중 정원 수정 전용 쿼리 (MOA-105). 다른 팀원 Mapper(create·query·join)는 고치지 않고 여기서 새로 쓴다.
 */
@Mapper
public interface GroupCapacityMapper {

    /** 모임 행을 잠그고(FOR UPDATE) 모임장·상태·정원을 읽는다. 모임이 없으면 null */
    GroupCapacityRow selectForUpdate(@Param("groupId") long groupId);

    /** 지금 ACTIVE 회원 수 (모임장 포함) */
    int countActiveMembers(@Param("groupId") long groupId);

    /** 가입 신청 대기(PENDING) 회원 번호 — 정원 변경 알림 대상 */
    java.util.List<Long> findPendingApplicantIds(@Param("groupId") long groupId);

    /** 모집 중일 때만 정원을 바꾼다. 바뀐 행 수(0 이면 그사이 상태가 바뀜) */
    int updateMaxMembers(@Param("groupId") long groupId, @Param("maxMembers") int maxMembers);

    /** AUDIT_LOG 회원 행위 기록 (ACTOR_ADMIN_ID 는 NULL) */
    int insertAuditLog(@Param("groupId") long groupId, @Param("actorMemberId") long actorMemberId,
                       @Param("eventType") String eventType, @Param("description") String description);
}
