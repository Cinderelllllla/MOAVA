package com.moava.group.query.dto;

import java.math.BigDecimal;

public record GroupListResponse(
        Long groupId,
        String title,
        Long ownerId,
        String status,
        String purpose,
        String regionSido,
        String regionSigungu,
        String regionDong,
        Long amount,
        Integer maxMembers,
        Integer currentMembers,
        Integer months,
        Integer payDay,
        BigDecimal assumedRate,
        String visibility,
        String description,
        String role,
        String startedAt   // 운영 시작일 'YYYY-MM-DD' (모집 중이면 null). 납입 증빙의 회차→귀속 월 계산·납입일 범위에 쓴다 (MOA-105)
) {}
