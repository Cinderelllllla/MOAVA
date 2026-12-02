package com.moava.group.transfer.service;

import com.moava.common.util.NameMasker;
import com.moava.group.search.event.GroupSearchSyncEvent;
import com.moava.group.transfer.dto.LeaderTransferDtos.*;
import com.moava.group.transfer.mapper.LeaderTransferMapper;
import com.moava.notification.common.domain.NotifType;
import com.moava.notification.common.service.NotificationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
public class LeaderTransferService {

    private final LeaderTransferMapper mapper;
    private final LeaderTransferAccountService accountService;
    private final ApplicationEventPublisher eventPublisher;
    private final NotificationService notificationService;

    @Autowired
    public LeaderTransferService(
            LeaderTransferMapper mapper,
            LeaderTransferAccountService accountService,
            ApplicationEventPublisher eventPublisher,
            NotificationService notificationService
    ) {
        this.mapper = mapper;
        this.accountService = accountService;
        this.eventPublisher = eventPublisher;
        this.notificationService = notificationService;
    }

    public LeaderTransferService(
            LeaderTransferMapper mapper,
            ApplicationEventPublisher eventPublisher
    ) {
        this(mapper, null, eventPublisher, null);
    }

    public LeaderTransferService(
            LeaderTransferMapper mapper
    ) {
        this(mapper, null, null, null);
    }

    private static Long number(
            Map<String, Object> row,
            String key
    ) {
        Object value = row.get(key);

        return value == null
                ? null
                : ((Number) value).longValue();
    }

    private static String str(
            Map<String, Object> row,
            String key
    ) {
        Object value = row.get(key);

        return value == null
                ? null
                : value.toString();
    }

    private static String groupTitle(
            Map<String, Object> group,
            Long groupId
    ) {
        String title = str(group, "TITLE");
        return (title == null || title.isBlank())
                ? "모임 #" + groupId
                : title;
    }

    private static ResponseStatusException conflict(
            String message
    ) {
        return new ResponseStatusException(
                HttpStatus.CONFLICT,
                message
        );
    }

    private static void validId(Long id) {
        if (id == null || id <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "올바른 ID가 필요합니다."
            );
        }
    }

    // =========================================
    // 모임 잠금 및 상태 검증
    // =========================================

    private Map<String, Object> group(Long groupId) {
        validId(groupId);

        Map<String, Object> row =
                mapper.lockGroup(groupId);

        return validateTransferableGroup(row);
    }

    private Map<String, Object> validateTransferableGroup(Map<String, Object> row) {
        if (row == null) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "모임을 찾을 수 없습니다."
            );
        }

        String status = str(row, "STATUS");

        if (!List.of("RECRUITING", "ACTIVE")
                .contains(status)) {
            throw conflict(
                    "해산 중 또는 종료된 모임에서는 승계할 수 없습니다."
            );
        }

        return row;
    }

    private void requireActiveMember(
            Long groupId,
            Long memberId
    ) {
        validId(memberId);

        if (mapper.countActive(groupId, memberId) != 1) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "해당 모임의 활성 회원이 아닙니다."
            );
        }
    }

    private Map<String, Object> pending(
            Long groupId,
            Long transferId
    ) {
        Map<String, Object> row =
                mapper.findPending(groupId);

        if (
                row == null ||
                !transferId.equals(
                        number(row, "TRANSFER_ID")
                )
        ) {
            throw conflict(
                    "진행 중인 승계 신청이 아닙니다."
            );
        }

        return row;
    }

    private void audit(
            Long groupId,
            Long actorId,
            Long targetId,
            String eventType,
            String description
    ) {
        int changed = mapper.audit(
                groupId,
                actorId,
                targetId,
                eventType,
                description
        );

        if (changed != 1) {
            throw conflict(
                    "감사 로그 저장에 실패했습니다."
            );
        }
    }

    // =========================================
    // 승계 현황 응답
    // =========================================

    private StatusResponse statusUnderLock(
            Long groupId,
            Long memberId,
            Map<String, Object> group
    ) {
        requireActiveMember(groupId, memberId);

        Long ownerId = number(group, "OWNER_ID");

        boolean isOwner =
                Objects.equals(ownerId, memberId);

        Map<String, Object> request =
                mapper.findPending(groupId);

        List<MemberOption> candidates =
                isOwner
                        ? mapper.candidates(
                                groupId,
                                ownerId
                        ).stream()
                                .map(candidate -> new MemberOption(
                                        candidate.memberId(),
                                        candidate.memberId().equals(memberId)
                                                ? candidate.name()
                                                : NameMasker.mask(candidate.name())
                                ))
                                .toList()
                        : List.of();

        if (request == null) {
            return new StatusResponse(
                    groupId,
                    null,
                    ownerId,
                    null,
                    "NONE",
                    false,
                    false,
                    isOwner,
                    null,
                    false,
                    0,
                    0,
                    0,
                    0,
                    false,
                    null,
                    null,
                    candidates,
                    null,
                    null
            );
        }

        Long transferId =
                number(request, "TRANSFER_ID");

        Long targetId =
                number(request, "TO_MEMBER_ID");

        boolean targetAccepted =
                "Y".equals(
                        str(request, "ACCEPTED_YN")
                );

        boolean isTarget =
                memberId.equals(targetId);

        String myConsent =
                mapper.myConsent(
                        groupId,
                        transferId,
                        memberId
                );

        int totalMembers =
                mapper.countActiveAll(groupId);

        int agreedMembers =
                mapper.countAgreed(
                        groupId,
                        transferId
                );

        int rejectedMembers =
                mapper.countRejected(
                        groupId,
                        transferId
                );

        int pendingMembers =
                Math.max(
                        totalMembers
                                - agreedMembers
                                - rejectedMembers,
                        0
                );

        String accountBankName = str(request, "TO_BANK_NAME");
        String accountMasked = str(request, "TO_ACCOUNT_MASKED");
        boolean accountAvailable =
                targetAccepted
                && str(request, "TO_FINTECH_USE_NUM") != null
                && accountBankName != null
                && accountMasked != null;

        boolean canConfirm =
                accountAvailable
                && totalMembers >= 2
                && agreedMembers == totalMembers
                && rejectedMembers == 0
                && mapper.countActive(
                        groupId,
                        ownerId
                ) == 1
                && mapper.countActive(
                        groupId,
                        targetId
                ) == 1
                && Objects.equals(ownerId,
                        number(
                                request,
                                "FROM_MEMBER_ID"
                        )
                );

        boolean canConsent =
                accountAvailable
                && myConsent == null;

        return new StatusResponse(
                groupId,
                transferId,
                ownerId,
                targetId,
                "PENDING",
                targetAccepted,
                isTarget,
                isOwner,
                myConsent,
                canConsent,
                totalMembers,
                agreedMembers,
                rejectedMembers,
                pendingMembers,
                canConfirm,
                accountBankName,
                accountMasked,
                candidates,
                NameMasker.mask(str(request, "FROM_MEMBER_NAME")),
                NameMasker.mask(str(request, "TO_MEMBER_NAME"))
        );
    }

    // =========================================
    // GET 승계 현황
    // =========================================

    @Transactional(readOnly = true)
    public StatusResponse status(
            Long groupId,
            Long memberId
    ) {
        validId(groupId);
        Map<String, Object> group =
                mapper.findGroup(groupId);
        group = validateTransferableGroup(group);

        return statusUnderLock(
                groupId,
                memberId,
                group
        );
    }

    // =========================================
    // POST 승계 신청
    // =========================================

    @Transactional
    public StatusResponse request(
            Long groupId,
            Long actorId,
            CreateRequest request
    ) {
        Map<String, Object> group =
                group(groupId);

        requireActiveMember(groupId, actorId);

        Long ownerId =
                number(group, "OWNER_ID");

        if (!actorId.equals(ownerId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "모임장만 승계를 신청할 수 있습니다."
            );
        }

        if (request == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "승계 대상 회원을 지정해 주세요."
            );
        }

        Long targetId = request.toMemberId();

        validId(targetId);

        if (actorId.equals(targetId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "자신에게 승계할 수 없습니다."
            );
        }

        requireActiveMember(groupId, targetId);

        if (mapper.countActiveWithdrawal(groupId, actorId) > 0) {
            throw conflict(
                    "중도 탈퇴가 진행 중인 모임장은 승계를 신청할 수 없습니다."
            );
        }

        if (mapper.countActiveWithdrawal(groupId, targetId) > 0) {
            throw conflict(
                    "중도 탈퇴가 진행 중인 회원에게는 승계를 신청할 수 없습니다."
            );
        }

        if (mapper.findPending(groupId) != null) {
            throw conflict(
                    "이미 진행 중인 승계 신청이 있습니다."
            );
        }

        Long transferId = mapper.nextId();

        if (
                mapper.create(
                        transferId,
                        groupId,
                        actorId,
                        targetId
                ) != 1
        ) {
            throw conflict(
                    "승계 신청 생성에 실패했습니다."
            );
        }

        audit(
                groupId,
                actorId,
                targetId,
                "LEADER_TRANSFER_REQUEST",
                "승계 신청 ID=" + transferId
        );

        if (notificationService != null) {
            String title = groupTitle(group, groupId);
            notificationService.notifyMember(
                    targetId,
                    NotifType.CONSENT_REQ,
                    transferId,
                    Map.of(
                            "group", title,
                            "item", "모임장 승계 수락",
                            "deadline", "수락 기한 내",
                            "groupId", groupId
                    )
            );
        }

        return statusUnderLock(
                groupId,
                actorId,
                group
        );
    }

    // =========================================
    // POST 대상 회원 수락 / 거절
    // =========================================

    @Transactional
    public StatusResponse decide(
            Long groupId,
            Long transferId,
            Long actorId,
            DecisionRequest decision
    ) {
        Map<String, Object> group =
                group(groupId);

        requireActiveMember(groupId, actorId);
        validId(transferId);

        Map<String, Object> request =
                pending(groupId, transferId);

        Long targetId =
                number(request, "TO_MEMBER_ID");

        if (!actorId.equals(targetId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "승계 대상 회원만 수락할 수 있습니다."
            );
        }

        if (
                decision == null ||
                decision.accepted() == null
        ) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "수락 여부가 필요합니다."
            );
        }

        if (
                "Y".equals(
                        str(request, "ACCEPTED_YN")
                )
        ) {
            throw conflict(
                    "이미 승계를 수락했습니다."
            );
        }

        if (decision.accepted()) {

            if (accountService == null) {
                throw conflict("승계 계좌 인증 기능을 사용할 수 없습니다.");
            }
            accountService.requireSelectableAccount(
                    actorId,
                    decision.fintechUseNum()
            );

            if (
                    mapper.accept(
                            transferId,
                            groupId,
                            decision.fintechUseNum()
                    ) != 1
            ) {
                throw conflict(
                        "승계 수락 처리에 실패했습니다."
                );
            }

            audit(
                    groupId,
                    actorId,
                    actorId,
                    "LEADER_TRANSFER_ACCEPT",
                    "승계 대상 수락 ID=" + transferId
            );

            if (notificationService != null) {
                String title = groupTitle(group, groupId);
                notificationService.notifyGroup(
                        groupId,
                        NotifType.CONSENT_REQ,
                        transferId,
                        Map.of(
                                "group", title,
                                "item", "모임장 승계",
                                "deadline", "기한 내",
                                "groupId", groupId
                        ),
                        List.of()
                );
            }

        } else {

            if (
                    mapper.cancel(
                            transferId,
                            groupId
                    ) != 1
            ) {
                throw conflict(
                        "승계 거절 처리에 실패했습니다."
                );
            }

            audit(
                    groupId,
                    actorId,
                    actorId,
                    "LEADER_TRANSFER_CANCEL",
                    "승계 대상 거절 ID=" + transferId
            );

            if (notificationService != null) {
                Long ownerId = number(group, "OWNER_ID");
                if (ownerId != null) {
                    notificationService.notifyMember(
                            ownerId,
                            NotifType.CONSENT_RESULT,
                            transferId,
                            Map.of(
                                    "group", groupTitle(group, groupId),
                                    "item", "모임장 승계",
                                    "result", "부결",
                                    "detail", "대상 회원이 승계를 거절했습니다.",
                                    "groupId", groupId
                            )
                    );
                }
            }
        }

        return statusUnderLock(
                groupId,
                actorId,
                group
        );
    }

    // =========================================
    // POST 활성 회원 동의 / 거절
    // =========================================

    @Transactional
    public StatusResponse consent(
            Long groupId,
            Long transferId,
            Long actorId,
            ConsentRequest consent
    ) {
        Map<String, Object> group =
                group(groupId);

        requireActiveMember(groupId, actorId);
        validId(transferId);

        Map<String, Object> request =
                pending(groupId, transferId);

        if (
                !"Y".equals(
                        str(request, "ACCEPTED_YN")
                )
        ) {
            throw conflict(
                    "승계 대상 회원의 수락이 먼저 필요합니다."
            );
        }

        if (
                consent == null ||
                consent.agreed() == null
        ) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "동의 여부가 필요합니다."
            );
        }

        if (
                mapper.myConsent(
                        groupId,
                        transferId,
                        actorId
                ) != null
        ) {
            throw conflict(
                    "이미 동의 또는 거절했습니다."
            );
        }

        String agreedYn =
                consent.agreed() ? "Y" : "N";

        if (
                mapper.recordConsent(
                        transferId,
                        groupId,
                        actorId,
                        agreedYn
                ) != 1
        ) {
            throw conflict(
                    "동의 저장에 실패했습니다."
            );
        }

        Long targetId =
                number(request, "TO_MEMBER_ID");

        audit(
                groupId,
                actorId,
                targetId,
                "LEADER_TRANSFER_CONSENT",
                "승계 동의 ID="
                        + transferId
                        + ", 응답="
                        + agreedYn
        );

        // 한 명이라도 거절하면 현재 신청 종료
        if (!consent.agreed()) {

            if (
                    mapper.cancel(
                            transferId,
                            groupId
                    ) != 1
            ) {
                throw conflict(
                        "거절에 따른 신청 종료에 실패했습니다."
                );
            }

            audit(
                    groupId,
                    actorId,
                    targetId,
                    "LEADER_TRANSFER_CANCEL",
                    "회원 거절로 신청 종료 ID="
                            + transferId
            );
        }

        return statusUnderLock(
                groupId,
                actorId,
                group
        );
    }

    // =========================================
    // POST 기존 모임장 신청 취소
    // =========================================

    @Transactional
    public StatusResponse cancel(
            Long groupId,
            Long transferId,
            Long actorId
    ) {
        Map<String, Object> group =
                group(groupId);

        requireActiveMember(groupId, actorId);
        validId(transferId);

        if (
                !actorId.equals(
                        number(group, "OWNER_ID")
                )
        ) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "모임장만 신청을 취소할 수 있습니다."
            );
        }

        pending(groupId, transferId);

        if (
                mapper.cancel(
                        transferId,
                        groupId
                ) != 1
        ) {
            throw conflict(
                    "승계 신청 취소에 실패했습니다."
            );
        }

        audit(
                groupId,
                actorId,
                null,
                "LEADER_TRANSFER_CANCEL",
                "모임장 신청 취소 ID="
                        + transferId
        );

        return statusUnderLock(
                groupId,
                actorId,
                group
        );
    }

    // =========================================
    // POST 승계 최종 확정
    // =========================================

    @Transactional
    public StatusResponse confirm(
            Long groupId,
            Long transferId,
            Long actorId
    ) {
        Map<String, Object> group =
                group(groupId);

        requireActiveMember(groupId, actorId);
        validId(transferId);

        Long ownerId =
                number(group, "OWNER_ID");

        if (!actorId.equals(ownerId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "기존 모임장만 승계를 확정할 수 있습니다."
            );
        }

        Map<String, Object> request =
                pending(groupId, transferId);

        StatusResponse before =
                statusUnderLock(
                        groupId,
                        actorId,
                        group
                );

        if (!before.canConfirm()) {
            throw conflict(
                    "승계 대상 수락과 활성 회원 전원 동의가 필요합니다."
            );
        }

        Long targetId =
                number(request, "TO_MEMBER_ID");

        if (
                mapper.countActiveWithdrawal(groupId, actorId) > 0 ||
                mapper.countActiveWithdrawal(groupId, targetId) > 0
        ) {
            throw conflict(
                    "중도 탈퇴가 진행 중인 회원이 포함되어 승계를 확정할 수 없습니다."
            );
        }

        String targetFintechUseNum = str(request, "TO_FINTECH_USE_NUM");
        if (accountService == null || targetFintechUseNum == null) {
            throw conflict("승계 대상 계좌가 확인되지 않았습니다.");
        }

        accountService.transferGroupAccount(
                groupId,
                transferId,
                actorId,
                targetId,
                targetFintechUseNum
        );

        // 계좌 이전과 함께 모임장 정보를 변경한다.
        if (
                mapper.changeOwner(
                        groupId,
                        actorId,
                        targetId
                ) != 1
        ) {
            throw conflict(
                    "모임장 정보가 변경되어 승계를 확정할 수 없습니다."
            );
        }

        mapper.retirePendingAccountChange(groupId);

        if (
                mapper.confirm(
                        transferId,
                        groupId
                ) != 1
        ) {
            throw conflict(
                    "승계 확정 상태 변경에 실패했습니다."
            );
        }

        audit(
                groupId,
                actorId,
                targetId,
                "LEADER_TRANSFER_CONFIRM",
                "모임장 권한 승계 확정 ID="
                        + transferId
        );

        if (eventPublisher != null) {
            eventPublisher.publishEvent(new GroupSearchSyncEvent(groupId));
        }

        if (notificationService != null) {
            notificationService.notifyGroup(
                    groupId,
                    NotifType.CONSENT_RESULT,
                    transferId,
                    Map.of(
                            "group", groupTitle(group, groupId),
                            "item", "모임장 승계",
                            "result", "확정",
                             "detail", "새 모임장과 모임 계좌가 함께 인계되었습니다.",
                            "groupId", groupId
                    ),
                    List.of()
            );
        }

        // 변경 완료 후 최신 모임장 정보 반환
        return statusUnderLock(
                groupId,
                actorId,
                mapper.lockGroup(groupId)
        );
    }
}
