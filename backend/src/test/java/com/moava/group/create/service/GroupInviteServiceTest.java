package com.moava.group.create.service;

import com.moava.group.create.mapper.GroupInviteMapper;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** L-11: 모임장 초대 링크 조회 — 공개/비공개·해산 모임을 명확히 구분 */
class GroupInviteServiceTest {

    private final GroupInviteMapper mapper = mock(GroupInviteMapper.class);
    private final GroupInviteService service = new GroupInviteService(mapper);

    private static final String CODE = "0123456789abcdef0123456789abcdef";

    @Test
    void 비공개_모임의_모임장은_초대코드를_받는다() {
        when(mapper.findOwnerInviteMeta(1L, 7L))
                .thenReturn(Map.of("inviteCode", CODE, "visibility", "PRIVATE", "status", "RECRUITING"));

        assertEquals(CODE, service.getInviteCodeForOwner(1L, 7L));
    }

    @Test
    void 모임장이_아니거나_없는_모임은_권한_오류() {
        when(mapper.findOwnerInviteMeta(1L, 8L)).thenReturn(null);

        assertThrows(SecurityException.class, () -> service.getInviteCodeForOwner(1L, 8L));
    }

    @Test
    void 공개_모임의_모임장은_불투명한_403_대신_안내_메시지를_받는다() {
        when(mapper.findOwnerInviteMeta(1L, 7L))
                .thenReturn(Map.of("inviteCode", CODE, "visibility", "PUBLIC", "status", "RECRUITING"));

        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> service.getInviteCodeForOwner(1L, 7L));
        assertTrue(e.getMessage().contains("공개 모임"));
    }

    @Test
    void 해산_진행_또는_해산된_모임은_초대링크를_줄_수_없다() {
        for (String status : new String[]{"DISSOLVE_PENDING", "DISSOLVED"}) {
            when(mapper.findOwnerInviteMeta(1L, 7L))
                    .thenReturn(Map.of("inviteCode", CODE, "visibility", "PRIVATE", "status", status));

            IllegalStateException e = assertThrows(IllegalStateException.class,
                    () -> service.getInviteCodeForOwner(1L, 7L));
            assertTrue(e.getMessage().contains("해산"));
        }
    }

    @Test
    void 잘못된_토큰_형식은_조회하지_않는다() {
        assertNull(service.getInvite("not-a-token"));
        assertNull(service.getInvite(null));
    }
}
