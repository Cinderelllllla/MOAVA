package com.moava.group.capacity;

import com.moava.group.capacity.controller.GroupCapacityController;
import com.moava.group.capacity.controller.GroupCapacityExceptionHandler;
import com.moava.group.capacity.dto.GroupCapacityRow;
import com.moava.group.capacity.mapper.GroupCapacityMapper;
import com.moava.group.capacity.service.GroupCapacityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 모집 중 정원 수정 API: 권한·상태·범위·현재 인원 검사와 감사 로그 (DB 불필요) */
class GroupCapacityControllerTest {

    static final long LEADER = 7L, MEMBER = 8L, GROUP = 101L;

    GroupCapacityMapper mapper;
    MockMvc mvc;

    @BeforeEach
    void setUp() {
        mapper = mock(GroupCapacityMapper.class);
        mvc = MockMvcBuilders.standaloneSetup(new GroupCapacityController(new GroupCapacityService(mapper)))
                .setControllerAdvice(new GroupCapacityExceptionHandler())
                .build();
    }

    /** 모임장 7, 정원 6명, 지금 ACTIVE 회원 active 명 */
    private void group(String status, int active) {
        when(mapper.selectForUpdate(GROUP)).thenReturn(new GroupCapacityRow(GROUP, LEADER, status, 6, 0));
        when(mapper.countActiveMembers(GROUP)).thenReturn(active);
        when(mapper.updateMaxMembers(eq(GROUP), anyInt())).thenReturn(1);
    }

    private ResultActions patchMax(long me, String role, String json) throws Exception {
        return mvc.perform(patch("/api/v1/groups/" + GROUP + "/max-members")
                .principal(new UsernamePasswordAuthenticationToken(String.valueOf(me), null, List.of(new SimpleGrantedAuthority(role))))
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private void verifyNotChanged() {
        verify(mapper, never()).updateMaxMembers(anyLong(), anyInt());
        verify(mapper, never()).insertAuditLog(anyLong(), anyLong(), any(), any());
    }

    @Test
    void 모임장은_모집_중에_정원을_바꾸고_감사_로그를_남긴다() throws Exception {
        group("RECRUITING", 2);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":8}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxMembers").value(8))
                .andExpect(jsonPath("$.data.currentMembers").value(2));
        verify(mapper).updateMaxMembers(GROUP, 8);
        verify(mapper).insertAuditLog(GROUP, LEADER, "CAPACITY_CHANGE", "정원 변경: 6명 → 8명");
    }

    @Test
    void 지금_참여_인원과_같게는_줄일_수_있다() throws Exception {
        group("RECRUITING", 3);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":3}").andExpect(status().isOk());
        verify(mapper).updateMaxMembers(GROUP, 3);
    }

    @Test
    void 지금_참여_인원보다_적게는_400() throws Exception {
        group("RECRUITING", 4);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":3}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("BELOW_CURRENT_MEMBERS"));
        verifyNotChanged();
    }

    @Test
    void 범위_밖_정원은_400() throws Exception {
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":31}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_MAX_MEMBERS"));
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":1}")
                .andExpect(status().isBadRequest());
        patchMax(LEADER, "ROLE_MEMBER", "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
        verifyNotChanged();
    }

    @Test
    void 모임장이_아니면_403() throws Exception {
        group("RECRUITING", 2);
        patchMax(MEMBER, "ROLE_MEMBER", "{\"maxMembers\":8}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("NOT_GROUP_LEADER"));
        verifyNotChanged();
    }

    @Test
    void 운영_중_모임은_409() throws Exception {
        group("ACTIVE", 4);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":8}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("NOT_RECRUITING"));
        verifyNotChanged();
    }

    @Test
    void 같은_정원이면_바꾸지_않는다() throws Exception {
        group("RECRUITING", 2);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":6}").andExpect(status().isOk());
        verifyNotChanged();
    }

    @Test
    void 없는_모임은_404() throws Exception {
        when(mapper.selectForUpdate(GROUP)).thenReturn(null);
        patchMax(LEADER, "ROLE_MEMBER", "{\"maxMembers\":8}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("GROUP_NOT_FOUND"));
    }

    @Test
    void 관리자_토큰은_403() throws Exception {
        patchMax(1L, "ROLE_ADMIN", "{\"maxMembers\":8}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("MEMBER_ONLY"));
    }
}
