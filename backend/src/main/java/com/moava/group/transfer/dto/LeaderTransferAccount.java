package com.moava.group.transfer.dto;

import java.math.BigDecimal;

public record LeaderTransferAccount(
        String fintechUseNum,
        String bankCode,
        String bankName,
        String accountNo,
        String holderName,
        String userSeqNo,
        BigDecimal balance,
        String status,
        String leaderYn
) {
    @Override
    public String toString() {
        return "LeaderTransferAccount[REDACTED]";
    }
}
