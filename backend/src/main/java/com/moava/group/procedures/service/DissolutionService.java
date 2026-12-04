package com.moava.group.procedures.service;

import com.moava.common.util.NameMasker;
import com.moava.group.procedures.dto.DissolutionDTO;
import com.moava.group.procedures.mapper.DissolutionMapper;
import com.moava.group.search.event.GroupSearchSyncEvent;
import com.moava.notification.common.service.NotificationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class DissolutionService {

    private static final Set<String> VALID_STATUS_FILTERS = Set.of("PENDING", "APPROVED", "REJECTED");
    private static final String SETTLEMENT_REFERENCE_NOTICE =
            "확인된 납입액 합계를 활성 회원 수로 단순 나눈 참고치이며, 이미 지급된 곗돈과 중도 탈퇴 정산 내역은 반영되지 않아 실제 환급·정산 금액과 다를 수 있습니다.";

    private final DissolutionMapper dissolutionMapper;
    private final ApplicationEventPublisher eventPublisher;

    @Autowired
    public DissolutionService(DissolutionMapper dissolutionMapper, ApplicationEventPublisher eventPublisher) {
        this.dissolutionMapper = dissolutionMapper;
        this.eventPublisher = eventPublisher;
    }

    public DissolutionService(DissolutionMapper dissolutionMapper) {
        this(dissolutionMapper, null);
    }

    /**
     * 특정 모임의 해산 신청 현황 조회 (모임 운영 센터 현재 상태 배지 표시용)
     */
    @Transactional(readOnly = true)
    public DissolutionDTO.StatusResponse getGroupDissolutionStatus(Long groupId, Long memberId) {
        Map<String, Object> groupInfo = dissolutionMapper.selectGroupInfo(groupId);
        if (groupInfo == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "존재하지 않는 모임입니다.");
        }
        if (!isLeader(groupInfo, memberId)
                && (memberId == null || dissolutionMapper.countActiveMember(groupId, memberId) == 0)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "해당 모임의 활성 회원만 조회할 수 있습니다.");
        }
        DissolutionDTO.StatusResponse status = dissolutionMapper.selectLatestDissolutionByGroup(groupId);
        if (status == null) {
            return emptyStatusResponse(groupId, groupInfo);
        }
        populateRefundEstimate(status);
        if (!memberId.equals(status.getRequestedBy())) {
            status.setLeaderName(NameMasker.mask(status.getLeaderName()));
        }
        return status;
    }

    /**
     * 관리자 해산 목록 및 종료된 모임 기록 조회 (A04 화면용)
     */
    @Transactional(readOnly = true)
    public List<DissolutionDTO.StatusResponse> getAdminDissolutionList(Long adminId, String statusFilter) {
        requireActiveAdmin(adminId);
        String normalizedStatus = normalizeStatusFilter(statusFilter);
        List<DissolutionDTO.StatusResponse> list = dissolutionMapper.selectAdminDissolutionList(normalizedStatus);
        // 관리자 전용 감사 화면은 요청자를 실명으로 표시한다.
        for (DissolutionDTO.StatusResponse item : list) {
            populateRefundEstimate(item);
        }
        return list;
    }

    /**
     * 1. [신청] 모임장 -> DISSOLUTION_REQUEST(PENDING), GYE_GROUP.STATUS=DISSOLVE_PENDING,
     *    알림 발송, 건강도 12점 차감(DISSOLVE_PENDING 상태로 자동 반영), AUDIT_LOG(DISSOLVE_REQUEST)
     */
    @Transactional
    public String requestDissolution(Long groupId, Long authenticatedLeaderId, DissolutionDTO.RequestForm form) {
        if (form == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "해산 신청 정보를 입력해 주세요.");
        }
        Map<String, Object> groupInfo = dissolutionMapper.lockGroupForDissolution(groupId);
        if (groupInfo == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "존재하지 않는 모임입니다.");
        }

        Long ownerId = ((Number) groupInfo.get("OWNER_ID")).longValue();
        if (authenticatedLeaderId == null || !ownerId.equals(authenticatedLeaderId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "모임장만 해산을 신청할 수 있습니다.");
        }

        String currentGroupStatus = (String) groupInfo.get("STATUS");
        if (!"ACTIVE".equals(currentGroupStatus)
                || dissolutionMapper.selectPendingDissolutionByGroup(groupId) != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "운영 중인 모임만 해산을 신청할 수 있습니다.");
        }
        if (dissolutionMapper.countActiveWithdrawals(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 탈퇴 정산을 먼저 완료해 주세요.");
        }
        if (dissolutionMapper.countActivePayoutRequests(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 수령 순서 신청을 먼저 처리해 주세요.");
        }
        if (dissolutionMapper.countActiveLeaderTransfers(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 모임장 승계 절차를 먼저 완료하거나 취소해 주세요.");
        }
        if (dissolutionMapper.countPendingAccountChanges(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 계좌 변경 절차를 먼저 완료하거나 취소해 주세요.");
        }

        if (form.getReason() == null || form.getReason().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "해산 사유를 입력해 주세요.");
        }

        String cleanReason = form.getReason().trim();
        if (cleanReason.getBytes(StandardCharsets.UTF_8).length > 800) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "해산 사유는 800바이트 이하여야 합니다.");
        }
        String groupTitle = (String) groupInfo.get("TITLE");

        // 1) DISSOLUTION_REQUEST(PENDING) 생성
        dissolutionMapper.insertDissolutionRequest(groupId, authenticatedLeaderId, cleanReason);

        // 2) GYE_GROUP.STATUS = 'DISSOLVE_PENDING' 전환 (건강도 산출 시 -12점 차감 조건 활성화)
        if (dissolutionMapper.updateGroupStatus(groupId, "ACTIVE", "DISSOLVE_PENDING") == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "모임 상태가 변경되어 해산 신청을 완료할 수 없습니다.");
        }

        List<Long> adminIds = dissolutionMapper.selectActiveAdminIds();
        if (adminIds.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "해산 신청을 접수할 활성 관리자가 없습니다.");
        }
        for (Long adminId : adminIds) {
            dissolutionMapper.insertAdminNotification(
                    adminId,
                    "DISSOLVE_REQUEST",
                    "해산 승인 검토 요청",
                    "[" + groupTitle + "] 해산 신청이 접수되었습니다. 관리자 화면에서 사유를 확인해 주세요.",
                    "/admin/dissolve",
                    groupId
            );
        }

        // 4) AUDIT_LOG (DISSOLVE_REQUEST) 기록 (관리자 대시보드 및 해산 검토 알림 연동)
        dissolutionMapper.insertMemberAuditLog(
                groupId,
                authenticatedLeaderId,
                "DISSOLVE_REQUEST",
                "계모임 해산 신청 접수 (사유: " + cleanReason + ")"
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        return "관리자에게 해산 승인을 요청했습니다.";
    }

    /**
     * 2. [승인] ADMIN: 해당 모임 PAYMENT_PROOF STATUS != CONFIRMED 0건 검증 -> APPROVED,
     *    GYE_GROUP.STATUS=DISSOLVED, 전 회원 '해산 완료 · 정산 안내' 알림,
     *    ES 문서 삭제(TODO), DISSOLUTION_REQUEST.DECIDED_BY & AUDIT_LOG.ACTOR_ADMIN_ID 기록
     */
    @Transactional
    public String approveDissolutionByAdmin(Long groupId, Long adminId) {
        requireActiveAdmin(adminId);
        Map<String, Object> groupInfo = dissolutionMapper.lockGroupForDissolution(groupId);
        if (groupInfo == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "존재하지 않는 모임입니다.");
        }
        if (!"DISSOLVE_PENDING".equals(groupInfo.get("STATUS"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "해산 검토 대기 상태의 모임만 승인할 수 있습니다.");
        }

        Map<String, Object> pendingReq = dissolutionMapper.selectPendingDissolutionByGroup(groupId);
        if (pendingReq == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "관리자 검토 대기 중인 해산 신청 내역이 없습니다.");
        }

        // [예외 2] 미종결 증빙 존재(STATUS != 'CONFIRMED') 1건이라도 있으면 승인 차단
        int unconfirmedProofs = dissolutionMapper.countUnconfirmedProofs(groupId);
        if (unconfirmedProofs > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "확인 대기 증빙이 있어 승인할 수 없습니다.");
        }
        if (dissolutionMapper.countActiveWithdrawals(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 탈퇴 정산이 있어 승인할 수 없습니다.");
        }
        if (dissolutionMapper.countActivePayoutRequests(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 수령 순서 신청을 먼저 처리해 주세요.");
        }
        if (dissolutionMapper.countActiveLeaderTransfers(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 모임장 승계 절차가 있어 승인할 수 없습니다.");
        }
        if (dissolutionMapper.countPendingAccountChanges(groupId) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "진행 중인 계좌 변경 절차가 있어 승인할 수 없습니다.");
        }

        Long dissolutionRequestId = ((Number) pendingReq.get("DISSOLUTION_REQUEST_ID")).longValue();
        String groupTitle = (String) groupInfo.get("TITLE");

        // 1) DISSOLUTION_REQUEST: STATUS = 'APPROVED', DECIDED_BY = adminId(FK ADMIN), DECIDED_AT = SYSDATE
        if (dissolutionMapper.updateDissolutionDecision(
                groupId, dissolutionRequestId, "APPROVED", adminId) == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "해산 신청이 이미 처리되었습니다.");
        }

        // 2) GYE_GROUP: STATUS = 'DISSOLVED' 변경 및 활성/대기 계좌 RETIRED 전환
        if (dissolutionMapper.updateGroupStatus(groupId, "DISSOLVE_PENDING", "DISSOLVED") == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "모임 상태가 변경되어 해산을 승인할 수 없습니다.");
        }
        dissolutionMapper.retireGroupAccounts(groupId);
        dissolutionMapper.resolveOpenOverdueCasesByGroup(groupId);

        // 3) 전 회원 해산 완료 및 정산 안내 인앱 알림 발송
        //    (이미 지급된 곗돈과 중도 탈퇴 정산 내역이 반영되지 않은 단순 1/N 금액을 환급액처럼 노출하지 않는다.)
        List<Long> activeMembers = dissolutionMapper.selectActiveMemberIds(groupId);
        Long totalConfirmed = dissolutionMapper.selectTotalConfirmedProofAmount(groupId);
        long safeTotal = totalConfirmed != null ? totalConfirmed : 0L;
        int memberCount = activeMembers.size();
        String formattedTotal = NumberFormat.getNumberInstance(Locale.KOREA).format(safeTotal);

        for (Long memberId : activeMembers) {
            insertNotification(
                    memberId,
                    "DISSOLVED",
                    "모임 해산 완료 · 정산 안내",
                    "[" + groupTitle + "] 모임 해산이 최종 승인되었습니다. "
                            + "실제 환급·정산 금액은 이미 지급된 곗돈과 중도 탈퇴 정산 내역을 반영해 모임 정산 안내에서 최종 확인해 주세요.",
                    "/my-groups",
                    dissolutionRequestId
            );
        }

        // 4) Elasticsearch(ES) 모임 검색 인덱스 문서 삭제 연동 (커밋 후 DISSOLVED 감지 -> ES 문서 삭제)
        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        // 5) AUDIT_LOG (DISSOLVE_APPROVE) 기록 — ACTOR_ADMIN_ID에 기록 (ACTOR_MEMBER_ID는 NULL)
        dissolutionMapper.insertAdminAuditLog(
                groupId,
                adminId,
                "DISSOLVE_APPROVE",
                "계모임 해산 최종 승인 완료 (확인 납입 총액 참고치: " + formattedTotal
                        + "원, 활성 회원 " + memberCount + "명 — 실제 정산액 별도 확인)"
        );

        return "해산을 승인했어요.";
    }

    /**
     * 3. [반려] ADMIN: 해산 신청 반려 -> DISSOLUTION_REQUEST(REJECTED), GYE_GROUP(ACTIVE 복구)
     */
    @Transactional
    public String rejectDissolutionByAdmin(Long groupId, Long adminId, String rejectReason) {
        requireActiveAdmin(adminId);
        Map<String, Object> groupInfo = dissolutionMapper.lockGroupForDissolution(groupId);
        if (groupInfo == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "존재하지 않는 모임입니다.");
        }
        if (!"DISSOLVE_PENDING".equals(groupInfo.get("STATUS"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "해산 검토 대기 상태의 모임만 반려할 수 있습니다.");
        }

        Map<String, Object> pendingReq = dissolutionMapper.selectPendingDissolutionByGroup(groupId);
        if (pendingReq == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "관리자 검토 대기 중인 해산 신청 내역이 없습니다.");
        }

        Long dissolutionRequestId = ((Number) pendingReq.get("DISSOLUTION_REQUEST_ID")).longValue();
        String reasonText = (rejectReason != null && !rejectReason.trim().isEmpty())
                ? rejectReason.trim()
                : "정산 및 증빙 요건 미충족";
        if (reasonText.getBytes(StandardCharsets.UTF_8).length > 300) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "반려 사유는 300바이트 이하여야 합니다.");
        }

        // 1) DISSOLUTION_REQUEST: STATUS = 'REJECTED', DECIDED_BY = adminId
        if (dissolutionMapper.updateDissolutionDecision(
                groupId, dissolutionRequestId, "REJECTED", adminId) == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "해산 신청이 이미 처리되었습니다.");
        }

        // 2) GYE_GROUP: STATUS = 'ACTIVE' (운영 중 상태로 복귀)
        if (dissolutionMapper.updateGroupStatus(groupId, "DISSOLVE_PENDING", "ACTIVE") == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "모임 상태가 변경되어 해산을 반려할 수 없습니다.");
        }

        // 3) 신청 모임장에게 해산 반려 알림 발송
        Long leaderId = ((Number) pendingReq.get("REQUESTED_BY")).longValue();
        insertNotification(
                leaderId,
                "DISSOLVE_REJECTED",
                "계모임 해산 신청 반려 안내",
                "해산 신청이 반려되어 모임이 운영 중 상태로 유지됩니다. (반려 사유: " + reasonText + ")",
                "/procedures?groupId=" + groupId + "&tab=dissolve",
                dissolutionRequestId
        );

        // 4) AUDIT_LOG 기록 (ACTOR_ADMIN_ID)
        dissolutionMapper.insertAdminAuditLog(
                groupId,
                adminId,
                "DISSOLVE_REJECT",
                "계모임 해산 신청 반려 (사유: " + reasonText + ")"
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        return "해산 신청을 반려했어요.";
    }

    private void requireActiveAdmin(Long adminId) {
        if (adminId == null || dissolutionMapper.countActiveAdmin(adminId) == 0) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "활성 관리자만 해산을 처리할 수 있습니다.");
        }
    }

    private void insertNotification(
            Long memberId, String notifType, String title, String body, String linkPage, Long refId) {
        dissolutionMapper.insertNotification(
                memberId,
                notifType,
                NotificationService.cutBytes(title, 100),
                NotificationService.cutBytes(body, 500),
                NotificationService.cutBytes(linkPage, 100),
                refId
        );
    }

    private String normalizeStatusFilter(String statusFilter) {
        if (statusFilter == null || statusFilter.isBlank()) {
            return null;
        }
        String normalized = statusFilter.trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATUS_FILTERS.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "해산 상태 필터는 PENDING, APPROVED, REJECTED 중 하나여야 합니다.");
        }
        return normalized;
    }

    private boolean isLeader(Map<String, Object> groupInfo, Long memberId) {
        Object ownerId = groupInfo.get("OWNER_ID");
        return ownerId instanceof Number && memberId != null
                && ((Number) ownerId).longValue() == memberId.longValue();
    }

    private DissolutionDTO.StatusResponse emptyStatusResponse(Long groupId, Map<String, Object> groupInfo) {
        DissolutionDTO.StatusResponse empty = new DissolutionDTO.StatusResponse();
        empty.setGroupId(groupId);
        empty.setGroupTitle((String) groupInfo.get("TITLE"));
        empty.setGroupStatus((String) groupInfo.get("STATUS"));
        empty.setStatus("NONE");
        empty.setPerMemberRefundAmount(0L);
        empty.setSettlementNotice(SETTLEMENT_REFERENCE_NOTICE);
        return empty;
    }

    private void populateRefundEstimate(DissolutionDTO.StatusResponse item) {
        long total = item.getTotalConfirmedAmount() != null ? item.getTotalConfirmedAmount() : 0L;
        int count = item.getMemberCount() != null ? item.getMemberCount() : 0;
        item.setPerMemberRefundAmount(count > 0 ? (total / count) : 0L);
        item.setSettlementNotice(SETTLEMENT_REFERENCE_NOTICE);
    }
}