package com.moava.member.service;

import com.moava.member.dto.AuthResponse;
import com.moava.member.dto.MemberResponse;
import com.moava.member.dto.SignupRequest;
import com.moava.member.dto.SocialSignupRequest;
import com.moava.member.mapper.MemberMapper;
import com.moava.member.mapper.SocialAccountMapper;
import com.moava.member.service.SocialAuthService.SocialUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.SqlParameterValue;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MemberSynIdAndSocialSignupTest {

    @Mock
    MemberMapper memberMapper;
    @Mock
    PasswordEncoder passwordEncoder;
    @Mock
    JwtTokenProvider jwtTokenProvider;
    @Mock
    PhoneCryptoService phoneCryptoService;
    @Mock
    SocialAccountMapper socialAccountMapper;
    @Mock
    JdbcTemplate jdbcTemplate;

    MemberService memberService;
    SocialFlowService socialFlowService;

    @BeforeEach
    void setUp() {
        memberService = new MemberService(memberMapper, passwordEncoder, jwtTokenProvider, phoneCryptoService);
        socialFlowService = new SocialFlowService(memberService, memberMapper, socialAccountMapper, phoneCryptoService, jdbcTemplate);
    }

    @Test
    @DisplayName("일반 회원가입 시 CREDIT_SNAPSHOT 미사용 SYN_ID가 있으면 해당 값으로 매핑한다")
    void signup_assignsUnusedSynId_whenAvailable() {
        when(memberMapper.existsByEmail("user@example.com")).thenReturn(0);
        when(passwordEncoder.encode("password123")).thenReturn("hash");
        when(phoneCryptoService.currentKeyVersion()).thenReturn(1);
        when(phoneCryptoService.encrypt("01012345678", 1)).thenReturn("enc-phone");
        when(memberMapper.insertUser("홍길동", "user@example.com", "hash", "enc-phone", 1, "서울특별시", "마포구", null))
                .thenReturn(1);
        when(memberMapper.findByEmail("user@example.com"))
                .thenReturn(new MemberResponse(10L, "홍길동", "user@example.com", "enc-phone", "서울특별시", "마포구", null, "ACTIVE", "N", 1));
        when(memberMapper.findUnusedSynId()).thenReturn("SYN000000001");
        when(phoneCryptoService.decrypt("enc-phone", 1)).thenReturn("01012345678");
        when(jwtTokenProvider.createToken(10L)).thenReturn("jwt-token");

        SignupRequest req = new SignupRequest(
                "홍길동", "user@example.com", "password123", "01012345678",
                "서울특별시", "마포구", null, true, true
        );

        AuthResponse res = memberService.signup(req);

        assertNotNull(res);
        verify(memberMapper).updateSynId(10L, "SYN000000001");
    }

    @Test
    @DisplayName("소셜 가입 시 약관 6종이 아니어도 활성 필수 약관만 동적으로 검증하고 ip가 null이면 암호화 없이 저장한다")
    @SuppressWarnings("unchecked")
    void socialSignup_dynamicTerms_and_nullIpSafe() {
        List<SocialFlowService.Terms> twoTerms = List.of(
                new SocialFlowService.Terms(1L, "TOS_SERVICE", "이용약관", "내용", "1.0", "Y"),
                new SocialFlowService.Terms(2L, "MKT_OPT", "마케팅", "내용", "1.0", "N")
        );
        when(socialAccountMapper.findMemberId("KAKAO", "kakao-123")).thenReturn(null);
        when(jdbcTemplate.query(anyString(), any(RowMapper.class))).thenReturn(twoTerms);
        when(memberMapper.existsByEmail("kakao@example.com")).thenReturn(0);
        when(phoneCryptoService.currentKeyVersion()).thenReturn(1);
        when(phoneCryptoService.encrypt("01012345678", 1)).thenReturn("enc-phone");
        when(memberMapper.insertSocialUser("김소셜", "kakao@example.com", "enc-phone", 1, "서울특별시", "마포구", null, "KAKAO"))
                .thenReturn(1);
        MemberResponse saved = new MemberResponse(20L, "김소셜", "kakao@example.com", "enc-phone", "서울특별시", "마포구", null, "ACTIVE", "N", 1, "KAKAO");
        when(memberMapper.findByEmail("kakao@example.com")).thenReturn(saved);
        when(memberMapper.findUnusedSynId()).thenReturn(null);
        when(memberMapper.findById(20L)).thenReturn(saved);
        when(phoneCryptoService.decrypt("enc-phone", 1)).thenReturn("01012345678");
        when(jwtTokenProvider.createToken(20L)).thenReturn("jwt-social");

        SocialUser user = new SocialUser("KAKAO", "kakao-123", "kakao@example.com", "김소셜");
        SocialSignupRequest req = new SocialSignupRequest(
                "tok", "김소셜", "kakao@example.com", "01012345678",
                "서울특별시", "마포구", null, List.of(1L)
        );

        AuthResponse res = socialFlowService.signup(user, req, null);

        assertEquals("jwt-social", res.accessToken());
        verify(memberMapper, never()).updateSynId(anyLong(), anyString());
        verify(phoneCryptoService, never()).encrypt(isNull(), anyInt());
        verify(jdbcTemplate, times(1)).update(anyString(), eq(20L), eq(1L), any(SqlParameterValue.class), eq(1));
    }
}
