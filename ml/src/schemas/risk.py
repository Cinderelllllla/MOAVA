from __future__ import annotations

import math
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SelfReport(BaseModel):
    """자가 응답 4문항 선택지 코드 (src/common/self_report.py 와 같은 값). 목록에 없는 값이면 422."""
    model_config = ConfigDict(extra="forbid")

    late_count_12m: Literal["0", "1", "2", "3_PLUS"] = Field(description="최근 1년간 30일 이상 연체 횟수")
    max_late_period: Literal["NONE", "UNDER_1M", "M1_2", "M2_3", "OVER_3M"] = Field(description="최근 6개월 가장 길게 연체한 기간")
    loan_count: Literal["0", "1", "2", "3", "4", "5_PLUS"] = Field(description="갚고 있는 대출 수")
    card_usage: Literal["NO_CARD", "UNDER_30", "P30_50", "P50_70", "P70_90", "OVER_90"] = Field(description="카드 한도 중 쓰는 비율")


class Subject(BaseModel):
    """평가 대상. self_report(자가 응답 4문항) · member_id · persona_id · features 중 정확히 하나.
    맞춤 추천(F09)은 self_report, 곗돈 수령 순서(/payout-order)는 아직 member_id 를 쓴다."""
    model_config = ConfigDict(extra="forbid")

    member_id: Optional[int] = Field(None, ge=1, description="서비스 회원 번호. 가상 인물로 자동 연결된다.", examples=[37])
    persona_id: Optional[str] = Field(None, description="데이터셋 가상 인물 ID. 예: SYN000000001", examples=["SYN000000001"])
    features: Optional[dict[str, float]] = Field(
        None, description="신용 지표 {컬럼명: 값}. 빠진 지표는 결측으로 처리된다. 컬럼명은 GET /risk/model 참고.",
    )
    self_report: Optional[SelfReport] = Field(None, description="자가 응답 4문항 (맞춤 추천 1단계)")

    @model_validator(mode="after")
    def _exactly_one(self):
        given = [v for v in (self.member_id, self.persona_id, self.features, self.self_report) if v is not None]
        if len(given) != 1:
            raise ValueError("self_report, member_id, persona_id, features 중 정확히 하나만 보내야 합니다.")
        if self.features is not None:
            if not self.features:
                raise ValueError("features 가 비어 있습니다.")
            bad = [k for k, v in self.features.items() if not math.isfinite(v)]
            if bad:
                raise ValueError(f"features 값은 유한한 숫자여야 합니다: {bad[:5]}")
        return self


class RiskFactor(BaseModel):
    """위험 등급을 높인 요인 (자가 응답 문항 하나). impact 가 클수록 등급에 미친 영향이 크다."""
    key: str = Field(description="문항 키 (late_count_12m / max_late_period / loan_count / card_usage)")
    question: str = Field(description="화면 질문")
    answer_label: str = Field(description="고른 답의 화면 라벨")
    impact: float = Field(description="이 문항만 가장 좋은 답으로 바꿨을 때 줄어드는 연체 확률 (0~1, 소수 4자리)")


class RiskResult(BaseModel):
    default_probability: float = Field(description="향후 12개월 내 연체 1회 이상 확률 (0~1)")
    risk_level: str = Field(description="STABLE / CAUTION / RISK (DB RISK_SCORE.TIER 와 같은 코드)")
    risk_label: str = Field(description="안정 / 주의 / 위험")
    safety_factor: float = Field(description="추천 납입액 계산에 쓰는 안전계수")
    source: str = Field(description="self_report(자가 응답 모델) / persona(사전 계산 점수) / features(실시간 예측)")
    features_used: Optional[int] = Field(None, description="features 로 예측했을 때 모델이 인식한 지표 수")
    factors: Optional[list[RiskFactor]] = Field(
        None, description="self_report 로 계산했을 때만: 등급을 높인 요인 최대 2개(impact 큰 순). 없으면 []. 다른 방식이면 null")


class ContributionRequest(Subject):
    monthly_income: int = Field(ge=0, description="월소득(원)")
    monthly_expense: int = Field(ge=0, description="월 지출(원). 고정지출 + 변동지출 합계")
    monthly_saving: int = Field(0, ge=0, description="월 저축(원)")
    emergency_fund: int = Field(0, ge=0, description="월 비상금(원)")


class ContributionResponse(BaseModel):
    available_amount: int = Field(description="가용액 = 월소득 - 지출 - 저축 - 비상금 (원, 음수 가능)")
    recommended_amount: int = Field(description="추천 납입액 = min(가용액 x 안전계수, 월소득 x 상한비율), 절사 단위로 내림 (원, 최소 0)")
    capped: bool = Field(description="월소득 상한(기본 12%)에 걸려 추천액이 줄었는지")
    round_unit: int
    income_cap_ratio: float
    risk: RiskResult


class PayoutOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    member_ids: list[int] = Field(min_length=2, max_length=100, description="모임원 회원 번호 목록")

    probabilities: Optional[dict[int, float]] = Field(
        None, description="회원별 최신 RISK_SCORE 연체 확률(0~1). 있으면 이 값으로 순서를 정한다.")
    persona_ids: Optional[dict[int, str]] = Field(
        None, description="확률이 없는 회원의 MEMBER.SYN_ID. probabilities 에 없는 회원에만 쓴다.")

    @model_validator(mode="after")
    def _check(self):
        if any(m < 1 for m in self.member_ids):
            raise ValueError("member_ids 는 1 이상이어야 합니다.")
        if len(self.member_ids) != len(set(self.member_ids)):
            raise ValueError("member_ids 가 중복됩니다.")
        known = set(self.member_ids)
        for name, mapping in (("probabilities", self.probabilities), ("persona_ids", self.persona_ids)):
            if mapping and not set(mapping) <= known:
                raise ValueError(f"{name} 의 회원 번호는 member_ids 안에 있어야 합니다.")
        if self.probabilities and any(not (math.isfinite(p) and 0.0 <= p <= 1.0) for p in self.probabilities.values()):
            raise ValueError("probabilities 값은 0 이상 1 이하의 숫자여야 합니다.")
        return self


class PayoutOrderItem(BaseModel):
    order: int = Field(description="추천 수령 회차 (1부터)")
    member_id: int
    risk: RiskResult


class PayoutOrderResponse(BaseModel):
    order: list[PayoutOrderItem]
    rule: str
