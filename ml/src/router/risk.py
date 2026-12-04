"""/risk 엔드포인트 — 연체 확률, 위험 배지, 추천 납입액, 곗돈 수령 순서 추천."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from ..common.config import INCOME_CAP_RATIO, RISK_LEVELS, ROUND_UNIT
from ..common.security import require_internal_key
from ..common.self_report import describe as describe_self_report
from ..schemas import risk as s
from ..service.risk_service import RiskService, recommend_amount

# /risk/* 는 Spring 백엔드만 부를 수 있다 (X-Internal-Key 공유 키 확인). /health 는 키 없이 열려 있다.
router = APIRouter(prefix="/risk", tags=["risk"], dependencies=[Depends(require_internal_key)])


def svc(request: Request) -> RiskService:
    return request.app.state.svc


@router.get("/model", summary="모델 정보·입력 지표 목록·위험 구간 설정")
def model_info(request: Request):
    sv = svc(request)
    return {
        **sv.meta,
        "n_features": len(sv.features), "features": sv.features,
        "risk_levels": [
            {"code": lv.code, "label": lv.label, "min_probability": lv.min_probability, "safety_factor": lv.safety_factor}
            for lv in RISK_LEVELS
        ],
        "round_unit": ROUND_UNIT, "income_cap_ratio": INCOME_CAP_RATIO,
        # 맞춤 추천(F09) 위험 등급에 쓰는 자가 응답 4문항 모델
        "self_report": {
            "questions": describe_self_report(),
            "test_auc": sv.self_meta.get("test_auc"),
            "trained_at": sv.self_meta.get("trained_at"),
            "sklearn_version": sv.self_meta.get("sklearn_version"),
        },
    }


@router.post("/score", response_model=s.RiskResult, summary="연체 확률·위험 배지")
def score(body: s.Subject, request: Request):
    return svc(request).assess(body)


@router.post("/contribution", response_model=s.ContributionResponse, summary="추천 납입액")
def contribution(body: s.ContributionRequest, request: Request):
    risk = svc(request).assess(body)
    available, amount, capped = recommend_amount(
        body.monthly_income, body.monthly_expense, body.monthly_saving, body.emergency_fund, risk.safety_factor)
    return s.ContributionResponse(
        available_amount=available, recommended_amount=amount, capped=capped,
        round_unit=ROUND_UNIT, income_cap_ratio=INCOME_CAP_RATIO, risk=risk)


def _unscored() -> s.RiskResult:
    """분석 기록(RISK_SCORE)도 SYN_ID 도 없는 회원: 값을 지어내지 않고 '분석 전' 으로 맨 뒤 회차."""
    return s.RiskResult(default_probability=0.0, risk_level="UNKNOWN", risk_label="분석 전",
                        safety_factor=0.0, source="none")


@router.post("/payout-order", response_model=s.PayoutOrderResponse, summary="곗돈 수령 순서 추천")
def payout_order(body: s.PayoutOrderRequest, request: Request):
    sv = svc(request)
    if body.probabilities is None and body.persona_ids is None:
        # 구버전 호출(DB 점수 미전달): 회원 번호로 가상 인물을 계산하는 시연용 방식
        scored = [(mid, sv.by_member(mid)) for mid in body.member_ids]
        unscored = []
    else:
        probs = body.probabilities or {}
        personas = body.persona_ids or {}
        scored, unscored = [], []
        for mid in body.member_ids:
            if mid in probs:                      # 1순위: 회원의 최신 RISK_SCORE.PROB
                scored.append((mid, sv._result(probs[mid], "risk_score")))
            elif mid in personas and personas[mid].strip() in sv.scores:   # 2순위: MEMBER.SYN_ID
                scored.append((mid, sv.by_persona(personas[mid])))
            else:                                 # 분석 전: 맨 뒤
                unscored.append((mid, _unscored()))
    # 연체 확률이 높은 회원을 앞 회차에. 동률이면 요청 순서 유지(sort 는 안정 정렬).
    scored.sort(key=lambda t: -t[1].default_probability)
    ordered = scored + unscored
    return s.PayoutOrderResponse(
        order=[s.PayoutOrderItem(order=i, member_id=mid, risk=r) for i, (mid, r) in enumerate(ordered, 1)],
        rule="연체 확률이 높은 회원을 앞 회차에 배치(분석 전 회원은 맨 뒤). AI는 제안만 하며 확정은 모임장 + 전원 동의.",
    )
