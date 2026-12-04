package com.moava.common.exception;

import com.moava.common.response.ApiResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class GlobalExceptionHandler {

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiResponse.Error> handleResponseStatusException(ResponseStatusException exception) {
        HttpStatusCode status = exception.getStatusCode();
        return error(status, codeFor(status), exception.getReason(), "요청을 처리할 수 없습니다.");
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public ResponseEntity<ApiResponse.Error> handleDuplicateKey() {
        return error(HttpStatus.CONFLICT, "CONFLICT", null, "중복된 요청이거나 이미 처리된 데이터입니다.");
    }

    @ExceptionHandler({
            IllegalArgumentException.class,
            HttpMessageNotReadableException.class,
            MethodArgumentTypeMismatchException.class
    })
    public ResponseEntity<ApiResponse.Error> handleBadRequest(Exception exception) {
        String message = exception instanceof HttpMessageNotReadableException
                ? "요청 본문 형식이 올바르지 않습니다."
                : exception instanceof MethodArgumentTypeMismatchException
                        ? "요청 값의 형식이 올바르지 않습니다."
                        : exception.getMessage();
        return error(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", message, "요청 내용을 확인해 주세요.");
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ApiResponse.Error> handleIllegalState(IllegalStateException exception) {
        return error(HttpStatus.CONFLICT, "CONFLICT", exception.getMessage(), "현재 상태에서는 요청을 처리할 수 없습니다.");
    }

    @ExceptionHandler({AccessDeniedException.class, SecurityException.class})
    public ResponseEntity<ApiResponse.Error> handleForbidden() {
        return error(HttpStatus.FORBIDDEN, "FORBIDDEN", null, "요청 권한이 없습니다.");
    }

    private static String codeFor(HttpStatusCode status) {
        return switch (status.value()) {
            case 400 -> "INVALID_REQUEST";
            case 401 -> "UNAUTHORIZED";
            case 403 -> "FORBIDDEN";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            default -> "REQUEST_FAILED";
        };
    }

    private static ResponseEntity<ApiResponse.Error> error(
            HttpStatusCode status,
            String code,
            String message,
            String fallback
    ) {
        String safeMessage = message == null || message.isBlank() ? fallback : message;
        String requestId = "req-" + UUID.randomUUID().toString().substring(0, 8);
        return ResponseEntity.status(status).body(ApiResponse.Error.of(code, safeMessage, requestId));
    }
}
