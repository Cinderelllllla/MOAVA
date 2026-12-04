package com.moava.group.capacity.service;

import com.moava.group.capacity.dto.GroupCapacityRequest;
import com.moava.group.capacity.dto.GroupCapacityResponse;
import com.moava.group.capacity.dto.GroupCapacityRow;
import com.moava.group.capacity.mapper.GroupCapacityMapper;
import com.moava.notification.common.domain.NotifType;
import com.moava.notification.common.service.NotificationService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * 모집 중 정원(최대 인원) 수정 (MOA-105).
 * 규칙: 모임장만 · 모집 중(RECRUITING)일 때만 · 2~30명(DDL CK_GYE_GROUP_2) · 지금 참여 인원보다 적게는 못 줄인다.
 *       정원의 절반 이상이 모이면(= 모집 마감을 할 수 있게 되면) 더는 바꿀 수 없다. 마감 기준은 화면과 같은 max(2, ⌈정원/2⌉).
 * 바뀌면 AUDIT_LOG 에 CAPACITY_CHANGE 로 남기고, 모임장 제외 ACTIVE 회원과 가입 신청 대기 회원에게 CAPACITY_CHANGED 알림을 보낸다.
 */
@Service
public class GroupCapacityService {

    static final int MIN_MEMBERS = 2;
    static final int MAX_MEMBERS = 30;
    static final String EVENT_TYPE = "CAPACITY_CHANGE";

    private final GroupCapacityMapper mapper;
    private final NotificationService notifications;

    public GroupCapacityService(GroupCapacityMapper mapper, NotificationService notifications) {
        this.mapper = mapper;
        this.notifications = notifications;
    }

    /** 모집 마감이 가능해지는 인원 (화면 GroupManagementPanel 의 minCloseMembers 와 같은 식) */
    static int closableMembers(int maxMembers) {
        return Math.max(2, (maxMembers + 1) / 2);
    }

    @Transactional
    public GroupCapacityResponse update(long memberId, long groupId, GroupCapacityRequest request) {
        Integer next = request == null ? null : request.maxMembers();
        if (next == null) {
            throw new GroupCapacityException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "정원을 입력해 주세요.");
        }
        if (next < MIN_MEMBERS || next > MAX_MEMBERS) {
            throw new GroupCapacityException(HttpStatus.BAD_REQUEST, "INVALID_MAX_MEMBERS",
                    "정원은 " + MIN_MEMBERS + "~" + MAX_MEMBERS + "명으로 정해 주세요.");
        }

        GroupCapacityRow group = mapper.selectForUpdate(groupId);
        if (group == null) {
            throw new GroupCapacityException(HttpStatus.NOT_FOUND, "GROUP_NOT_FOUND", "모임을 찾을 수 없어요.");
        }
        if (group.ownerId() != memberId) {
            throw new GroupCapacityException(HttpStatus.FORBIDDEN, "NOT_GROUP_LEADER", "모임장만 정원을 바꿀 수 있어요.");
        }
        if (!"RECRUITING".equals(group.status())) {
            throw new GroupCapacityException(HttpStatus.CONFLICT, "NOT_RECRUITING", "모집 중일 때만 정원을 바꿀 수 있어요.");
        }

        int active = mapper.countActiveMembers(groupId);
        if (active >= closableMembers(group.maxMembers())) {
            throw new GroupCapacityException(HttpStatus.CONFLICT, "HALF_REACHED",
                    "정원의 절반 이상이 모여 정원을 바꿀 수 없어요. 모집을 마감해 주세요.");
        }
        if (next < active) {
            throw new GroupCapacityException(HttpStatus.BAD_REQUEST, "BELOW_CURRENT_MEMBERS",
                    "지금 참여 인원(" + active + "명)보다 적게 줄일 수 없어요.");
        }
        if (next == group.maxMembers()) {
            return new GroupCapacityResponse(groupId, next, active);   // 같은 값이면 바꾸지 않고 기록도 남기지 않는다
        }

        if (mapper.updateMaxMembers(groupId, next) == 0) {
            throw new GroupCapacityException(HttpStatus.CONFLICT, "NOT_RECRUITING", "모집 중일 때만 정원을 바꿀 수 있어요.");
        }
        mapper.insertAuditLog(groupId, memberId, EVENT_TYPE,
                "정원 변경: " + group.maxMembers() + "명 → " + next + "명");

        // 알림: 모임장 제외 ACTIVE 회원 + 가입 신청 대기 회원
        Map<String, Object> params = Map.of("group", group.title(), "groupId", groupId,
                "from", group.maxMembers(), "to", next);
        notifications.notifyGroup(groupId, NotifType.CAPACITY_CHANGED, groupId, params, List.of(memberId));
        List<Long> applicants = mapper.findPendingApplicantIds(groupId);
        if (applicants != null) {
            for (Long applicant : applicants) {
                if (applicant != null && applicant != memberId) {
                    notifications.notifyMember(applicant, NotifType.CAPACITY_CHANGED, groupId, params);
                }
            }
        }
        return new GroupCapacityResponse(groupId, next, active);
    }
}
