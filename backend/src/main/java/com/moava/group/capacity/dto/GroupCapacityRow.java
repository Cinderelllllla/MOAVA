package com.moava.group.capacity.dto;

/** 정원 수정 판단용 모임 정보 (잠근 채로 읽음): 모임 이름 · 모임장 · 상태 · 지금 정원 · ACTIVE 회원 수 */
public record GroupCapacityRow(long groupId, String title, long ownerId, String status, int maxMembers, int activeMembers) {
}
