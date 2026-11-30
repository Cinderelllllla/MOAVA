package com.moava.finance.mapper;

import com.moava.finance.dto.FinanceProfileRow;
import com.moava.finance.dto.RiskScoreRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;

/** F05 금융 프로필(FINANCE_PROFILE) 및 위험 등급 이력(RISK_SCORE) 매퍼. */
@Mapper
public interface FinanceProfileMapper {

    FinanceProfileRow selectProfile(@Param("memberId") long memberId);

    int upsertProfile(
            @Param("memberId") long memberId,
            @Param("income") long income,
            @Param("fixedExp") long fixedExp,
            @Param("variableExp") long variableExp,
            @Param("saving") long saving,
            @Param("reserve") long reserve,
            @Param("goalAmount") long goalAmount,
            @Param("consentYn") String consentYn,
            @Param("journeyStep") int journeyStep
    );

    int updateJourneyStep(@Param("memberId") long memberId, @Param("journeyStep") int journeyStep);

    RiskScoreRow selectLatestRiskScore(@Param("memberId") long memberId);

    int insertRiskScore(
            @Param("memberId") long memberId,
            @Param("prob") BigDecimal prob,
            @Param("tier") String tier,
            @Param("safetyK") BigDecimal safetyK,
            @Param("fallbackYn") String fallbackYn
    );

    /** 최신 RISK_SCORE 1건을 FALLBACK_YN='Y' 로 복사 INSERT (ML 장애 대체값 PREVIOUS). 기록이 없으면 0건 */
    int insertRiskScoreCopyOfLatest(@Param("memberId") long memberId);

    /** 회원의 약관 동의 이력 존재 여부 */
    int countMemberConsents(@Param("memberId") long memberId);

    /** 회원의 CREDIT_AI_PROFI 약관 동의(AGREED_YN='Y') 건수 */
    int countAgreedCreditAiConsent(@Param("memberId") long memberId);
}
