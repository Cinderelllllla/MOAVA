package com.moava.group.payout.dto;

import lombok.Getter;
import lombok.Setter;

import java.util.List;

/** 곗돈 지급 이체 · 모임 계좌 거래내역 DTO 모음 */
public final class PayoutTransferDto {

    private PayoutTransferDto() {
    }

    // ---------- DB 조회 행 ----------

    @Getter @Setter
    public static class GroupRow {
        private Long groupId;
        private String title;
        private Long ownerId;
        private String status;
        private Long amount;
        private String accountBankName;
        private String accountLast4;
        private String accountNoHash;
        private String accountVerifyStatus;
    }

    @Getter @Setter
    public static class GroupMemberRow {
        private Long memberId;
        private String memberName;
        private String memberStatus;
    }

    @Getter @Setter
    public static class LedgerRow {
        private Long txId;
        private String inoutType;
        private Long tranAmt;
        private Long afterBalanceAmt;
        private String printContent;
        private String counterpartyName;
        private String counterpartyUserSeqNo;
        private String tranAt;
        /** 회비 입금이면 그 회원의 입금 순번(= 회비 회차) */
        private Integer duesRound;
        /** 곗돈 지급 출금이면 받은 회원 번호 */
        private Long payoutMemberId;
    }

    // ---------- 응답 ----------

    /** 거래내역 1줄. who: 화면 표시용 상대방 (모임 회원이면 마스킹된 이름, 본인이면 실명) */
    public record LedgerItem(
            long txId,
            String inoutType,
            long tranAmt,
            long afterBalanceAmt,
            String printContent,
            /** 화면 제목: "3회차 회비 · 홍길동" / "2회차 곗돈 지급 · 김철수" */
            String title,
            String who,
            boolean groupMember,
            boolean self,
            String tranAt
    ) {}

    public record LedgerResponse(
            boolean linked,
            String message,
            String bankName,
            String accountMasked,
            Long balance,
            List<LedgerItem> items,
            int page,
            int size,
            int totalCount,
            int totalPages
    ) {}

    /** 수령자 모의 계좌 후보 */
    public record RecipientAccount(
            String fintechUseNum,
            String bankName,
            String accountMasked,
            boolean lastPaidFrom
    ) {}

    public record PreviewResponse(
            long memberId,
            String memberName,
            Integer roundNo,
            long monthlyAmount,
            int activeMemberCount,
            long amount,
            String groupBankName,
            String groupAccountMasked,
            long groupBalance,
            List<RecipientAccount> recipientAccounts,
            String defaultFintechUseNum,
            String blockedReason
    ) {}

    @Getter @Setter
    public static class TransferRequest {
        private String toFintechUseNum;
    }

    public record TransferResponse(
            long memberId,
            long amount,
            String bankTranId,
            String toBankName,
            String toAccountMasked,
            long groupBalanceAfter,
            String message
    ) {}
}
