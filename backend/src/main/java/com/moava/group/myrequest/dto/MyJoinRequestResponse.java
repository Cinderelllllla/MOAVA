package com.moava.group.myrequest.dto;

/**
 * 내 가입 신청 1건 (승인 대기 중) + 그 모임 요약. 금액은 원 단위, 날짜는 'YYYY-MM-DD'.
 * 필드 이름은 내 계모임 목록(GroupListResponse)과 같게 맞춰 화면이 같은 표시 함수를 쓸 수 있게 했다.
 */
public record MyJoinRequestResponse(
        Long requestId,
        Long groupId,
        String title,
        String status,          // 모임 상태 (RECRUITING 등)
        String purpose,
        String regionSido,
        String regionSigungu,
        String regionDong,
        Long amount,
        Integer maxMembers,
        Integer currentMembers,
        Integer months,
        Integer payDay,
        String visibility,
        String description,
        String requestedAt      // 가입 신청한 날
) {
}
