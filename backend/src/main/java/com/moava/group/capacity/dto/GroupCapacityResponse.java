package com.moava.group.capacity.dto;

/** 정원 수정 결과: 바뀐 정원과 지금 참여 인원 */
public record GroupCapacityResponse(long groupId, int maxMembers, int currentMembers) {
}
