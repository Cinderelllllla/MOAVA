"""모델·점수 테이블 로딩과 예측/추천 로직."""
from __future__ import annotations

import csv
import json
from decimal import Decimal
from pathlib import Path

import joblib
import pandas as pd

from ..common.config import INCOME_CAP_RATIO, ROUND_UNIT, risk_level_of
from ..common.self_report import FEATURES as SELF_FEATURES, QUESTIONS, answer_label, to_features
from ..schemas.risk import RiskFactor, RiskResult, Subject

# 위험 등급 요인: 이 문항 때문에 연체 확률이 1%p 이상 올라간 경우만, 큰 순서로 최대 2개
FACTOR_MIN_IMPACT = 0.01
FACTOR_MAX_COUNT = 2


class UnknownPersona(Exception):
    def __init__(self, persona_id: str):
        self.persona_id = persona_id


class NoKnownFeature(Exception):
    pass


class RiskService:
    def __init__(self, model_dir: Path):
        model_path = model_dir / "model.joblib"
        scores_path = model_dir / "persona_scores.csv"
        for p in (model_path, scores_path):
            if not p.exists():
                raise RuntimeError(f"{p} 가 없습니다. 먼저 ml 폴더에서 `python -m src.train` 을 실행하세요.")
        bundle = joblib.load(model_path)
        self.model = bundle["model"]
        self.features: list[str] = bundle["features"]
        self.meta = {k: v for k, v in bundle.items() if k not in ("model", "features")}
        self._feature_set = set(self.features)
        # 자가 응답 4문항 모델 (python -m src.train_self 로 만든다). 맞춤 추천(F09) 위험 등급은 이 모델로 낸다.
        self_path = model_dir / "self_model.joblib"
        if not self_path.exists():
            raise RuntimeError(f"{self_path} 가 없습니다. 먼저 ml 폴더에서 `python -m src.train_self` 를 실행하세요.")
        self_bundle = joblib.load(self_path)
        if self_bundle["features"] != SELF_FEATURES:
            raise RuntimeError("self_model.joblib 의 문항이 src/common/self_report.py 와 다릅니다. train_self 를 다시 실행하세요.")
        self.self_model = self_bundle["model"]
        self.self_meta = {k: v for k, v in self_bundle.items() if k not in ("model", "features")}
        with scores_path.open(encoding="utf-8", newline="") as f:
            self.scores: dict[str, float] = {r["persona_id"]: float(r["default_probability"]) for r in csv.DictReader(f)}
                    # 시연용 계정 연결표 {회원 번호: 가상 인물 ID}. 여기 없는 회원은 persona_of() 의 계산식을 따른다.
        self.demo: dict[int, str] = {}
        demo_path = model_dir / "demo_members.json"
        if demo_path.exists():
            self.demo = {int(k): v for k, v in json.loads(demo_path.read_text(encoding="utf-8")).items()}
            unknown = [v for v in self.demo.values() if v not in self.scores]
            if unknown:
                raise RuntimeError(f"{demo_path} 에 없는 가상 인물 ID 가 있습니다: {unknown}")

    @staticmethod
    def _result(probability: float, source: str, features_used: int | None = None) -> RiskResult:
        lv = risk_level_of(probability)
        return RiskResult(
            default_probability=round(probability, 6), risk_level=lv.code, risk_label=lv.label,
            safety_factor=lv.safety_factor, source=source, features_used=features_used,
        )

    def by_persona(self, persona_id: str) -> RiskResult:
        key = persona_id.strip()
        if key not in self.scores:
            raise UnknownPersona(persona_id)
        return self._result(self.scores[key], "persona")
    
    def persona_of(self, member_id: int) -> str:
        """회원 번호 -> 가상 인물 ID. 시연용 연결표가 우선이고, 없으면 회원 번호로 계산한다."""
        if member_id in self.demo:
            return self.demo[member_id]
        return f"SYN{(member_id - 1) % len(self.scores) + 1:09d}"

    def by_member(self, member_id: int) -> RiskResult:
        return self.by_persona(self.persona_of(member_id))

    def by_features(self, features: dict[str, float]) -> RiskResult:
        known = {k: v for k, v in features.items() if k in self._feature_set}
        if not known:
            raise NoKnownFeature()
        row = pd.DataFrame([known], columns=self.features, dtype="float64")  # 빠진 지표는 NaN
        p = float(self.model.predict_proba(row)[0, 1])
        return self._result(p, "features", len(known))

    def by_self_report(self, answers: dict[str, str]) -> RiskResult:
        """자가 응답 4문항(선택지 코드) → 연체 확률·등급. 선택지 검사는 스키마에서 끝난 상태."""
        values = to_features(answers)
        row = pd.DataFrame([values], columns=SELF_FEATURES, dtype="float64")
        p = float(self.self_model.predict_proba(row)[0, 1])
        result = self._result(p, "self_report", len(SELF_FEATURES))
        result.factors = self._factors(answers, values, p)
        return result

    def _factors(self, answers: dict[str, str], values: dict[str, float], p: float) -> list[RiskFactor]:
        """문항마다 그 문항만 다른 선택지로 바꿔 예측한 확률 중 가장 낮은 값(p_min)을 구해
        impact = p - p_min 을 계산한다. 나머지 3문항은 그대로. 모든 경우를 한 번에 predict_proba 한다."""
        rows, owners = [], []
        for q in QUESTIONS:
            for code, _, v in q.choices:
                if code == answers[q.key]:
                    continue
                rows.append({**values, q.column: float(v)})
                owners.append(q.key)
        probs = self.self_model.predict_proba(pd.DataFrame(rows, columns=SELF_FEATURES, dtype="float64"))[:, 1]
        p_min: dict[str, float] = {}
        for key, prob in zip(owners, probs):
            p_min[key] = min(p_min.get(key, 1.0), float(prob))
        found = []
        for q in QUESTIONS:
            impact = max(0.0, p - p_min.get(q.key, p))
            if impact >= FACTOR_MIN_IMPACT:
                found.append(RiskFactor(key=q.key, question=q.text,
                                        answer_label=answer_label(q.key, answers[q.key]), impact=round(impact, 4)))
        found.sort(key=lambda f: f.impact, reverse=True)
        return found[:FACTOR_MAX_COUNT]

    def assess(self, subject: Subject) -> RiskResult:
        if subject.self_report is not None:
            return self.by_self_report(subject.self_report.model_dump())
        if subject.member_id is not None:
            return self.by_member(subject.member_id)
        if subject.persona_id is not None:
            return self.by_persona(subject.persona_id)
        return self.by_features(subject.features)


def recommend_amount(income: int, expense: int, saving: int, emergency: int, safety_factor: float) -> tuple[int, int, bool]:
    """(가용액, 추천 납입액, 상한 적용 여부).

    가용액(매달 남는 돈) = 월소득 - 지출 - 저축. 비상예비금(emergency)은 '이미 가지고 있는 돈'이라
    빼지도 더하지도 않는다 (MOA-105). 인자는 호출 모양을 바꾸지 않으려고 남겨 둔다.
    추천액 = min(가용액 x 안전계수, 월소득 x INCOME_CAP_RATIO) 를 ROUND_UNIT 단위로 내림. 0 미만이면 0.
    백엔드 RiskPolicy.recommend 와 같은 식이다.
    """
    available = income - expense - saving
    if available <= 0:
        return available, 0, False
    # 부동소수 오차로 경계값이 한 단위 내려가지 않도록 Decimal 로 계산한다.
    by_risk = Decimal(available) * Decimal(str(safety_factor))
    cap = Decimal(income) * Decimal(str(INCOME_CAP_RATIO))
    capped = by_risk > cap
    raw = min(by_risk, cap)
    return available, int(raw // ROUND_UNIT) * ROUND_UNIT, capped
