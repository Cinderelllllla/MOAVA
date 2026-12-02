package com.moava.group.myrequest;

import com.moava.group.myrequest.controller.MyJoinRequestController;
import com.moava.group.myrequest.dto.MyJoinRequestResponse;
import com.moava.group.myrequest.mapper.MyJoinRequestMapper;
import com.moava.group.myrequest.service.MyJoinRequestService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 내 가입 신청(승인 대기) 목록·취소 API: 로그인 회원 본인 것만, 관리자 토큰은 거절 (DB 불필요) */
class MyJoinRequestControllerTest {

    MyJoinRequestMapper mapper;
    MockMvc mvc;

    @BeforeEach
    void setUp() {
        mapper = mock(MyJoinRequestMapper.class);
        mvc = MockMvcBuilders.standaloneSetup(new MyJoinRequestController(mapper, new MyJoinRequestService(mapper))).build();
    }

    private static UsernamePasswordAuthenticationToken auth(long id, String role) {
        return new UsernamePasswordAuthenticationToken(String.valueOf(id), null, List.of(new SimpleGrantedAuthority(role)));
    }

    @Test
    void 회원은_자기_승인_대기_신청만_본다() throws Exception {
        when(mapper.findMyPendingRequests(8L)).thenReturn(List.of(new MyJoinRequestResponse(
                5L, 101L, "동네 여행계", "RECRUITING", "TRAVEL", "대구광역시", "수성구", "범어동",
                200000L, 6, 2, 6, 5, "PUBLIC", "소개", "2026-12-02")));
        mvc.perform(get("/api/v1/groups/join-requests/me").principal(auth(8L, "ROLE_MEMBER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].groupId").value(101))
                .andExpect(jsonPath("$.data[0].title").value("동네 여행계"))
                .andExpect(jsonPath("$.data[0].requestedAt").value("2026-12-02"));
        verify(mapper).findMyPendingRequests(8L);
    }

    @Test
    void 관리자_토큰은_403() throws Exception {
        mvc.perform(get("/api/v1/groups/join-requests/me").principal(auth(1L, "ROLE_ADMIN")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("MEMBER_ONLY"));
        verify(mapper, never()).findMyPendingRequests(anyLong());
    }

    // ---- 취소 ----

    @Test
    void 내_승인_대기_신청을_취소하면_지우고_운영_기록을_남긴다() throws Exception {
        when(mapper.selectMyRequestForUpdate(5L, 8L)).thenReturn(Map.of("GROUP_ID", 101L, "STATUS", "PENDING"));
        when(mapper.deletePendingRequest(5L, 8L)).thenReturn(1);
        mvc.perform(delete("/api/v1/groups/join-requests/me/5").principal(auth(8L, "ROLE_MEMBER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.requestId").value(5));
        verify(mapper).deletePendingRequest(5L, 8L);
        verify(mapper).insertAuditLog(101L, 8L, "JOIN_CANCEL", "가입 신청 취소");
    }

    @Test
    void 남의_신청이거나_없는_신청은_404() throws Exception {
        when(mapper.selectMyRequestForUpdate(5L, 9L)).thenReturn(null);
        mvc.perform(delete("/api/v1/groups/join-requests/me/5").principal(auth(9L, "ROLE_MEMBER")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("JOIN_REQUEST_NOT_FOUND"));
        verify(mapper, never()).deletePendingRequest(anyLong(), anyLong());
    }

    @Test
    void 이미_처리된_신청은_409() throws Exception {
        when(mapper.selectMyRequestForUpdate(5L, 8L)).thenReturn(Map.of("GROUP_ID", 101L, "STATUS", "APPROVED"));
        mvc.perform(delete("/api/v1/groups/join-requests/me/5").principal(auth(8L, "ROLE_MEMBER")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("JOIN_REQUEST_NOT_PENDING"));
        verify(mapper, never()).deletePendingRequest(anyLong(), anyLong());
        verify(mapper, never()).insertAuditLog(anyLong(), anyLong(), any(), any());
    }
}
