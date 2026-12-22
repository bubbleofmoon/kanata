"""一键复测：Python 单元测试 → 原始资料审计 → 正射裁切 → 离线 HTML → 独立读取 → 校验 → 报告。"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOOLS = Path(__file__).resolve().parent / "tools"
TESTS = Path(__file__).resolve().parent / "tests"
TEST_RESULTS = ROOT / "test-results" / "source-audit"
LOG = TEST_RESULTS / "run.log"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def main() -> int:
    TEST_RESULTS.mkdir(parents=True, exist_ok=True)
    node = shutil.which("node")
    if not node:
        print("缺少 Node.js，可执行 Python 部分但不能生成/校验网页产物", file=sys.stderr)
        return 2
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    log_lines: list[str] = []

    def run(title: str, cmd: list[str], cwd: Path | None = None, capture_to: Path | None = None, echo=True):
        print(f"\n=== {title} ===", flush=True)
        proc = subprocess.run(
            cmd,
            cwd=str(cwd or ROOT),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        log_lines.append(f"=== {title} ===\n$ {' '.join(cmd)}\n{proc.stdout}")
        if echo and proc.stdout:
            print(proc.stdout, end="", flush=True)
        if proc.returncode != 0:
            raise SystemExit(f"{title} 失败（exit {proc.returncode}）")
        if capture_to is not None:
            capture_to.write_text(proc.stdout, encoding="utf-8")
        return proc.stdout

    try:
        run(
            "Python 单元测试",
            [sys.executable, "-m", "unittest", "discover", "-s", str(TESTS), "-v"],
        )
        run(
            "原始资料审计（路线/格网/CityGML/异常/证据）",
            [sys.executable, str(TOOLS / "audit_sources.py")],
        )
        run("正射 TIFF 本地解码与小范围裁切（sharp）", [node, str(TOOLS / "prepare_ortho.mjs")])
        run("生成离线单文件 HTML", [node, str(TOOLS / "build_viewer.mjs")])
        readback = run(
            "无图形上下文独立读取模型",
            [node, str(TOOLS / "read_model.mjs")],
            capture_to=TEST_RESULTS / "model-readback.json",
            echo=False,
        )
        readback_obj = __import__("json").loads(readback)
        print(
            "独立读取：",
            readback_obj["layers"]["road"]["count"],
            "个路线节点，",
            readback_obj["layers"]["buildings"]["count"],
            "栋百米圆建筑，视点",
            len(readback_obj["viewpoints"]),
            "个",
        )
        run("独立 Node 校验（摘要/长度/CityGML/TFW/离线 HTML）", [node, str(TOOLS / "verify_outputs.mjs")])
        run("渲染证据报告", [sys.executable, str(TOOLS / "render_report.py")])
    except SystemExit as e:
        log_lines.append(str(e))
        LOG.write_text("\n".join(log_lines) + "\n", encoding="utf-8")
        print(f"\n失败：{e}；日志见 {LOG}", file=sys.stderr)
        return 1
    LOG.write_text("\n".join(log_lines) + "\n", encoding="utf-8")
    print(f"\n全部通过；日志：{LOG}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
