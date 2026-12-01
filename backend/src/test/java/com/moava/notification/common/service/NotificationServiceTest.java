package com.moava.notification.common.service;

import com.moava.notification.common.domain.NotifType;
import com.moava.notification.common.dto.NotificationInsert;
import com.moava.notification.common.mapper.NotificationMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
                        "group", "모임 #16",
                        "item", "계좌 변경",
                        "deadline", "기한 내",
                        "groupId", 16L,
                        "linkPage", "/operations?groupId=16&section=account-consent"
                ),
                List.of()
        );

        ArgumentCaptor<NotificationInsert> row = ArgumentCaptor.forClass(NotificationInsert.class);
        verify(mapper).insertForGroup(eq(16L), anyList(), row.capture());
        assertEquals("/operations?groupId=16&section=account-consent", row.getValue().getLinkPage());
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
                        "group", "모임 #16",
                        "item", "수령 순서 변경",
                        "deadline", "기한 내",
                        "groupId", 16L
                ),
                List.of()
        );

        ArgumentCaptor<NotificationInsert> row = ArgumentCaptor.forClass(NotificationInsert.class);
        verify(mapper).insertForGroup(eq(16L), anyList(), row.capture());
        assertEquals("/procedures?groupId=16", row.getValue().getLinkPage());
    }
}
