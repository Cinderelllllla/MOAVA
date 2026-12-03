package com.moava.group.payout.controller;

import com.moava.common.response.ApiResponse;
import com.moava.group.payout.dto.PayoutTransferDto;
import com.moava.group.payout.service.GroupAccountLedgerService;
import com.moava.group.payout.service.PayoutTransferService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * 곗돈 지급 이체 · 모임 계좌 거래내역 API.
 * <pre>
 * GET  /api/v1/groups/{groupId}/members/{memberId}/payout-transfer   지급 미리보기 (모임장)
 * POST /api/v1/groups/{groupId}/members/{memberId}/payout-transfer   지급 이체 + 수령 완료 표시 (모임장)
 * GET  /api/v1/groups/{groupId}/account/transactions?page&size       모임 계좌 거래내역 (모임장·ACTIVE 회원)
 * </pre>
 */
@RestController
@RequestMapping("/api/v1/groups/{groupId}")
public class PayoutTransferController {

    private final PayoutTransferService transferService;
    private final GroupAccountLedgerService ledgerService;

    public PayoutTransferController(PayoutTransferService transferService, GroupAccountLedgerService ledgerService) {
        this.transferService = transferService;
        this.ledgerService = ledgerService;
    }

    @GetMapping("/members/{memberId}/payout-transfer")
    public ApiResponse<PayoutTransferDto.PreviewResponse> preview(Authentication authentication,
                                                                  @PathVariable long groupId,
                                                                  @PathVariable long memberId) {
        long leaderId = PayoutReceiptController.requireMemberId(authentication);
        return ApiResponse.ok(transferService.preview(leaderId, groupId, memberId), requestId());
    }

    @PostMapping("/members/{memberId}/payout-transfer")
    public ApiResponse<PayoutTransferDto.TransferResponse> transfer(Authentication authentication,
                                                                    @PathVariable long groupId,
                                                                    @PathVariable long memberId,
                                                                    @RequestBody PayoutTransferDto.TransferRequest body) {
        long leaderId = PayoutReceiptController.requireMemberId(authentication);
        String toFin = body != null ? body.getToFintechUseNum() : null;
        return ApiResponse.ok(transferService.transfer(leaderId, groupId, memberId, toFin), requestId());
    }

    @GetMapping("/account/transactions")
    public ApiResponse<PayoutTransferDto.LedgerResponse> ledger(Authentication authentication,
                                                                @PathVariable long groupId,
                                                                @RequestParam(required = false) Integer page,
                                                                @RequestParam(required = false) Integer size) {
        long viewerId = PayoutReceiptController.requireMemberId(authentication);
        return ApiResponse.ok(ledgerService.getLedger(viewerId, groupId, page, size), requestId());
    }

    private static String requestId() {
        return "req-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
