package com.moava.group.myrequest.controller;

import com.moava.common.response.ApiResponse;
import com.moava.group.myrequest.dto.MyJoinRequestResponse;
import com.moava.group.myrequest.mapper.MyJoinRequestMapper;
import com.moava.group.myrequest.service.MyJoinRequestService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 내가 가입 신청한 모임 (승인 대기 중) — 모임 홈 '가입 신청한 모임' 탭 (MOA-105).
 * <pre>
 * GET    /api/v1/groups/join-requests/me              로그인 회원의 PENDING 가입 신청 목록 (최근 신청 순)
 * DELETE /api/v1/groups/join-requests/me/{requestId}  내 PENDING 가입 신청 취소
 * </pre>
 * SecurityConfig 가 /api/v1/groups/** 를 ROLE_MEMBER 로 막고 있고, 여기서도 회원 토큰인지 확인한다.
 */
@RestController
@RequestMapping("/api/v1/groups/join-requests/me")
public class MyJoinRequestController {

    private final MyJoinRequestMapper mapper;
    private final MyJoinRequestService service;

    public MyJoinRequestController(MyJoinRequestMapper mapper, MyJoinRequestService service) {
        this.mapper = mapper;
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<?> list(Authentication authentication) {
        Long memberId = memberId(authentication);
        if (memberId == null) {
            return memberOnly();
        }
        List<MyJoinRequestResponse> items = mapper.findMyPendingRequests(memberId);
        return ResponseEntity.ok(ApiResponse.ok(items, requestId()));
    }

    @DeleteMapping("/{requestId}")
    public ResponseEntity<?> cancel(Authentication authentication, @PathVariable long requestId) {
        Long memberId = memberId(authentication);
        if (memberId == null) {
            return memberOnly();
        }
        return switch (service.cancel(memberId, requestId)) {
            case CANCELED -> ResponseEntity.ok(ApiResponse.ok(Map.of("requestId", requestId), requestId()));
            case NOT_FOUND -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(ApiResponse.Error.of("JOIN_REQUEST_NOT_FOUND", "가입 신청을 찾을 수 없어요.", requestId()));
            case NOT_PENDING -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.Error.of("JOIN_REQUEST_NOT_PENDING", "이미 처리된 가입 신청이라 취소할 수 없어요.", requestId()));
        };
    }

    /** 회원 토큰이면 회원 번호, 아니면 null (관리자 토큰의 subject 는 ADMIN_ID 라 회원 번호로 쓰면 안 됨) */
    private static Long memberId(Authentication authentication) {
        if (authentication == null) {
            return null;
        }
        boolean member = authentication.getAuthorities().stream()
                .anyMatch(a -> "ROLE_MEMBER".equals(a.getAuthority()));
        return member ? Long.valueOf(authentication.getName()) : null;
    }

    private static ResponseEntity<?> memberOnly() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiResponse.Error.of("MEMBER_ONLY", "회원만 이용할 수 있어요.", requestId()));
    }

    private static String requestId() {
        return "req-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
