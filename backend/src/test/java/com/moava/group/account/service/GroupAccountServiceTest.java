package com.moava.group.account.service;

import com.moava.group.account.dto.GroupAccountVerificationTarget;
import com.moava.group.account.mapper.GroupAccountMapper;
import com.moava.group.create.service.GroupAccountCrypto;
import com.moava.notification.common.service.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.PlatformTransactionManager;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GroupAccountServiceTest {

    @Mock
    private GroupAccountMapper mapper;
    @Mock
    private GroupAccountCrypto crypto;
    @Mock
    private ObjectProvider<AccountVerificationProvider> verificationProvider;
    @Mock
    private PlatformTransactionManager transactionManager;
    @Mock
    private NotificationService notificationService;

    private GroupAccountService service;

    @BeforeEach
    void setUp() {
        service = new GroupAccountService(
                mapper, crypto, verificationProvider, transactionManager, notificationService
        );
    }

    @Test
    void currentOwnerCanRevealTheCurrentAccountNumber() {
        when(mapper.countActiveMember(10L)).thenReturn(1);
        when(mapper.countGroup(20L)).thenReturn(1);
        when(mapper.countGroupOwner(20L, 10L)).thenReturn(1);
        when(mapper.findVerificationTarget(20L, 10L)).thenReturn(
                new GroupAccountVerificationTarget(
                        30L, 20L, 10L, "국민은행", "encrypted-account",
                        "7890", 2, "VERIFIED", "CURRENT"
                )
        );
        when(crypto.decrypt("encrypted-account", 2)).thenReturn("1234567890");

        var response = service.getCurrentAccountNumber(20L, 10L);

        assertEquals(20L, response.groupId());
        assertEquals(30L, response.gyeAccountId());
        assertEquals("1234567890", response.accountNumber());
    }

    @Test
    void nonOwnerCannotRevealAccountNumber() {
        when(mapper.countActiveMember(10L)).thenReturn(1);
        when(mapper.countGroup(20L)).thenReturn(1);
        when(mapper.countGroupOwner(20L, 10L)).thenReturn(0);

        assertThrows(SecurityException.class, () -> service.getCurrentAccountNumber(20L, 10L));
        verify(mapper, never()).findVerificationTarget(anyLong(), anyLong());
    }
}
