package com.moava.member.dto;

import java.util.List;

public record SignupRequest(
        String name,
        String email,
        String password,
        String phone,
        String regionSido,
        String regionSigungu,
        String regionDong,
        Boolean termsAgreed,
        Boolean privacyAgreed,
        List<Long> agreedTermsIds
) {
    public SignupRequest(
            String name,
            String email,
            String password,
            String phone,
            String regionSido,
            String regionSigungu,
            String regionDong,
            Boolean termsAgreed,
            Boolean privacyAgreed
    ) {
        this(name, email, password, phone, regionSido, regionSigungu, regionDong, termsAgreed, privacyAgreed, null);
    }
}
