package com.moava.common.exception;

import com.moava.common.response.ApiResponse;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;

import java.util.Objects;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void responseStatusException_preservesStatusAndReason() {
        var response = handler.handleResponseStatusException(
                new ResponseStatusException(HttpStatus.NOT_FOUND, "모임을 찾을 수 없습니다.")
        );

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        assertEquals("모임을 찾을 수 없습니다.", errorBody(response).error().get("message"));
        assertNotNull(errorBody(response).requestId());
    }

    @Test
    void duplicateKey_returnsConflict() {
        var response = handler.handleDuplicateKey();

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertEquals("CONFLICT", errorBody(response).error().get("code"));
    }

    @Test
    void badRequest_returnsCommonErrorShape() {
        var response = handler.handleBadRequest(new IllegalArgumentException("잘못된 요청입니다."));

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("INVALID_REQUEST", errorBody(response).error().get("code"));
        assertNotNull(errorBody(response).requestId());
    }

    @Test
    void illegalState_returnsConflict() {
        var response = handler.handleIllegalState(new IllegalStateException("요청을 처리할 수 없습니다."));

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
    }

    @Test
    void accessDenied_returnsForbidden() {
        var response = handler.handleForbidden();

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        assertEquals("FORBIDDEN", errorBody(response).error().get("code"));
    }

    private ApiResponse.Error errorBody(ResponseEntity<ApiResponse.Error> response) {
        return Objects.requireNonNull(response.getBody());
    }
}
