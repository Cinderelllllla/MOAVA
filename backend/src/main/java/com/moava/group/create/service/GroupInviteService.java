package com.moava.group.create.service;

import com.moava.group.create.dto.GroupInviteResponse;
import com.moava.group.create.mapper.GroupInviteMapper;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

@Service
public class GroupInviteService {

    private final GroupInviteMapper groupInviteMapper;

    public GroupInviteService(GroupInviteMapper groupInviteMapper) {
        this.groupInviteMapper = groupInviteMapper;
    }

    @Transactional(readOnly = true)
    public GroupInviteResponse getInvite(String token) {

        // 32자리 16진수 초대 토큰 형식 검증
        if (token == null
                || !token.matches("[0-9a-fA-F]{32}")) {
            return null;
        }

        return groupInviteMapper.findByInviteCode(token);
    }

    // [F18 추가] 모임장 전용 초대 토큰 조회
    @Transactional(readOnly = true)
    public String getInviteCodeForOwner(
            Long groupId,
            Long memberId
    ) {
        if (groupId == null || groupId <= 0) {
            throw new IllegalArgumentException(
                    "올바르지 않은 모임 ID입니다."
            );
        }

        if (memberId == null || memberId <= 0) {
            throw new SecurityException(
                    "로그인이 필요합니다."
            );
        }

        Map<String, Object> meta =
                groupInviteMapper.findOwnerInviteMeta(
                        groupId,
                        memberId
                );

        // 모임이 없거나 모임장이 아닌 경우
        if (meta == null) {
            throw new SecurityException(
                    "초대 링크를 조회할 권한이 없거나 조회할 수 없는 모임입니다."
            );
        }

        String status = String.valueOf(meta.get("status"));
        if ("DISSOLVE_PENDING".equals(status)
                || "DISSOLVED".equals(status)) {
            throw new IllegalStateException(
                    "해산 진행 중이거나 해산된 모임은 초대 링크를 사용할 수 없습니다."
            );
        }

        if (!"PRIVATE".equals(String.valueOf(meta.get("visibility")))) {
            throw new IllegalStateException(
                    "공개 모임은 초대 링크 없이 모임 목록에서 가입 신청을 받을 수 있습니다."
            );
        }

        Object inviteCode = meta.get("inviteCode");
        if (inviteCode == null) {
            throw new IllegalStateException(
                    "초대 링크가 아직 발급되지 않은 모임입니다."
            );
        }

        return String.valueOf(inviteCode);
    }
}