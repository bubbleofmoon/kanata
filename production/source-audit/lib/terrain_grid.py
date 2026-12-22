"""神奈川县 2021 财年 09MD5232 0.5 米裸地格网解析与严格双线性采样。"""
from __future__ import annotations

import math
import zipfile
from pathlib import Path

from . import geo

INNER_CSV = "09md5232_0.5g.txt"
RAW_X0 = -30999.75  # 第一列格心东坐标
RAW_Y0 = -76500.25  # 第一行格心北坐标
GRID_STEP = 0.5

LOCAL_X0 = RAW_X0 - geo.ANCHOR_EAST
LOCAL_Z0 = geo.ANCHOR_NORTH - RAW_Y0


def _key(i: int, j: int) -> int:
    return (i << 20) | j


class TerrainGrid:
    def __init__(
        self,
        cells: dict[int, tuple[int, int]],
        stats: dict,
        cols: int,
        rows: int,
        window: dict | None = None,
    ):
        self.cells = cells  # key -> (高度分米整数, 标记整数)
        self.stats = stats
        self.cols = cols
        self.rows = rows
        self.window = window

    def cell(self, i: int, j: int):
        return self.cells.get(_key(i, j))

    def cell_local(self, i: int, j: int) -> dict:
        return {
            "i": i,
            "j": j,
            "easting": RAW_X0 + i * GRID_STEP,
            "northing": RAW_Y0 - j * GRID_STEP,
            "x": LOCAL_X0 + i * GRID_STEP,
            "z": LOCAL_Z0 + j * GRID_STEP,
        }

    def sample_bilinear(self, x: float, z: float) -> dict:
        """严格双线性：四角任一缺记录、超范围或标记 -9999 都返回 missing。"""
        fi = (x - LOCAL_X0) / GRID_STEP
        fj = (z - LOCAL_Z0) / GRID_STEP
        i = math.floor(fi)
        j = math.floor(fj)
        tx = fi - i
        ty = fj - j
        corners = [
            (i, j, (1 - tx) * (1 - ty)),
            (i + 1, j, tx * (1 - ty)),
            (i, j + 1, (1 - tx) * ty),
            (i + 1, j + 1, tx * ty),
        ]
        detail = []
        missing = []
        total = 0.0
        for ci, cj, w in corners:
            pos = self.cell_local(ci, cj)
            rec = {"i": ci, "j": cj, "weight": w, **pos}
            if ci < 0 or cj < 0 or ci >= self.cols or cj >= self.rows:
                rec.update(
                    {
                        "valid": False,
                        "reason": "out-of-range",
                        "rawValue": None,
                        "flag": None,
                    }
                )
                missing.append(rec)
            else:
                c = self.cell(ci, cj)
                if c is None:
                    rec.update(
                        {
                            "valid": False,
                            "reason": "absent-cell",
                            "rawValue": None,
                            "flag": None,
                        }
                    )
                    missing.append(rec)
                else:
                    val_dm, flag = c
                    if flag == -9999:
                        rec.update(
                            {
                                "valid": False,
                                "reason": "sentinel-flag--9999",
                                "rawValue": val_dm / 10.0,
                                "flag": flag,
                            }
                        )
                        missing.append(rec)
                    else:
                        rec.update(
                            {
                                "valid": True,
                                "reason": None,
                                "rawValue": val_dm / 10.0,
                                "flag": flag,
                            }
                        )
                        total += (val_dm / 10.0) * w
            detail.append(rec)
        if missing:
            return {
                "status": "missing",
                "height": None,
                "reason": missing[0]["reason"],
                "missingCells": [
                    {
                        "i": m["i"],
                        "j": m["j"],
                        "easting": m["easting"],
                        "northing": m["northing"],
                        "x": m["x"],
                        "z": m["z"],
                        "reason": m["reason"],
                    }
                    for m in missing
                ],
                "corners": detail,
                "x": x,
                "z": z,
            }
        return {
            "status": "ok",
            "height": total,
            "reason": None,
            "missingCells": [],
            "corners": detail,
            "x": x,
            "z": z,
        }

    def nearest_cell(self, x: float, z: float) -> dict | None:
        fi = (x - LOCAL_X0) / GRID_STEP
        fj = (z - LOCAL_Z0) / GRID_STEP
        i = int(round(fi))
        j = int(round(fj))
        if i < 0 or j < 0 or i >= self.cols or j >= self.rows:
            return None
        c = self.cell(i, j)
        if c is None:
            return None
        val_dm, flag = c
        if flag == -9999:
            return None
        return {
            "i": i,
            "j": j,
            "value": val_dm / 10.0,
            "flag": flag,
            **self.cell_local(i, j),
        }

    def copied_without_cell(self, i: int, j: int) -> "TerrainGrid":
        cells = dict(self.cells)
        cells.pop(_key(i, j), None)
        return TerrainGrid(cells, dict(self.stats), self.cols, self.rows, self.window)

    def copied_with_flag(self, i: int, j: int, flag: int = -9999) -> "TerrainGrid":
        cells = dict(self.cells)
        k = _key(i, j)
        if k in cells:
            cells[k] = (cells[k][0], flag)
        else:
            cells[k] = (0, flag)
        return TerrainGrid(cells, dict(self.stats), self.cols, self.rows, self.window)


def load_zip_grid(
    zip_path: Path,
    window_local: dict | None = None,
) -> TerrainGrid:
    """流式读取 CSV，统计全幅信息并仅缓存指定局部窗口的格心。"""
    flag_counts = {"0": 0, "1": 0, "-9999": 0}
    other_flags: dict[str, int] = {}
    total = 0
    bad_lines = []
    min_x = min_y = float("inf")
    max_x = max_y = -float("inf")
    rows = 0
    current_y = None
    current_row_count = 0
    row_lengths = []
    full_rows = 0
    partial_rows = 0
    index_prev = 0
    index_gaps = 0
    window = window_local
    cells: dict[int, tuple[int, int]] = {}
    i_min = i_max = j_min = j_max = None
    if window is not None:
        i_min = math.floor((window["xmin"] - LOCAL_X0) / GRID_STEP) - 1
        i_max = math.ceil((window["xmax"] - LOCAL_X0) / GRID_STEP) + 1
        j_min = math.floor((window["zmin"] - LOCAL_Z0) / GRID_STEP) - 1
        j_max = math.ceil((window["zmax"] - LOCAL_Z0) / GRID_STEP) + 1

    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        if INNER_CSV not in names:
            raise ValueError(f"格网 ZIP 缺少 {INNER_CSV}: {names}")
        with zf.open(INNER_CSV) as f:
            for lineno, raw in enumerate(f, start=1):
                line = raw.decode("ascii").strip()
                if not line:
                    continue
                parts = line.split(",")
                if len(parts) != 5:
                    if len(bad_lines) < 5:
                        bad_lines.append({"line": lineno, "text": line[:120]})
                    continue
                total += 1
                idx = int(parts[0])
                if idx != index_prev + 1:
                    index_gaps += 1
                index_prev = idx
                x = float(parts[1])
                y = float(parts[2])
                val_dm = int(round(float(parts[3]) * 10.0))
                flag = int(parts[4])
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
                if current_y is None:
                    current_y = y
                    current_row_count = 1
                elif y != current_y:
                    row_lengths.append(current_row_count)
                    if current_row_count == round((max_x - min_x) / GRID_STEP) + 1:
                        full_rows += 1
                    else:
                        partial_rows += 1
                    rows += 1
                    current_y = y
                    current_row_count = 1
                else:
                    current_row_count += 1
                flag_key = str(flag)
                if flag_key in flag_counts:
                    flag_counts[flag_key] += 1
                else:
                    other_flags[flag_key] = other_flags.get(flag_key, 0) + 1
                if window is not None:
                    i = int(round((x - RAW_X0) / GRID_STEP))
                    j = int(round((RAW_Y0 - y) / GRID_STEP))
                    if i_min <= i <= i_max and j_min <= j <= j_max:
                        cells[_key(i, j)] = (val_dm, flag)
    if current_y is not None:
        row_lengths.append(current_row_count)
        rows += 1
    cols = int(round((max_x - min_x) / GRID_STEP)) + 1
    rows_expected = int(round((RAW_Y0 - min_y) / GRID_STEP)) + 1
    # 首行判定需要列数已知，重新归类一次首末行统计。
    full_rows = sum(1 for n in row_lengths if n == cols)
    partial_rows = sum(1 for n in row_lengths if n != cols)
    stats = {
        "totalRecords": total,
        "totalFullCells": cols * rows_expected,
        "absentRecords": cols * rows_expected - total,
        "boundsAbsolute": {
            "minEasting": min_x,
            "maxEasting": max_x,
            "minNorthing": min_y,
            "maxNorthing": max_y,
        },
        "cols": cols,
        "rows": rows_expected,
        "spacingMetres": GRID_STEP,
        "rowCount": rows,
        "fullRows": full_rows,
        "partialRows": partial_rows,
        "flagCounts": flag_counts,
        "otherFlags": other_flags,
        "indexGaps": index_gaps,
        "badLines": bad_lines,
        "innerFile": INNER_CSV,
        "valueResolutionMetres": 0.1,
        "localOrigin": {
            "easting": RAW_X0,
            "northing": RAW_Y0,
            "x": LOCAL_X0,
            "z": LOCAL_Z0,
            "step": GRID_STEP,
        },
        "window": window,
        "windowCellCount": len(cells),
    }
    return TerrainGrid(cells, stats, cols, rows_expected, window)


def sample_snapshot_terrain(terrain_doc: dict, x: float, z: float):
    """复刻既有样片 examples/kamakura/src/geo.js 的 2 米快照采样（含缺角重加权）。"""
    raster = terrain_doc["decimetres"]
    step = terrain_doc["step"]
    xmin = terrain_doc["xmin"]
    zmin = terrain_doc["zmin"]
    rows = len(raster)
    cols = len(raster[0]) if rows else 0
    u = (x - xmin) / step
    v = (z - zmin) / step
    u = min(max(u, 0.0), cols - 1.001)
    v = min(max(v, 0.0), rows - 1.001)
    i = math.floor(u)
    j = math.floor(v)
    n = 0.0
    weight = 0.0
    for dy in (0, 1):
        for dx in (0, 1):
            h = raster[j + dy][i + dx]
            if h is None:
                continue
            w = (1.0 - abs(u - i - dx)) * (1.0 - abs(v - j - dy))
            n += h * w
            weight += w
    if weight < 1e-8:
        return None
    return n / (10.0 * weight)
