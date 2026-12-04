
package com.moava.group.create.service;

import com.moava.common.util.NameMasker;
import com.moava.group.create.dto.GroupJoinRequestResponse;
import com.moava.group.create.dto.GroupPendingJoinRequestResponse;
import com.moava.group.create.mapper.GroupJoinRequestMapper;
import com.moava.group.search.event.GroupSearchSyncEvent;
import com.moava.notification.common.domain.NotifType;
import com.moava.notification.common.service.NotificationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
public class GroupJoinRequestService {

    private final GroupJoinRequestMapper mapper;
    private final NotificationService notificationService;
    private final ApplicationEventPublisher eventPublisher;

    @Autowired
    public GroupJoinRequestService(
            GroupJoinRequestMapper mapper,
            NotificationService notificationService,
            ApplicationEventPublisher eventPublisher
    ) {
        this.mapper = mapper;
        this.notificationService = notificationService;
        this.eventPublisher = eventPublisher;
    }

    public GroupJoinRequestService(
            GroupJoinRequestMapper mapper,
            NotificationService notificationService
    ) {
        this(mapper, notificationService, null);
    }

    // ==================================================
    // F16 - 공통 회원 상태 검증
    // ==================================================

    private void validateMemberJoinEligibility(Long memberId) {

        Map<String, Object> member =
                mapper.findMemberStatus(memberId);

        if (member == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 회원입니다."
            );
        }

        // 탈퇴 회원 및 비활성 회원 가입 제한
        if (!"ACTIVE".equals(member.get("STATUS"))) {
            throw new IllegalStateException(
                    "이용할 수 없는 회원입니다."
            );
        }

        // 플랫폼 가입 제한 회원 차단
        if (!"N".equals(member.get("BANNED_YN"))) {
            throw new IllegalStateException(
                    "플랫폼 가입 제한 회원입니다."
            );
        }
    }

    // ==================================================
    // F16 - 공통 감사 로그 저장
    // ==================================================

    private void saveJoinAuditLog(
            Long groupId,
            Long actorMemberId,
            Long targetMemberId,
            String eventType,
            String description
    ) {

        int inserted = mapper.insertAuditLog(
                groupId,
                actorMemberId,
                targetMemberId,
                eventType,
                description
        );

        if (inserted != 1) {
            throw new IllegalStateException(
                    "가입 관련 감사 로그 저장에 실패했습니다."
            );
        }
    }

    // ==================================================
    // F16 - 모임 가입 신청
    // ==================================================

    @Transactional
    public GroupJoinRequestResponse requestJoin(
            Long groupId,
            Long memberId,
            String via
    ) {

        // 1. 요청값 검증
        if (groupId == null || groupId <= 0
                || memberId == null || memberId <= 0) {
            throw new IllegalArgumentException(
                    "모임 또는 회원 정보가 올바르지 않습니다."
            );
        }

        if (!"INVITE".equals(via) && !"SEARCH".equals(via)) {
            throw new IllegalArgumentException(
                    "가입 신청 경로가 올바르지 않습니다."
            );
        }

        // 2. 동시 신청 처리 중 모임 단위 잠금
        Map<String, Object> group = mapper.lockGroup(groupId);

        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        // 가입 신청 회원 상태 검증
        validateMemberJoinEligibility(memberId);

        Long ownerId =
                ((Number) group.get("OWNER_ID")).longValue();

        String status =
                String.valueOf(group.get("STATUS"));

        String visibility =
                String.valueOf(group.get("VISIBILITY"));

        int maxMembers =
                ((Number) group.get("MAX_MEMBERS")).intValue();

        // 3. 모임 모집 상태 확인
        if (!"RECRUITING".equals(status)) {
            throw new IllegalStateException(
                    "현재 가입 신청을 받지 않는 모임입니다."
            );
        }

        // 4. 모임장 본인의 가입 신청 차단
        if (ownerId.equals(memberId)) {
            throw new IllegalStateException(
                    "모임장은 자신의 모임에 가입 신청할 수 없습니다."
            );
        }

        // 5. 기존 참여 이력 확인
        // ACTIVE, WITHDRAWN, EXPELLED 모두 가입 신청 불가
        if (mapper.countExistingMembership(
                groupId, memberId) > 0) {
            throw new IllegalStateException(
                    "이미 참여 중이거나 탈퇴 이력이 있는 모임입니다."
            );
        }

        // 6. 유효한 승인 대기 신청 중복 확인
        // 7일이 경과한 신청은 중복 신청 검사에서 제외
        // 거절 및 만료된 신청은 실제 가입 이력이 없으면 재신청 가능
        if (mapper.countPendingRequest(
                groupId, memberId) > 0) {
            throw new IllegalStateException(
                    "이미 가입 승인 대기 중입니다."
            );
        }

        // 7. 모임 정원 확인
        if (mapper.countCurrentMembers(groupId)
                >= maxMembers) {
            throw new IllegalStateException(
                    "모임 정원이 가득 찼습니다."
            );
        }

        // 8. 비공개 모임 인증코드 확인
        String codeVerifiedYn = "N";

        if ("PRIVATE".equals(visibility)) {

            if (!"INVITE".equals(via)) {
                throw new IllegalArgumentException(
                        "비공개 모임은 초대 경로로만 신청할 수 있습니다."
                );
            }

            if (mapper.countValidVerification(
                    groupId, memberId) == 0) {
                throw new IllegalStateException(
                        "비공개 모임 인증코드를 먼저 확인해 주세요."
                );
            }

            codeVerifiedYn = "Y";
        }

        // 9. 가입 신청 ID 생성
        Long requestId = mapper.nextJoinRequestId();

        // 10. 가입 신청 저장
        int inserted = mapper.insertJoinRequest(
                requestId,
                groupId,
                memberId,
                via,
                codeVerifiedYn
        );

        if (inserted != 1) {
            throw new IllegalStateException(
                    "가입 신청 저장에 실패했습니다."
            );
        }

        // 11. 가입 신청 감사 로그 저장
        saveJoinAuditLog(
                groupId,
                memberId,
                memberId,
                "JOIN_REQUEST",
                "모임 가입 신청 (신청 ID: "
                        + requestId + ", 경로: " + via + ")"
        );

        // 12. 가입 신청 성공 시 모임장에게 알림
        String applicantName =
                mapper.findMemberName(memberId);

        notificationService.notifyMember(
                ownerId,
                NotifType.JOIN_REQUEST,
                requestId,
                Map.of(
                        "groupId", groupId,
                        "group", String.valueOf(group.get("TITLE")),
                        "member", applicantName != null
                                ? applicantName
                                : "회원"
                )
        );

        return new GroupJoinRequestResponse(
                requestId,
                groupId,
                "PENDING",
                "가입 신청이 완료되었습니다."
        );
    }

    // ==================================================
    // F16 - 모임장 가입 신청 목록 조회
    // ==================================================

    @Transactional(readOnly = true)
    public List<GroupPendingJoinRequestResponse> getPendingRequests(
            Long groupId,
            Long ownerId
    ) {

        // 1. 요청값 검증
        if (groupId == null || groupId <= 0
                || ownerId == null || ownerId <= 0) {
            throw new IllegalArgumentException(
                    "모임 또는 회원 정보가 올바르지 않습니다."
            );
        }

        // 2. 모임 정보 조회
        Map<String, Object> group =
                mapper.findGroup(groupId);

        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        // 3. 로그인 회원이 실제 모임장인지 확인
        Long actualOwnerId =
                ((Number) group.get("OWNER_ID")).longValue();

        if (!actualOwnerId.equals(ownerId)) {
            throw new SecurityException(
                    "모임장만 가입 신청 목록을 조회할 수 있습니다."
            );
        }

        // 4. 7일이 경과하지 않은 승인 대기 신청만 조회
        return mapper.findPendingRequests(groupId).stream()
                .map(request -> new GroupPendingJoinRequestResponse(
                        request.joinRequestId(),
                        request.groupId(),
                        request.memberId(),
                        ownerId.equals(request.memberId())
                                ? request.memberName()
                                : NameMasker.mask(request.memberName()),
                        request.via(),
                        request.status(),
                        request.createdAt()
                ))
                .toList();
    }

    // ==================================================
    // F16 - 모임장 가입 신청 승인
    // ==================================================

    @Transactional
    public void approveJoinRequest(
            Long groupId,
            Long requestId,
            Long ownerId
    ) {

        // 1. 요청값 검증
        if (groupId == null || groupId <= 0
                || requestId == null || requestId <= 0
                || ownerId == null || ownerId <= 0) {
            throw new IllegalArgumentException(
                    "모임, 가입 신청 또는 회원 정보가 올바르지 않습니다."
            );
        }

        // 2. 모임 잠금
        // 동시 승인 시 정원 초과 방지
        Map<String, Object> group =
                mapper.lockGroup(groupId);

        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        // 3. 모임장 권한 확인
        Long actualOwnerId =
                ((Number) group.get("OWNER_ID")).longValue();

        if (!actualOwnerId.equals(ownerId)) {
            throw new SecurityException(
                    "모임장만 가입 신청을 승인할 수 있습니다."
            );
        }

        // 4. 모임 상태 확인
        String groupStatus =
                String.valueOf(group.get("STATUS"));

        if (!"RECRUITING".equals(groupStatus)) {
            throw new IllegalStateException(
                    "현재 가입 승인을 진행할 수 없는 모임입니다."
            );
        }

        // 5. 가입 신청 조회
        Map<String, Object> joinRequest =
                mapper.findJoinRequestForDecision(
                        groupId,
                        requestId
                );

        if (joinRequest == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 가입 신청입니다."
            );
        }

        // 6. 가입 신청 7일 만료 여부 확인
        if ("Y".equals(
                String.valueOf(joinRequest.get("EXPIRED_YN"))
        )) {
            throw new IllegalStateException(
                    "가입 신청 후 7일이 경과하여 만료되었습니다."
            );
        }

        // 7. PENDING 상태 확인
        String requestStatus =
                String.valueOf(joinRequest.get("STATUS"));

        if (!"PENDING".equals(requestStatus)) {
            throw new IllegalStateException(
                    "이미 처리된 가입 신청입니다."
            );
        }

        // 8. 신청 회원 ID 확인
        Long memberId =
                ((Number) joinRequest.get("MEMBER_ID"))
                        .longValue();

        // 승인 시 신청 회원 상태 재검증
        validateMemberJoinEligibility(memberId);

        if (actualOwnerId.equals(memberId)) {
            throw new IllegalStateException(
                    "모임장은 가입 신청 대상이 될 수 없습니다."
            );
        }

        // 9. 기존 참여 이력 재확인
        if (mapper.countExistingMembership(
                groupId, memberId) > 0) {
            throw new IllegalStateException(
                    "이미 참여 중이거나 탈퇴 이력이 있는 모임입니다."
            );
        }

        // 10. 모임 정원 재확인
        int maxMembers =
                ((Number) group.get("MAX_MEMBERS")).intValue();

        int currentMembers =
                mapper.countCurrentMembers(groupId);

        if (currentMembers >= maxMembers) {
            throw new IllegalStateException(
                    "모임 정원이 가득 찼습니다."
            );
        }

        // 11. 비공개 모임 인증 여부 확인
        String visibility =
                String.valueOf(group.get("VISIBILITY"));

        if ("PRIVATE".equals(visibility)) {

            String verifiedYn =
                    String.valueOf(
                            joinRequest.get("CODE_VERIFIED_YN")
                    );

            if (!"Y".equals(verifiedYn)) {
                throw new IllegalStateException(
                        "비공개 모임 인증이 완료되지 않은 신청입니다."
                );
            }
        }

        // 12. 가입 신청 상태 APPROVED 변경
        int updated = mapper.approveJoinRequest(
                groupId,
                requestId,
                ownerId
        );

        if (updated != 1) {
            throw new IllegalStateException(
                    "가입 신청 승인 처리에 실패했습니다."
            );
        }

        // 13. 신규 회원 참여 관계 생성
        int inserted = mapper.insertApprovedMember(
                groupId,
                memberId
        );

        if (inserted != 1) {
            throw new IllegalStateException(
                    "모임원 가입 처리에 실패했습니다."
            );
        }

        // 14. 가입 승인 감사 로그 저장
        saveJoinAuditLog(
                groupId,
                ownerId,
                memberId,
                "JOIN_APPROVE",
                "모임 가입 승인 (신청 ID: "
                        + requestId + ")"
        );

        // 15. 가입 승인 성공 시 신청자에게 알림
        String groupTitle = String.valueOf(group.get("TITLE"));
        notificationService.notifyMember(
                memberId,
                NotifType.JOIN_RESULT,
                requestId,
                Map.of(
                        "group", groupTitle,
                        "result", "승인"
                )
        );

        // 15-2. 정원에 도달하고 대표 계좌 소유 인증이 완료된 경우 자동으로 모집 마감 (RECRUITING -> ACTIVE, STARTED_AT 기록)
        int nextMembers = currentMembers + 1;
        if (nextMembers >= maxMembers && mapper.countVerifiedCurrentAccount(groupId) > 0) {
            finalizeRecruitmentClose(
                    groupId,
                    ownerId,
                    groupTitle,
                    nextMembers,
                    maxMembers,
                    true
            );
        }

        // 16. F12 - 커밋 후 ES 공개 모임 검색 인덱스 동기화 (참여 인원·상태 갱신)
        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }
    }

    // ==================================================
    // F16 - 모임장 가입 신청 거절
    // ==================================================

    @Transactional
    public void rejectJoinRequest(
            Long groupId,
            Long requestId,
            Long ownerId
    ) {

        // 1. 요청값 검증
        if (groupId == null || groupId <= 0
                || requestId == null || requestId <= 0
                || ownerId == null || ownerId <= 0) {
            throw new IllegalArgumentException(
                    "모임, 가입 신청 또는 회원 정보가 올바르지 않습니다."
            );
        }

        // 2. 모임 조회 및 잠금
        Map<String, Object> group =
                mapper.lockGroup(groupId);

        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        // 3. 모임장 권한 확인
        Long actualOwnerId =
                ((Number) group.get("OWNER_ID")).longValue();

        if (!actualOwnerId.equals(ownerId)) {
            throw new SecurityException(
                    "모임장만 가입 신청을 거절할 수 있습니다."
            );
        }

        // 4. 가입 신청 조회
        Map<String, Object> joinRequest =
                mapper.findJoinRequestForDecision(
                        groupId,
                        requestId
                );

        if (joinRequest == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 가입 신청입니다."
            );
        }

        // 5. 가입 신청 7일 만료 여부 확인
        if ("Y".equals(
                String.valueOf(joinRequest.get("EXPIRED_YN"))
        )) {
            throw new IllegalStateException(
                    "가입 신청 후 7일이 경과하여 만료되었습니다."
            );
        }

        // 6. PENDING 상태만 거절 가능
        String status =
                String.valueOf(joinRequest.get("STATUS"));

        if (!"PENDING".equals(status)) {
            throw new IllegalStateException(
                    "이미 처리된 가입 신청입니다."
            );
        }

        // 7. 가입 신청 거절
        int updated = mapper.rejectJoinRequest(
                groupId,
                requestId,
                ownerId
        );

        if (updated != 1) {
            throw new IllegalStateException(
                    "가입 신청 거절 처리에 실패했습니다."
            );
        }

        // 8. 신청 회원 ID 확인
        Long applicantId =
                ((Number) joinRequest.get("MEMBER_ID"))
                        .longValue();

        // 9. 가입 거절 감사 로그 저장
        saveJoinAuditLog(
                groupId,
                ownerId,
                applicantId,
                "JOIN_REJECT",
                "모임 가입 거절 (신청 ID: "
                        + requestId + ")"
        );

        // 10. 가입 거절 성공 시 신청자에게 알림
        notificationService.notifyMember(
                applicantId,
                NotifType.JOIN_RESULT,
                requestId,
                Map.of(
                        "group", String.valueOf(group.get("TITLE")),
                        "result", "거절"
                )
        );
    }

    // ==================================================
    // 모집 마감 (모임장 수동 마감: 정원의 절반 이상 충족 시)
    // ==================================================

    @Transactional
    public Map<String, Object> closeRecruitment(
            Long groupId,
            Long ownerId
    ) {
        if (groupId == null || groupId <= 0
                || ownerId == null || ownerId <= 0) {
            throw new IllegalArgumentException(
                    "모임 또는 회원 정보가 올바르지 않습니다."
            );
        }

        Map<String, Object> group = mapper.lockGroup(groupId);
        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        Long actualOwnerId =
                ((Number) group.get("OWNER_ID")).longValue();
        if (!actualOwnerId.equals(ownerId)) {
            throw new SecurityException(
                    "모임장만 모집을 마감할 수 있습니다."
            );
        }

        String status = String.valueOf(group.get("STATUS"));
        if (!"RECRUITING".equals(status)) {
            throw new IllegalStateException(
                    "모집 중인 모임만 마감할 수 있습니다."
            );
        }

        int maxMembers =
                ((Number) group.get("MAX_MEMBERS")).intValue();
        int currentMembers = mapper.countCurrentMembers(groupId);
        int minRequired = Math.max(2, (maxMembers + 1) / 2);

        if (currentMembers < minRequired) {
            throw new IllegalStateException(
                    "모집 마감은 정원의 절반 이상(최소 " + minRequired
                            + "명)이 모여야 가능합니다. (현재 "
                            + currentMembers + "/" + maxMembers + "명)"
            );
        }

        if (mapper.countVerifiedCurrentAccount(groupId) <= 0) {
            throw new IllegalStateException(
                    "모임 대표 계좌 소유 인증을 완료한 뒤 모집을 마감할 수 있습니다."
            );
        }

        String groupTitle = String.valueOf(group.get("TITLE"));
        int rejectedPendingCount = finalizeRecruitmentClose(
                groupId,
                ownerId,
                groupTitle,
                currentMembers,
                maxMembers,
                false
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        return Map.of(
                "groupId", groupId,
                "status", "ACTIVE",
                "currentMembers", currentMembers,
                "maxMembers", maxMembers,
                "rejectedPendingCount", rejectedPendingCount,
                "message", "모집을 마감하고 모임 운영을 시작했습니다."
        );
    }

    private int finalizeRecruitmentClose(
            Long groupId,
            Long ownerId,
            String groupTitle,
            int finalMembers,
            int maxMembers,
            boolean autoClosed
    ) {
        if (mapper.countVerifiedCurrentAccount(groupId) <= 0) {
            throw new IllegalStateException(
                    "모임 대표 계좌 소유 인증을 완료한 뒤 모임을 시작할 수 있습니다."
            );
        }

        int updated = mapper.closeRecruitment(groupId);
        if (updated != 1) {
            throw new IllegalStateException(
                    "모집 마감 처리에 실패했습니다."
            );
        }

        int rejectedCount = rejectPendingJoinRequests(
                groupId,
                ownerId,
                groupTitle,
                "모집 마감으로 거절"
        );

        String auditDesc = (autoClosed
                ? "정원 도달로 모집 자동 마감 및 운영 개시 ("
                : "모임장 모집 마감 및 운영 개시 (")
                + finalMembers + "/" + maxMembers + "명)";
        saveJoinAuditLog(
                groupId,
                ownerId,
                null,
                "RECRUIT_CLOSE",
                auditDesc
        );

        return rejectedCount;
    }

    /**
     * 대기 중 가입 신청을 만료·거절하고 신청자에게 결과 알림을 보낸다.
     * 모집 마감과 모집 취소가 같이 쓴다 (결과 문구만 다름).
     */
    private int rejectPendingJoinRequests(
            Long groupId,
            Long ownerId,
            String groupTitle,
            String resultText
    ) {
        mapper.expirePendingRequestsOnClose(groupId);

        List<Map<String, Object>> pendingRequests =
                mapper.findPendingRequestsForClose(groupId);
        if (pendingRequests == null || pendingRequests.isEmpty()) {
            return 0;
        }

        mapper.rejectAllPendingRequestsOnClose(groupId, ownerId);
        for (Map<String, Object> pending : pendingRequests) {
            Long pendingReqId =
                    ((Number) pending.get("JOIN_REQUEST_ID")).longValue();
            Long pendingMemberId =
                    ((Number) pending.get("MEMBER_ID")).longValue();
            notificationService.notifyMember(
                    pendingMemberId,
                    NotifType.JOIN_RESULT,
                    pendingReqId,
                    Map.of(
                            "group", groupTitle,
                            "result", resultText
                    )
            );
        }
        return pendingRequests.size();
    }

    // ==========================================
    // 모집 중 나가기 / 모집 취소
    // ==========================================

    /** 모집 중 모임에서 회원이 바로 나간다 (정산·동의 없음, 나중에 다시 가입 신청 가능) */
    @Transactional
    public Map<String, Object> leaveRecruitingGroup(
            Long groupId,
            Long memberId
    ) {
        Map<String, Object> group = lockRecruitingGroup(
                groupId,
                memberId,
                "모집 중인 모임에서만 바로 나갈 수 있어요. 운영 중인 모임은 탈퇴·정산 탭에서 신청해 주세요."
        );

        Long ownerId = ((Number) group.get("OWNER_ID")).longValue();
        if (ownerId.equals(memberId)) {
            throw new IllegalStateException(
                    "모임장은 나갈 수 없어요. 모집을 취소해 주세요."
            );
        }

        if (mapper.leaveRecruitingMember(groupId, memberId) != 1) {
            throw new SecurityException(
                    "이 모임에 참여 중인 회원이 아니에요."
            );
        }

        // 모집 중에도 수령 순서·승계 신청이 있을 수 있어 같이 정리한다
        mapper.rejectOpenPayoutRequestsOfMember(groupId, memberId);
        mapper.cancelPendingLeaderTransfersOfMember(groupId, memberId);

        notificationService.notifyMember(
                ownerId,
                NotifType.RECRUIT_MEMBER_LEFT,
                groupId,
                Map.of(
                        "group", String.valueOf(group.get("TITLE")),
                        "groupId", groupId
                )
        );

        saveJoinAuditLog(
                groupId,
                memberId,
                memberId,
                "RECRUIT_LEAVE",
                "모집 중 회원 나가기"
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        return Map.of(
                "groupId", groupId,
                "message", "모임에서 나갔어요."
        );
    }

    /** 모임장이 모집 중 모임을 취소(종료)한다 → DISSOLVED */
    @Transactional
    public Map<String, Object> cancelRecruitment(
            Long groupId,
            Long ownerId
    ) {
        Map<String, Object> group = lockRecruitingGroup(
                groupId,
                ownerId,
                "모집 중인 모임만 모집을 취소할 수 있어요."
        );

        Long actualOwnerId = ((Number) group.get("OWNER_ID")).longValue();
        if (!actualOwnerId.equals(ownerId)) {
            throw new SecurityException(
                    "모임장만 모집을 취소할 수 있어요."
            );
        }

        String groupTitle = String.valueOf(group.get("TITLE"));

        // 회원 알림은 상태를 바꾸기 전에 보낸다 (모임장 제외 ACTIVE 회원)
        notificationService.notifyGroup(
                groupId,
                NotifType.RECRUIT_CANCELLED,
                groupId,
                Map.of(
                        "group", groupTitle,
                        "groupId", groupId
                ),
                List.of(ownerId)
        );

        if (mapper.cancelRecruitingGroup(groupId) != 1) {
            throw new IllegalStateException(
                    "모집 취소 처리에 실패했어요."
            );
        }

        int rejectedPendingCount = rejectPendingJoinRequests(
                groupId,
                ownerId,
                groupTitle,
                "모집 취소로 거절"
        );

        mapper.rejectOpenPayoutRequestsOfGroup(groupId);
        mapper.cancelPendingLeaderTransfersOfGroup(groupId);
        mapper.retireGroupAccountsOnCancel(groupId);

        saveJoinAuditLog(
                groupId,
                ownerId,
                null,
                "RECRUIT_CANCEL",
                "모임장 모집 취소"
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        return Map.of(
                "groupId", groupId,
                "status", "DISSOLVED",
                "rejectedPendingCount", rejectedPendingCount,
                "message", "모집을 취소했어요."
        );
    }

    private Map<String, Object> lockRecruitingGroup(
            Long groupId,
            Long memberId,
            String notRecruitingMessage
    ) {
        if (groupId == null || groupId <= 0
                || memberId == null || memberId <= 0) {
            throw new IllegalArgumentException(
                    "모임 또는 회원 정보가 올바르지 않습니다."
            );
        }

        Map<String, Object> group = mapper.lockGroup(groupId);
        if (group == null) {
            throw new IllegalArgumentException(
                    "존재하지 않는 모임입니다."
            );
        }

        if (!"RECRUITING".equals(String.valueOf(group.get("STATUS")))) {
            throw new IllegalStateException(notRecruitingMessage);
        }
        return group;
    }
}
