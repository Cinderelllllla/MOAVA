package com.moava.group.transfer.service;

import com.moava.group.account.dto.GroupAccountVerificationTarget;
import com.moava.group.account.dto.MockAccountLookupRow;
import com.moava.group.account.dto.MockBalanceTransferPlan;
import com.moava.group.account.mapper.GroupAccountMockLinkMapper;
import com.moava.group.account.mapper.GroupAccountTransferExecutionMapper;
import com.moava.group.account.mapper.GroupAccountTransferLockMapper;
import com.moava.group.account.service.GroupAccountBankCodeResolver;
import com.moava.group.account.service.MockBalanceTransferPlanner;
import com.moava.group.create.service.GroupAccountCrypto;
import com.moava.group.transfer.dto.LeaderTransferAccount;
import com.moava.group.transfer.mapper.LeaderTransferMapper;
import com.moava.openbanking.service.MockBankProvisionService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;

@Service
public class LeaderTransferAccountService {

    private static final String TRANSFER_ID_PREFIX = "MOAVAT0000U";

    private final LeaderTransferMapper transferMapper;
    private final GroupAccountMockLinkMapper mockLinkMapper;
    private final GroupAccountTransferLockMapper transferLockMapper;
    private final GroupAccountTransferExecutionMapper executionMapper;
    private final GroupAccountCrypto crypto;
    private final MockBankProvisionService provisionService;
    private final GroupAccountBankCodeResolver bankCodeResolver;
    private final MockBalanceTransferPlanner planner;

    public LeaderTransferAccountService(
            LeaderTransferMapper transferMapper,
            GroupAccountMockLinkMapper mockLinkMapper,
            GroupAccountTransferLockMapper transferLockMapper,
            GroupAccountTransferExecutionMapper executionMapper,
            GroupAccountCrypto crypto,
            MockBankProvisionService provisionService,
            GroupAccountBankCodeResolver bankCodeResolver,
            MockBalanceTransferPlanner planner
    ) {
        this.transferMapper = transferMapper;
        this.mockLinkMapper = mockLinkMapper;
        this.transferLockMapper = transferLockMapper;
        this.executionMapper = executionMapper;
        this.crypto = crypto;
        this.provisionService = provisionService;
        this.bankCodeResolver = bankCodeResolver;
        this.planner = planner;
    }

    public LeaderTransferAccount requireSelectableAccount(
            Long memberId,
            String fintechUseNum
    ) {
        if (fintechUseNum == null || !fintechUseNum.matches("[A-Za-z0-9]{1,24}")) {
            throw badRequest();
        }

        LeaderTransferAccount account = transferMapper.findOwnedTransferAccount(
                fintechUseNum,
                provisionService.deriveUserSeqNo(memberId)
        );
        validateSelectedAccount(account, memberId);
        return account;
    }

    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public void transferGroupAccount(
            Long groupId,
            Long transferId,
            Long oldOwnerId,
            Long newOwnerId,
            String fintechUseNum
    ) {
        LeaderTransferAccount selected = requireSelectableAccount(newOwnerId, fintechUseNum);
        GroupAccountVerificationTarget current = transferMapper.findCurrentAccountForTransfer(
                groupId, oldOwnerId
        );
        if (current == null || !Objects.equals(current.ownerId(), oldOwnerId)
                || !"CURRENT".equals(current.accountStatus())) {
            throw conflict("현재 모임 계좌를 확인할 수 없어 승계를 진행할 수 없습니다.");
        }

        String oldAccountNo = decryptCurrentAccount(current);
        String oldBankCode = bankCodeResolver.resolve(current.bankName());
        List<MockAccountLookupRow> sourceMatches = mockLinkMapper.findMockAccounts(
                oldBankCode, oldAccountNo
        );
        if (sourceMatches == null || sourceMatches.size() != 1) {
            throw conflict("기존 모임 계좌와 연결된 모의 계좌를 확인할 수 없습니다.");
        }
        MockAccountLookupRow source = sourceMatches.get(0);

        if (Objects.equals(source.fintechUseNum(), selected.fintechUseNum())) {
            throw conflict("기존 모임 계좌와 다른 계좌를 선택해 주세요.");
        }

        String oldUserSeqNo = provisionService.deriveUserSeqNo(oldOwnerId);
        LeaderTransferAccount ownedSource = transferMapper.findOwnedTransferAccount(
                source.fintechUseNum(), oldUserSeqNo
        );
        if (!sourceMatches(source, ownedSource)) {
            throw conflict("기존 모임 계좌의 소유자 정보를 확인할 수 없습니다.");
        }

        String userSeqNo = provisionService.deriveUserSeqNo(newOwnerId);
        LeaderTransferAccount lockedSource;
        LeaderTransferAccount lockedTarget;
        if (source.fintechUseNum().compareTo(selected.fintechUseNum()) < 0) {
            lockedSource = transferMapper.lockOwnedTransferAccount(
                    source.fintechUseNum(), oldUserSeqNo
            );
            lockedTarget = transferMapper.lockOwnedTransferAccount(
                    selected.fintechUseNum(), userSeqNo
            );
        } else {
            lockedTarget = transferMapper.lockOwnedTransferAccount(
                    selected.fintechUseNum(), userSeqNo
            );
            lockedSource = transferMapper.lockOwnedTransferAccount(
                    source.fintechUseNum(), oldUserSeqNo
            );
        }

        if (!sourceMatches(source, lockedSource)
                || !sameTarget(selected, lockedTarget)) {
            throw conflict("승계 계좌 정보가 변경되었습니다. 다시 확인해 주세요.");
        }

        MockAccountLookupRow sourceForPlan = new MockAccountLookupRow(
                lockedSource.fintechUseNum(),
                lockedSource.bankCode(),
                lockedSource.bankName(),
                lockedSource.accountNo(),
                lockedSource.balance(),
                lockedSource.status(),
                lockedSource.leaderYn()
        );
        MockAccountLookupRow targetForPlan = new MockAccountLookupRow(
                lockedTarget.fintechUseNum(),
                lockedTarget.bankCode(),
                lockedTarget.bankName(),
                lockedTarget.accountNo(),
                lockedTarget.balance(),
                lockedTarget.status(),
                "Y"
        );
        MockBalanceTransferPlan plan = planner.plan(sourceForPlan, targetForPlan);
        String bankTranId = transactionId(transferId);
        if (transferLockMapper.countTransferRecords(bankTranId) != 0) {
            throw conflict("이미 처리된 모의 잔액 이전 기록이 있습니다.");
        }

        if ("N".equals(lockedTarget.leaderYn())
                && executionMapper.markTransferAccountAsLeader(
                        lockedTarget.fintechUseNum(), userSeqNo
                ) != 1) {
            throw conflict("승계 계좌를 모임장 수취 계좌로 설정하지 못했습니다.");
        }

        transferMockBalance(plan, bankTranId);

        String targetAccountNo = normalizeAccountNumber(lockedTarget.accountNo());
        String accountHash = crypto.hashAccountNumber(targetAccountNo);
        if (transferMapper.countActiveAccountHash(accountHash) != 0) {
            throw conflict("선택한 계좌가 이미 다른 모임 계좌로 등록되어 있습니다.");
        }

        if (executionMapper.retireCurrentAccount(groupId, current.gyeAccountId()) != 1) {
            throw conflict("기존 모임 계좌를 종료하지 못했습니다.");
        }

        int keyVersion = crypto.keyVersion();
        int inserted = transferMapper.insertTransferAccount(
                transferMapper.nextAccountId(),
                groupId,
                lockedTarget.bankName(),
                crypto.encrypt(lockedTarget.holderName(), keyVersion),
                crypto.encrypt(targetAccountNo, keyVersion),
                targetAccountNo.substring(targetAccountNo.length() - 4),
                accountHash,
                keyVersion,
                newOwnerId
        );
        if (inserted != 1) {
            throw conflict("새 모임 계좌 등록에 실패했습니다.");
        }
    }

    private void validateSelectedAccount(LeaderTransferAccount account, Long memberId) {
        if (account == null || !"ACTIVE".equals(account.status())
                || !Objects.equals(account.userSeqNo(), provisionService.deriveUserSeqNo(memberId))) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "본인 소유의 활성 인증 계좌만 승계 계좌로 선택할 수 있습니다."
            );
        }
        String number = normalizeAccountNumber(account.accountNo());
        if (account.holderName() == null || account.holderName().isBlank()) {
            throw conflict("선택한 계좌의 예금주 정보를 확인할 수 없습니다.");
        }
        String resolvedBankCode = bankCodeResolver.resolve(account.bankName());
        if (!resolvedBankCode.equals(account.bankCode())) {
            throw conflict("선택한 계좌의 은행 정보가 일치하지 않습니다.");
        }
        if (!number.matches("[0-9]{8,30}")) {
            throw conflict("선택한 계좌번호 정보가 올바르지 않습니다.");
        }
    }

    private String decryptCurrentAccount(GroupAccountVerificationTarget current) {
        if (current.keyVer() == null || current.keyVer() < 1) {
            throw conflict("현재 모임 계좌의 암호화 정보를 확인할 수 없습니다.");
        }
        String accountNo = normalizeAccountNumber(
                crypto.decrypt(current.accountNoEnc(), current.keyVer())
        );
        if (!accountNo.matches("[0-9]{8,30}")
                || current.accountNoLast4() == null
                || !accountNo.endsWith(current.accountNoLast4())) {
            throw conflict("현재 모임 계좌 정보가 올바르지 않습니다.");
        }
        return accountNo;
    }

    private void transferMockBalance(MockBalanceTransferPlan plan, String bankTranId) {
        BigDecimal amount = plan.transferAmount();
        if (amount.signum() > 0) {
            requireOne(executionMapper.debit(
                    plan.sourceFintechUseNum(), amount, plan.sourceBalanceAfter()
            ), "기존 모임 계좌 잔액 이전 실패");
            requireOne(executionMapper.credit(
                    plan.targetFintechUseNum(),
                    plan.targetBalanceAfter().subtract(amount),
                    plan.targetBalanceAfter()
            ), "승계 계좌 잔액 이전 실패");
            requireOne(executionMapper.insertLeaderTransferRecord(
                    bankTranId, plan.sourceFintechUseNum(), "출금", amount,
                    plan.sourceBalanceAfter(), plan.targetFintechUseNum()
            ), "모임장 승계 출금 기록 저장 실패");
            requireOne(executionMapper.insertLeaderTransferRecord(
                    bankTranId, plan.targetFintechUseNum(), "입금", amount,
                    plan.targetBalanceAfter(), plan.sourceFintechUseNum()
            ), "모임장 승계 입금 기록 저장 실패");
        }
    }

    private static boolean sourceMatches(
            MockAccountLookupRow expected,
            LeaderTransferAccount actual
    ) {
        return actual != null
                && Objects.equals(expected.fintechUseNum(), actual.fintechUseNum())
                && Objects.equals(expected.bankCode(), actual.bankCode())
                && Objects.equals(expected.bankName(), actual.bankName())
                && Objects.equals(expected.accountNo(), actual.accountNo())
                && Objects.equals(expected.status(), actual.status())
                && Objects.equals(expected.leaderYn(), actual.leaderYn());
    }

    private static boolean sameTarget(
            LeaderTransferAccount expected,
            LeaderTransferAccount actual
    ) {
        return actual != null
                && Objects.equals(expected.fintechUseNum(), actual.fintechUseNum())
                && Objects.equals(expected.bankCode(), actual.bankCode())
                && Objects.equals(expected.bankName(), actual.bankName())
                && Objects.equals(expected.accountNo(), actual.accountNo())
                && Objects.equals(expected.holderName(), actual.holderName())
                && Objects.equals(expected.userSeqNo(), actual.userSeqNo())
                && Objects.equals(expected.status(), actual.status())
                && Objects.equals(expected.leaderYn(), actual.leaderYn());
    }

    private static String normalizeAccountNumber(String accountNo) {
        return accountNo == null ? "" : accountNo.replaceAll("[^0-9]", "");
    }

    private static String transactionId(Long transferId) {
        if (transferId == null || transferId <= 0) {
            throw new IllegalArgumentException("승계 신청 ID가 올바르지 않습니다.");
        }
        String suffix = Long.toString(transferId, 36).toUpperCase();
        if (suffix.length() > 9) {
            throw new IllegalStateException("승계 이체 식별번호 생성 범위를 초과했습니다.");
        }
        return TRANSFER_ID_PREFIX + "0".repeat(9 - suffix.length()) + suffix;
    }

    private static void requireOne(int count, String message) {
        if (count != 1) throw conflict(message);
    }

    private static ResponseStatusException badRequest() {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "승계받을 계좌를 선택해 주세요."
        );
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
