"""统一路径约定：原始输入只读，临时/测试/产物均在忽略目录。"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW_DIR = ROOT / "production" / ".scratch" / "raw"
SNAPSHOT_DIR = ROOT / "production" / "inputs"
EXAMPLES_DATA = ROOT / "examples" / "kamakura" / "data"
EXAMPLES_EVIDENCE = ROOT / "examples" / "kamakura" / "evidence"
SCRATCH = ROOT / ".scratch" / "source-audit"
INTERMEDIATE = SCRATCH / "intermediate"
ORTHO_WORK = SCRATCH / "ortho"
TEST_RESULTS = ROOT / "test-results" / "source-audit"
DIST = ROOT / "dist" / "source-audit"
EVIDENCE = ROOT / "docs" / "evidence" / "sources"
EVIDENCE_DATA = EVIDENCE / "data"
SHARP_DIR = ROOT / "examples" / "sakura" / "node_modules" / "sharp"


def ensure_output_dirs() -> None:
    for p in (SCRATCH, INTERMEDIATE, ORTHO_WORK, TEST_RESULTS, DIST, EVIDENCE, EVIDENCE_DATA):
        p.mkdir(parents=True, exist_ok=True)
