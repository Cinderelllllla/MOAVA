package com.moava.group.capacity.service;

import org.springframework.http.HttpStatus;

/** 정원 수정 권한·입력 오류. GroupCapacityExceptionHandler 가 {error:{code,message}} 로 바꾼다. */
public class GroupCapacityException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public GroupCapacityException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() { return status; }

    public String getCode() { return code; }
}
