package com.moava.proofs.service;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertTrue;

class ProofFileStorageTest {

    @Test
    void truncateOriginName은_UTF8_255바이트_이하로_코드포인트_경계에서_자른다() {
        String truncated = ProofFileStorage.truncateOriginName("가".repeat(100));

        assertTrue(truncated.getBytes(StandardCharsets.UTF_8).length <= 255);
        assertTrue(truncated.codePointCount(0, truncated.length()) <= 85);
    }
}
