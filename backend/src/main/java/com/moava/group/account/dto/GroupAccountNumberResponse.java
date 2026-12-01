package com.moava.group.account.dto;

public record GroupAccountNumberResponse(
        Long groupId,
        Long gyeAccountId,
        String accountNumber
) {
    @Override
    public String toString() {
        return "GroupAccountNumberResponse[REDACTED]";
    }
}
