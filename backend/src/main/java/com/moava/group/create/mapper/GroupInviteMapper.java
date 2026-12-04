package com.moava.group.create.mapper;

import com.moava.group.create.dto.GroupInviteResponse;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.Map;

@Mapper
public interface GroupInviteMapper {

    GroupInviteResponse findByInviteCode(
            @Param("inviteCode") String inviteCode
    );

    // [L-11] 모임장 권한 확인 후 초대 메타(inviteCode, visibility, status) 조회
    Map<String, Object> findOwnerInviteMeta(
            @Param("groupId") Long groupId,
            @Param("ownerId") Long ownerId
    );
}