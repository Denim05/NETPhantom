"""Decoupled PhantomDetect & PhantomAI pure-Python intelligence package."""

from app.ai_engine.detector import (
    COLD_START_MIN_SAMPLES,
    MAX_CACHED_MODELS,
    ROLLING_WINDOW_SIZE,
    ZSCORE_MIN_SAMPLES,
    PhantomDetectEngine,
    extract_feature_dict,
)
from app.ai_engine.runtime import (
    LazyGeminiClientProvider,
    get_ml_training_semaphore,
    run_serialized_ml_training,
)
from app.ai_engine.schemas import (
    DetectionBatchResult,
    DetectionFinding,
    DetectorMethodName,
    EntityBaselineSummary,
    SensitivityProfile,
    SeverityLevel,
    SourceType,
    TelemetrySample,
)

__all__ = [
    "COLD_START_MIN_SAMPLES",
    "MAX_CACHED_MODELS",
    "ROLLING_WINDOW_SIZE",
    "ZSCORE_MIN_SAMPLES",
    "DetectionBatchResult",
    "DetectionFinding",
    "DetectorMethodName",
    "EntityBaselineSummary",
    "LazyGeminiClientProvider",
    "PhantomDetectEngine",
    "SensitivityProfile",
    "SeverityLevel",
    "SourceType",
    "TelemetrySample",
    "extract_feature_dict",
    "get_ml_training_semaphore",
    "run_serialized_ml_training",
]
