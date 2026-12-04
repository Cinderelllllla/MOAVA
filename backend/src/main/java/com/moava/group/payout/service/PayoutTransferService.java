package com.moava.group.payout.service;

import com.moava.common.util.NameMasker;
import com.moava.group.payout.dto.PayoutReceiptTarget;
import com.moava.group.payout.dto.PayoutTransferDto;
import com.moava.group.payout.mapper.PayoutReceiptMapper;
import com.moava.group.payout.mapper.PayoutTransferMapper;
import com.moava.openbanking.client.OpenBankingProperties;
import com.moava.openbanking.dto.KftcRecordDto;
import com.moava.openbanking.mapper.KftcOpenBankingMapper;
import com.moava.openbanking.mapper.MockBankLedgerMapper;
import com.moava.openbanking.service.KftcSecurityGuard;
import com.moava.openbanking.service.MockBankProvisionService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * 곗돈 지급 이체: 모임 계좌(모의 원장) → 수령 회원의 모의 계좌.
 * <pre>
 * 지급액 = 월 납입액(GYE_GROUP.AMOUNT) × 현재 ACTIVE 회원 수
 * 순서: 사전 검증 → 수령 완료 표시(PayoutReceiptService, 그룹 행 락 + 기존 검증 재사용)
 *      → 계좌 락(핀테크번호 오름차순) → 잔액 차감/증액 → 거래내역 2건 → PAYOUT_TRANSFER → 감사 로그
 * 하나라도 실패하면 전체 롤백(수령 완료 표시 포함).
 * </pre>
 * 기존 이체 엔진(KftcOpenBankingService.withdrawTransfer)은 입금 계좌를 모임장 계좌로 제한하므로 건드리지 않고,
 * 같은 원장 매퍼만 재사용한다.
 */
@Slf4j
@Service
public class PayoutTransferService {

    private static final String AUDIT_EVENT_PAYOUT_TRANSFER = "PAYOUT_TRANSFER";
    private static final String BRANCH_NAME = "모아바모의점";

    private final PayoutTransferMapper mapper;
    private final PayoutReceiptMapper receiptMapper;
    private final PayoutReceiptService receiptService;
    private final GroupAccountLedgerService ledgerService;
    private final KftcOpenBankingMapper kftcMapper;
    private final MockBankLedgerMapper ledgerMapper;
    private final MockBankProvisionService provisionService;
    private final KftcSecurityGuard guard;
    private final OpenBankingProperties properties;

    public PayoutTransferService(PayoutTransferMapper mapper,
                                 PayoutReceiptMapper receiptMapper,
                                 PayoutReceiptService receiptService,
                                 GroupAccountLedgerService ledgerService,
                                 KftcOpenBankingMapper kftcMapper,
                                 MockBankLedgerMapper ledgerMapper,
                                 MockBankProvisionService provisionService,
                                 KftcSecurityGuard guard,
                                 OpenBankingProperties properties) {
        this.mapper = mapper;
        this.receiptMapper = receiptMapper;
        this.receiptService = receiptService;
        this.ledgerService = ledgerService;
        this.kftcMapper = kftcMapper;
        this.ledgerMapper = ledgerMapper;
        this.provisionService = provisionService;
        this.guard = guard;
        this.properties = properties;
    }

    /** GET /api/v1/groups/{groupId}/members/{memberId}/payout-transfer — 지급 미리보기 (모임장 전용) */
    @Transactional(readOnly = true)
    public PayoutTransferDto.PreviewResponse preview(long leaderId, long groupId, long memberId) {
        PayoutTransferDto.GroupRow group = loadGroupForLeader(leaderId, groupId, memberId);
        PayoutReceiptTarget target = receiptMapper.selectTarget(groupId, memberId);

        int activeCount = mapper.countActiveMembers(groupId);
        long monthly = group.getAmount() != null ? group.getAmount() : 0L;
        long amount = monthly * activeCount;

        KftcRecordDto.AccountRecord groupAcc = ledgerService.resolveGroupAccount(group);
        String recipientSeq = provisionService.deriveUserSeqNo(memberId);
        String lastPaidFin = groupAcc != null
                ? mapper.selectLastPaidFromFinNum(groupAcc.getFintechUseNum(), recipientSeq) : null;

        List<PayoutTransferDto.RecipientAccount> accounts = new ArrayList<>();
        List<KftcRecordDto.AccountRecord> found = ledgerMapper.findAccountsByUserSeqNo(recipientSeq);
        if (found != null) {
            for (KftcRecordDto.AccountRecord a : found) {
                if (a == null || !"ACTIVE".equals(a.getStatus())) {
                    continue;
                }
                if (groupAcc != null && groupAcc.getFintechUseNum().equals(a.getFintechUseNum())) {
                    continue;
                }
                accounts.add(new PayoutTransferDto.RecipientAccount(
                        a.getFintechUseNum(),
                        a.getBankName(),
                        GroupAccountLedgerService.maskAccountNo(a.getAccountNo()),
                        a.getFintechUseNum().equals(lastPaidFin)
                ));
            }
        }
        String defaultFin = accounts.stream().filter(PayoutTransferDto.RecipientAccount::lastPaidFrom)
                .map(PayoutTransferDto.RecipientAccount::fintechUseNum).findFirst()
                .orElse(accounts.isEmpty() ? null : accounts.get(0).fintechUseNum());

        String blocked = blockedReason(target, group, groupAcc, accounts, amount, groupId, memberId);

        return new PayoutTransferDto.PreviewResponse(
                memberId,
                target != null ? target.memberName() : null,
                target != null ? target.confirmedRoundNo() : null,
                monthly,
                activeCount,
                amount,
                groupAcc != null ? groupAcc.getBankName() : group.getAccountBankName(),
                groupAcc != null ? GroupAccountLedgerService.maskAccountNo(groupAcc.getAccountNo()) : null,
                groupAcc != null && groupAcc.getBalance() != null ? groupAcc.getBalance() : 0L,
                accounts,
                defaultFin,
                blocked
        );
    }

    /** POST /api/v1/groups/{groupId}/members/{memberId}/payout-transfer — 곗돈 지급 이체 + 수령 완료 표시 */
    @Transactional
    public PayoutTransferDto.TransferResponse transfer(long leaderId, long groupId, long memberId, String rawToFin) {
        String toFin = rawToFin == null ? "" : rawToFin.trim();
        if (toFin.isEmpty()) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "받을 계좌를 선택해 주세요.");
        }

        PayoutTransferDto.GroupRow group = loadGroupForLeader(leaderId, groupId, memberId);
        if (mapper.countPayoutTransfer(groupId, memberId) > 0) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "ALREADY_TRANSFERRED", "이미 곗돈을 지급한 회원이에요.");
        }

        KftcRecordDto.AccountRecord groupAcc = ledgerService.resolveGroupAccount(group);
        if (groupAcc == null || !"VERIFIED".equalsIgnoreCase(group.getAccountVerifyStatus())) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "GROUP_ACCOUNT_NOT_LINKED",
                    "모의 은행에 등록된 모임 계좌를 찾을 수 없어요.");
        }
        String fromFin = groupAcc.getFintechUseNum();
        if (fromFin.equals(toFin)) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_RECEIVE_ACCOUNT", "모임 계좌로는 지급할 수 없어요.");
        }

        String recipientSeq = provisionService.deriveUserSeqNo(memberId);
        KftcRecordDto.AccountRecord toAcc = kftcMapper.findAccountByFintechUseNum(toFin);
        if (toAcc == null || !recipientSeq.equals(toAcc.getUserSeqNo()) || !"ACTIVE".equals(toAcc.getStatus())) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_RECEIVE_ACCOUNT",
                    "받는 회원의 사용 가능한 모의 계좌가 아니에요.");
        }

        int activeCount = mapper.countActiveMembers(groupId);
        long amount = (group.getAmount() != null ? group.getAmount() : 0L) * activeCount;
        if (amount <= 0) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "INVALID_AMOUNT", "지급할 금액이 없어요.");
        }
        // 락 전 1차 잔액 확인 (수령 완료 표시·알림이 불필요하게 실행되지 않도록)
        if (groupAcc.getBalance() == null || groupAcc.getBalance() < amount) {
            throw insufficient(amount, groupAcc.getBalance());
        }

        // 기존 수령 완료 표시 로직 재사용: 그룹 행 락 + 모임장/해산/순서 확정/회원/중복/탈퇴 진행 검증 + 감사 로그 + 알림
        receiptService.markReceived(leaderId, groupId, memberId);

        // 데드락 방지: 핀테크번호 오름차순으로 비관적 락
        String firstFin = fromFin.compareTo(toFin) < 0 ? fromFin : toFin;
        String secondFin = fromFin.compareTo(toFin) < 0 ? toFin : fromFin;
        KftcRecordDto.AccountRecord first = kftcMapper.findAccountForUpdate(firstFin);
        KftcRecordDto.AccountRecord second = kftcMapper.findAccountForUpdate(secondFin);
        KftcRecordDto.AccountRecord wd = fromFin.equals(firstFin) ? first : second;
        KftcRecordDto.AccountRecord dps = fromFin.equals(firstFin) ? second : first;

        if (wd == null || !"ACTIVE".equals(wd.getStatus())) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "GROUP_ACCOUNT_NOT_LINKED", "모임 계좌가 거래 정지 상태예요.");
        }
        if (dps == null || !"ACTIVE".equals(dps.getStatus())) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_RECEIVE_ACCOUNT", "받는 계좌가 거래 정지 상태예요.");
        }
        if (wd.getBalance() == null || wd.getBalance() < amount) {
            throw insufficient(amount, wd.getBalance());
        }

        String bankTranId = guard.validateOrGenerateBankTranId(null, properties.getOrgCode());
        if (kftcMapper.countByBankTranId(bankTranId) > 0) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "RETRY", "잠시 후 다시 시도해 주세요.");
        }

        LocalDateTime now = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
        if (kftcMapper.debitAccountBalance(fromFin, amount, now) != 1) {
            throw insufficient(amount, wd.getBalance());
        }
        if (kftcMapper.creditAccountBalance(toFin, amount, now) != 1) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "TRANSFER_FAILED", "받는 계좌 입금에 실패했어요.");
        }
        long wdAfter = wd.getBalance() - amount;
        long dpsAfter = (dps.getBalance() != null ? dps.getBalance() : 0L) + amount;

        PayoutReceiptTarget target = receiptMapper.selectTarget(groupId, memberId);
        Integer roundNo = target != null ? target.confirmedRoundNo() : null;
        String roundText = roundNo != null ? " " + roundNo + "회차" : "";

        try {
            kftcMapper.insertTransaction(tx(bankTranId, fromFin, "출금", amount, wdAfter,
                    "모아바 곗돈 지급" + roundText, dps.getHolderName(), toFin, now));
            kftcMapper.insertTransaction(tx(bankTranId, toFin, "입금", amount, dpsAfter,
                    "모아바 곗돈 수령" + roundText, wd.getHolderName(), fromFin, now));
            mapper.insertPayoutTransfer(groupId, memberId, bankTranId, amount, fromFin, toFin, leaderId);
        } catch (DuplicateKeyException e) {
            throw new PayoutReceiptException(HttpStatus.CONFLICT, "ALREADY_TRANSFERRED", "이미 곗돈을 지급한 회원이에요.");
        }

        String maskedName = NameMasker.mask(target != null ? target.memberName() : null);
        receiptMapper.insertAuditLog(groupId, leaderId, memberId, AUDIT_EVENT_PAYOUT_TRANSFER,
                "곗돈 지급 이체: " + maskedName + roundText + " · " + String.format("%,d", amount) + "원 → "
                        + dps.getBankName() + " " + GroupAccountLedgerService.maskAccountNo(dps.getAccountNo()));

        log.info("[PAYOUT] 곗돈 지급 이체 완료: groupId={}, memberId={}, amt={}, bankTranId={}",
                groupId, memberId, amount, bankTranId);

        return new PayoutTransferDto.TransferResponse(
                memberId,
                amount,
                bankTranId,
                dps.getBankName(),
                GroupAccountLedgerService.maskAccountNo(dps.getAccountNo()),
                wdAfter,
                String.format("%,d", amount) + "원을 지급하고 수령 완료로 표시했어요."
        );
    }

    private PayoutTransferDto.GroupRow loadGroupForLeader(long leaderId, long groupId, long memberId) {
        if (groupId <= 0 || memberId <= 0) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "요청 값을 확인해 주세요.");
        }
        PayoutTransferDto.GroupRow group = mapper.selectGroup(groupId);
        if (group == null) {
            throw new PayoutReceiptException(HttpStatus.NOT_FOUND, "GROUP_NOT_FOUND", "모임을 찾을 수 없어요.");
        }
        if (group.getOwnerId() == null || group.getOwnerId() != leaderId) {
            throw new PayoutReceiptException(HttpStatus.FORBIDDEN, "LEADER_ONLY", "모임장만 곗돈을 지급할 수 있어요.");
        }
        return group;
    }

    private String blockedReason(PayoutReceiptTarget target,
                                 PayoutTransferDto.GroupRow group,
                                 KftcRecordDto.AccountRecord groupAcc,
                                 List<PayoutTransferDto.RecipientAccount> accounts,
                                 long amount,
                                 long groupId,
                                 long memberId) {
        if (target == null || !target.isActiveMember()) {
            return "이 모임에 참여 중인 회원이 아니에요.";
        }
        if (target.dissolved()) {
            return "해산된 모임이에요.";
        }
        if (!target.orderConfirmed()) {
            return "수령 순서가 확정된 뒤에 지급할 수 있어요.";
        }
        if (target.payoutReceived() || mapper.countPayoutTransfer(groupId, memberId) > 0) {
            return "이미 수령 완료로 표시된 회원이에요.";
        }
        if (receiptMapper.countActiveWithdrawal(groupId, memberId) > 0) {
            return "중도 탈퇴가 진행 중인 회원이에요.";
        }
        if (groupAcc == null || !"VERIFIED".equalsIgnoreCase(group.getAccountVerifyStatus())) {
            return "모의 은행에 등록된 모임 계좌를 찾을 수 없어요.";
        }
        if (accounts.isEmpty()) {
            return "받는 회원이 모의 은행에 등록한 계좌가 없어요.";
        }
        if (amount <= 0) {
            return "지급할 금액이 없어요.";
        }
        if (groupAcc.getBalance() == null || groupAcc.getBalance() < amount) {
            return "모임 계좌 잔액이 부족해요.";
        }
        return null;
    }

    private static PayoutReceiptException insufficient(long amount, Long balance) {
        long b = balance != null ? balance : 0L;
        return new PayoutReceiptException(HttpStatus.CONFLICT, "INSUFFICIENT_BALANCE",
                "모임 계좌 잔액이 부족해요. (필요 " + String.format("%,d", amount) + "원 · 잔액 " + String.format("%,d", b) + "원)");
    }

    private static KftcRecordDto.TransactionRecord tx(String bankTranId, String fin, String inout, long amt,
                                                      long after, String print, String cpName, String cpFin,
                                                      LocalDateTime now) {
        KftcRecordDto.TransactionRecord r = new KftcRecordDto.TransactionRecord();
        r.setBankTranId(bankTranId);
        r.setFintechUseNum(fin);
        r.setInoutType(inout);
        r.setTranAmt(amt);
        r.setAfterBalanceAmt(after);
        r.setPrintContent(print);
        r.setCounterpartyName(cpName);
        r.setCounterpartyFinNum(cpFin);
        r.setBranchName(BRANCH_NAME);
        r.setTranAt(now);
        return r;
    }
}
