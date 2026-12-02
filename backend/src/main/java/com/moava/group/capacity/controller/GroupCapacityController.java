package com.moava.group.capacity.controller;

import com.moava.common.response.ApiResponse;
import com.moava.group.capacity.dto.GroupCapacityRequest;
import com.moava.group.capacity.dto.GroupCapacityResponse;
import com.moava.group.capacity.service.GroupCapacityException;
import com.moava.group.capacity.service.GroupCapacityService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * 모집 중 정원(최대 인원) 수정 (MOA-105).
 * <pre>
 * PATCH /api/v1/groups/{groupId}/max-members   body {maxMembers}   모임장만 · 모집 중(RECRUITING)일 때만
 * </pre>
 * SecurityConfig 가 /api/v1/groups/** 를 ROLE_MEMBER 로 막고 있다. 여기서도 회원 토큰인지 한 번 더 확인한다.
 */
@RestController
@RequestMapping("/api/v1/groups/{groupId}/max-members")
public class GroupCapacityController {

    private final GroupCapacityService service;

    public GroupCapacityController(GroupCapacityService service) {
        this.service = service;
    }

    @PatchMapping
    public ApiResponse<GroupCapacityResponse> update(Authentication authentication, @PathVariable long groupId,
                                                     @RequestBody(required = false) GroupCapacityRequest request) {
        return ApiResponse.ok(service.update(memberId(authentication), groupId, request), requestId());
    }

    /** 회원 토큰만 허용 (관리자 토큰의 subject 는 ADMIN_ID 라 회원 번호로 쓰면 안 됨) */
    static long memberId(Authentication authentication) {
        boolean member = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_MEMBER".equals(a.getAuthority()));
        if (!member) {
            throw new GroupCapacityException(HttpStatus.FORBIDDEN, "MEMBER_ONLY", "회원만 이용할 수 있어요.");
        }
        return Long.parseLong(authentication.getName());
    }

    private static String requestId() {
        return "req-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
