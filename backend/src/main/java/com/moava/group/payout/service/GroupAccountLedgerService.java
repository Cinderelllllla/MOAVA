package com.moava.group.payout.service;

import com.moava.common.util.NameMasker;
import com.moava.group.create.service.GroupAccountCrypto;
import com.moava.group.payout.dto.PayoutTransferDto;
import com.moava.group.payout.mapper.PayoutTransferMapper;
import com.moava.openbanking.codef.CodefBankCode;
import com.moava.openbanking.codef.CodefException;
import com.moava.openbanking.dto.KftcRecordDto;
import com.moava.openbanking.mapper.MockBankLedgerMapper;
import com.moava.openbanking.service.MockBankProvisionService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 모임 계좌(모의 은행 원장) 거래내역 조회.
 * GYE_ACCOUNT(CURRENT·VERIFIED)의 은행명 + 뒤4자리 + 해시로 모의 원장 모임장 계좌를 찾아,
 * 그 계좌의 입출금 내역을 모임장·ACTIVE 회원 모두에게 보여준다.
 */
@Slf4j
@Service
public class GroupAccountLedgerService {

    private static final int DEFAULT_SIZE = 10;
    private static final int MAX_SIZE = 50;

    private final PayoutTransferMapper mapper;
    private final MockBankLedgerMapper ledgerMapper;
    private final GroupAccountCrypto groupAccountCrypto;
    private final MockBankProvisionService provisionService;

    public GroupAccountLedgerService(PayoutTransferMapper mapper,
                                     MockBankLedgerMapper ledgerMapper,
                                     GroupAccountCrypto groupAccountCrypto,
                                     MockBankProvisionService provisionService) {
        this.mapper = mapper;
        this.ledgerMapper = ledgerMapper;
        this.groupAccountCrypto = groupAccountCrypto;
        this.provisionService = provisionService;
    }

    /** GET /api/v1/groups/{groupId}/account/transactions */
    @Transactional(readOnly = true)
    public PayoutTransferDto.LedgerResponse getLedger(long viewerId, long groupId, Integer rawPage, Integer rawSize) {
        if (groupId <= 0) {
            throw new PayoutReceiptException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "요청 값을 확인해 주세요.");
        }
        int page = rawPage == null || rawPage < 1 ? 1 : rawPage;
        int size = rawSize == null || rawSize < 1 ? DEFAULT_SIZE : Math.min(rawSize, MAX_SIZE);

        PayoutTransferDto.GroupRow group = mapper.selectGroup(groupId);
        if (group == null) {
            throw new PayoutReceiptException(HttpStatus.NOT_FOUND, "GROUP_NOT_FOUND", "모임을 찾을 수 없어요.");
        }
        boolean owner = group.getOwnerId() != null && group.getOwnerId() == viewerId;
        if (!owner && mapper.countActiveMember(groupId, viewerId) == 0) {
            throw new PayoutReceiptException(HttpStatus.FORBIDDEN, "NOT_GROUP_MEMBER", "모임 회원만 거래내역을 볼 수 있어요.");
        }

        if (!"VERIFIED".equalsIgnoreCase(group.getAccountVerifyStatus())) {
            return notLinked(page, size, "모임 계좌 인증이 완료되면 거래내역이 표시돼요.");
        }
        KftcRecordDto.AccountRecord account = resolveGroupAccount(group);
        if (account == null) {
            return notLinked(page, size, "모의 은행에 등록된 모임장 계좌와 연결되지 않아 거래내역을 볼 수 없어요.");
        }

        String fin = account.getFintechUseNum();
        int total = mapper.countLedger(groupId, fin);
        int totalPages = Math.max(1, (total + size - 1) / size);
        if (page > totalPages) {
            page = totalPages;
        }
        List<PayoutTransferDto.LedgerRow> rows = mapper.selectLedger(groupId, fin, (page - 1) * size, size);

        // 상대 계좌 소유자(USER_SEQ_NO) → 모임 회원 매핑
        Map<String, PayoutTransferDto.GroupMemberRow> memberBySeq = new HashMap<>();
        for (PayoutTransferDto.GroupMemberRow m : mapper.selectGroupMembers(groupId)) {
            memberBySeq.put(provisionService.deriveUserSeqNo(m.getMemberId()), m);
        }
        String ownerSeq = provisionService.deriveUserSeqNo(group.getOwnerId());
        if (!memberBySeq.containsKey(ownerSeq)) {
            PayoutTransferDto.GroupMemberRow ownerRow = new PayoutTransferDto.GroupMemberRow();
            ownerRow.setMemberId(group.getOwnerId());
            memberBySeq.put(ownerSeq, ownerRow);
        }

        List<PayoutTransferDto.LedgerItem> items = new ArrayList<>();
        for (PayoutTransferDto.LedgerRow r : rows) {
            PayoutTransferDto.GroupMemberRow m = r.getCounterpartyUserSeqNo() == null
                    ? null : memberBySeq.get(r.getCounterpartyUserSeqNo());
            boolean self = m != null && m.getMemberId() != null && m.getMemberId() == viewerId;
            String who;
            if (m != null) {
                String name = m.getMemberName() != null ? m.getMemberName() : r.getCounterpartyName();
                boolean isOwnerAccount = m.getMemberId() != null && m.getMemberId().equals(group.getOwnerId());
                String shown = (owner || self) ? safe(name) : NameMasker.mask(safe(name));
                who = (self ? "나 · " : isOwnerAccount ? "모임장 · " : "모임 회원 · ") + shown;
            } else {
                who = "모임 외 · " + NameMasker.mask(safe(r.getCounterpartyName()));
            }
            // 제목: 회차 + 종류 + 상대 (모임장은 실명, 일반 회원은 다른 회원 이름 가림, 본인은 "나")
            String nameShown = who.contains(" · ") ? who.substring(who.indexOf(" · ") + 3) : who;
            String personText = self ? "나" : nameShown;
            String title;
            if (r.getPayoutMemberId() != null) {
                Integer round = roundFromPrint(r.getPrintContent());
                title = (round != null ? round + "회차 " : "") + "곗돈 지급 · " + personText;
            } else if (r.getDuesRound() != null) {
                title = r.getDuesRound() + "회차 회비 · " + personText;
            } else {
                title = (r.getPrintContent() != null ? r.getPrintContent() : r.getInoutType()) + " · " + personText;
            }
            items.add(new PayoutTransferDto.LedgerItem(
                    r.getTxId() != null ? r.getTxId() : 0L,
                    r.getInoutType(),
                    r.getTranAmt() != null ? r.getTranAmt() : 0L,
                    r.getAfterBalanceAmt() != null ? r.getAfterBalanceAmt() : 0L,
                    r.getPrintContent(),
                    title,
                    who,
                    m != null,
                    self,
                    r.getTranAt()
            ));
        }

        return new PayoutTransferDto.LedgerResponse(
                true,
                null,
                account.getBankName(),
                maskAccountNo(account.getAccountNo()),
                account.getBalance(),
                items,
                page,
                size,
                total,
                totalPages
        );
    }

    /**
     * 모임 계좌(GYE_ACCOUNT) ↔ 모의 원장 계좌 매칭. 모임장 본인 소유의 ACTIVE 모임장 계좌만 인정한다.
     * 매칭 실패 시 null.
     */
    KftcRecordDto.AccountRecord resolveGroupAccount(PayoutTransferDto.GroupRow group) {
        if (group == null || group.getOwnerId() == null
                || isBlank(group.getAccountBankName()) || isBlank(group.getAccountLast4())
                || isBlank(group.getAccountNoHash())) {
            return null;
        }
        CodefBankCode bank;
        try {
            bank = CodefBankCode.resolve(group.getAccountBankName());
        } catch (CodefException e) {
            log.debug("[PAYOUT] 미지원 은행으로 모임 계좌 매칭 생략: groupId={}", group.getGroupId());
            return null;
        }
        List<KftcRecordDto.AccountRecord> candidates =
                ledgerMapper.findActiveLeaderAccountsByBankAndLast4(bank.getKftcCode(), group.getAccountLast4().trim());
        if (candidates == null) {
            return null;
        }
        // 회원 회비 이체 대상 조회(MockBankAccountService)와 같은 기준: 은행 + 뒤4자리 + 계좌번호 해시 일치.
        // 모임장 본인 명의 계좌를 우선하되, 모임장이 다른 로그인으로 등록한 모의 계좌여도 해시가 같으면 같은 계좌로 본다.
        String ownerSeq = provisionService.deriveUserSeqNo(group.getOwnerId());
        String expectedHash = group.getAccountNoHash().trim();
        KftcRecordDto.AccountRecord fallback = null;
        for (KftcRecordDto.AccountRecord c : candidates) {
            if (c == null || c.getAccountNo() == null) {
                continue;
            }
            String digits = c.getAccountNo().replaceAll("[^0-9]", "");
            if (digits.isEmpty()) {
                continue;
            }
            try {
                String hashed = groupAccountCrypto.hashAccountNumber(digits);
                if (hashed != null && expectedHash.equalsIgnoreCase(hashed.trim())) {
                    if (ownerSeq.equals(c.getUserSeqNo())) {
                        return c;
                    }
                    if (fallback == null) {
                        fallback = c;
                    }
                }
            } catch (RuntimeException e) {
                log.debug("[PAYOUT] 모임 계좌 해시 비교 실패: groupId={}", group.getGroupId());
            }
        }
        return fallback;
    }

    /** 지급 적요 "모아바 곗돈 지급 3회차"에서 회차 숫자 추출 (없으면 null) */
    private static Integer roundFromPrint(String print) {
        if (print == null) {
            return null;
        }
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d+)회차").matcher(print);
        return m.find() ? Integer.valueOf(m.group(1)) : null;
    }

    static String maskAccountNo(String accountNo) {
        if (accountNo == null) {
            return "";
        }
        String digits = accountNo.replaceAll("[^0-9]", "");
        if (digits.length() <= 4) {
            return "****" + digits;
        }
        return "****" + digits.substring(digits.length() - 4);
    }

    private static PayoutTransferDto.LedgerResponse notLinked(int page, int size, String message) {
        return new PayoutTransferDto.LedgerResponse(false, message, null, null, null, List.of(), page, size, 0, 1);
    }

    private static boolean isBlank(String v) {
        return v == null || v.isBlank();
    }

    private static String safe(String v) {
        return v == null || v.isBlank() ? "알 수 없음" : v;
    }
}
