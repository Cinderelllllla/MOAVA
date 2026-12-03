package com.moava.notification.common.service;

import com.moava.notification.common.domain.NotifType;
import com.moava.notification.common.dto.NotificationInsert;
import com.moava.notification.common.mapper.NotificationMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class NotificationServiceTest {

    @Test
    void 사용자정의_알림링크가_기본링크를_대체한다() {
        NotificationMapper mapper = mock(NotificationMapper.class);
        NotificationService service = new NotificationService(
                mapper,
                mock(ApplicationEventPublisher.class)
        );
        when(mapper.insertForGroup(eq(16L), anyList(), any())).thenReturn(1);

        service.notifyGroup(
                16L,
                NotifType.CONSENT_REQ,
                9L,
                Map.of(
                        "group", "동네 여행계",
                        "item", "계좌 변경",
                        "groupId", 16L,
                        "linkPage", "/operations?groupId=16&section=account-consent"
                ),
                List.of()
        );

        ArgumentCaptor<NotificationInsert> row = ArgumentCaptor.forClass(NotificationInsert.class);
        verify(mapper).insertForGroup(eq(16L), anyList(), row.capture());
        assertEquals("/operations?groupId=16&section=account-consent", row.getValue().getLinkPage());
        assertEquals("동네 여행계 계좌 변경 동의 요청이 왔어요. 확인 후 동의 여부를 선택해 주세요.",
                row.getValue().getBody());
    }

    @Test
    void 알림링크가_지정되지_않으면_타입기본링크를_사용한다() {
        NotificationMapper mapper = mock(NotificationMapper.class);
        NotificationService service = new NotificationService(
                mapper,
                mock(ApplicationEventPublisher.class)
        );
        when(mapper.insertForGroup(eq(16L), anyList(), any())).thenReturn(1);

        service.notifyGroup(
                16L,
                NotifType.CONSENT_REQ,
                9L,
                Map.of(
                        "group", "동네 여행계",
                        "item", "수령 순서 변경",
                        "groupId", 16L
                ),
                List.of()
        );

        ArgumentCaptor<NotificationInsert> row = ArgumentCaptor.forClass(NotificationInsert.class);
        verify(mapper).insertForGroup(eq(16L), anyList(), row.capture());
        assertEquals("/procedures?groupId=16", row.getValue().getLinkPage());
    }

    @Test
    void cutBytes는_UTF8_코드포인트를_보존하며_바이트_상한을_지킨다() {
        String result = NotificationService.cutBytes("가".repeat(40), 20);

        assertTrue(result.endsWith("…"));
        assertTrue(result.getBytes(StandardCharsets.UTF_8).length <= 20);
        assertEquals(5, result.codePointCount(0, result.length()) - 1);
    }
}
