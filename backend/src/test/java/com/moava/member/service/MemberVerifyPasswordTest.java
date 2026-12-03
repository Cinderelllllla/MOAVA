package com.moava.member.service;

import com.moava.member.dto.MemberResponse;
import com.moava.member.mapper.MemberMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 내 정보 수정 전 비밀번호 확인 (MOA-105) */
@ExtendWith(MockitoExtension.class)
class MemberVerifyPasswordTest {

    @Mock private MemberMapper memberMapper;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtTokenProvider jwtTokenProvider;
    @Mock private PhoneCryptoService phoneCryptoService;

    private MemberService memberService;

    @BeforeEach
    void setUp() {
        memberService = new MemberService(memberMapper, passwordEncoder, jwtTokenProvider, phoneCryptoService);
    }

    private static MemberResponse member(String signupType) {
        return new MemberResponse(10L, "회원", "m@example.com", "ENC_PHONE",
                "서울", "마포구", "서교동", "ACTIVE", "N", 1, signupType);
    }

    @Test
    @DisplayName("비밀번호가 맞으면 통과한다")
    void verifyPassword_match_passes() {
        when(memberMapper.findById(10L)).thenReturn(member("EMAIL"));
        when(memberMapper.findPasswordHashById(10L)).thenReturn("HASH");
        when(passwordEncoder.matches("pw1234!", "HASH")).thenReturn(true);

        assertThatCode(() -> memberService.verifyPassword(10L, "pw1234!")).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("비밀번호가 틀리면 400")
    void verifyPassword_mismatch_400() {
        when(memberMapper.findById(10L)).thenReturn(member("EMAIL"));
        when(memberMapper.findPasswordHashById(10L)).thenReturn("HASH");
        when(passwordEncoder.matches("wrong", "HASH")).thenReturn(false);

        assertThatThrownBy(() -> memberService.verifyPassword(10L, "wrong"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> org.assertj.core.api.Assertions.assertThat(((ResponseStatusException) e).getStatusCode().value())
                        .isEqualTo(HttpStatus.BAD_REQUEST.value()));
    }

    @Test
    @DisplayName("비밀번호를 비워 보내면 400")
    void verifyPassword_blank_400() {
        when(memberMapper.findById(10L)).thenReturn(member("EMAIL"));
        when(memberMapper.findPasswordHashById(10L)).thenReturn("HASH");

        assertThatThrownBy(() -> memberService.verifyPassword(10L, " "))
                .isInstanceOf(ResponseStatusException.class);
        verify(passwordEncoder, never()).matches(anyString(), anyString());
    }

    @Test
    @DisplayName("소셜 전용 회원(비밀번호 없음)은 확인 없이 통과한다")
    void verifyPassword_socialOnly_passes() {
        when(memberMapper.findById(10L)).thenReturn(member("KAKAO"));
        when(memberMapper.findPasswordHashById(10L)).thenReturn(null);

        assertThatCode(() -> memberService.verifyPassword(10L, null)).doesNotThrowAnyException();
        verify(passwordEncoder, never()).matches(anyString(), anyString());
    }
}
