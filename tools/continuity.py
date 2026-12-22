#!/usr/bin/env python3
"""DSH Continuity Kit — 水位看板与小工具。

用法（在安装了 kit 的工作区里）：
  python tools/continuity.py status            # 看最新一轮对话的水位
  python tools/continuity.py status --all      # 所有会话按压力排序
  python tools/continuity.py status --json     # 给脚本/agent 读的 JSON
  python tools/continuity.py diary "记一笔"    # 追加到 memory/diary/YYYY-MM.md
  python tools/continuity.py tail 20           # 看最近的日记
  python tools/continuity.py init --workspace <路径>  # 从仓库 checkout 首次安装模板

数据来自 DSH 的会话缓存 session_projcache（和界面上显示的是同一份数据）。
只读会话缓存；只有 diary / init 会写文件。没有联网、没有第三方依赖。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import sys
from pathlib import Path

DEFAULT_RATIO = 0.4
ROOT = Path(__file__).resolve().parent.parent


def _dsh_home() -> Path:
    env = os.environ.get("DSH_HOME")
    return Path(env) if env else Path.home() / ".dsh"


def profile_patch_path() -> Path | None:
    """当前 DSH profile 的 cordis.patch.yml；找不到就返回 None。"""
    profile_dir = os.environ.get("DSH_PROFILE_DIR")
    if profile_dir:
        p = Path(profile_dir) / "cordis.patch.yml"
        if p.is_file():
            return p
    profile = os.environ.get("DSH_PROFILE")
    if profile:
        p = _dsh_home() / "profiles" / profile / "cordis.patch.yml"
        if p.is_file():
            return p
    # 普通终端里可能没有 DSH_PROFILE_DIR / DSH_PROFILE。只有一个 profile 时没有歧义，就用它。
    try:
        candidates = list((_dsh_home() / "profiles").glob("*/cordis.patch.yml"))
    except OSError:
        candidates = []
    if len(candidates) == 1:
        return candidates[0]
    return None


def read_threshold_ratio(patch_path: Path) -> float | None:
    """从 cordis.patch.yml 的 compaction-basic 块读 thresholdRatio。

    只认这个块里的值；disabled: true 或值不合法时返回 None。
    用的是文本片段解析（不引第三方 YAML 库），宁可回退到默认值也不瞎猜。
    """
    try:
        lines = Path(patch_path).read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    for i, line in enumerate(lines):
        if not re.match(r"^\s*(?:-\s+)?id\s*:\s*['\"]?compaction-basic['\"]?\s*(?:#.*)?$", line):
            continue
        base = len(line) - len(line.lstrip())
        block: list[str] = []
        for nxt in lines[i + 1:]:
            if nxt.strip() and not nxt.lstrip().startswith("#"):
                if len(nxt) - len(nxt.lstrip()) <= base:
                    break
                block.append(nxt)
        if any(re.match(r"^\s*disabled\s*:\s*true\b", x, re.I) for x in block):
            continue
        for x in block:
            m = re.match(r"^\s*thresholdRatio\s*:\s*([^#]+)", x)
            if not m:
                continue
            try:
                value = float(m.group(1).strip().strip("'\""))
            except ValueError:
                continue
            if 0 < value < 1:
                return value
    return None


def resolve_threshold_ratio(ratio: float | None = None) -> tuple[float, str]:
    """显式 --ratio 优先；否则读 profile；读不到就回退 0.4。"""
    if ratio is not None:
        return ratio, "cli"
    patch = profile_patch_path()
    if patch is not None:
        value = read_threshold_ratio(patch)
        if value is not None:
            return value, "profile"
    return DEFAULT_RATIO, "default"


def session_cache_dir() -> Path:
    """DSH 的 session_projcache 目录；可用环境变量覆盖（测试/特殊安装用）。"""
    env = os.environ.get("DSH_CONTINUITY_PROJCACHE")
    if env:
        return Path(env)
    return _dsh_home() / "storages" / "session_projcache" / "sessions"


def _as_number(x) -> float:
    return float(x) if isinstance(x, (int, float)) else 0.0


def load_sessions(cache_dir: Path | None = None, prefix: str | None = None) -> list[dict]:
    """读 session_projcache 里所有会话的 contextPressure / contextBreakdown。"""
    d = cache_dir or session_cache_dir()
    out: list[dict] = []
    for p in sorted(Path(d).glob("*.json")):
        sid = p.stem
        if prefix and not sid.startswith(prefix):
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            rows = data["record"]["rows"]
        except Exception:
            continue
        cp = (rows.get("contextPressure") or {}).get("val") or {}
        cb = ((rows.get("contextBreakdown") or {}).get("val") or {}).get("breakdown") or {}
        st = (rows.get("sessionStats") or {}).get("val") or {}
        meta = (rows.get("sessionListMetadata") or {}).get("val") or {}
        title = (rows.get("title") or {}).get("val") or "(无题)"
        window = cp.get("contextWindow") or 0
        out.append(
            {
                "sid": sid,
                "title": str(title),
                "surface": cp.get("surfaceTokens") or 0,
                "pressure": cp.get("pressureTokens") or 0,
                "window": window or 1_048_576,
                "window_reported": bool(window),
                "system": cb.get("systemTokens") or 0,
                "tools": cb.get("toolsTokens") or 0,
                "messages": cb.get("messageTokens") or 0,
                "turns": st.get("turns") or 0,
                "steps": st.get("steps") or 0,
                "last": _as_number(meta.get("lastPromptAt")),
                "mtime": p.stat().st_mtime,
            }
        )
    return out


def _verdict(pressure: float, line: int, window: int) -> str:
    if pressure >= line + 0.05 * window:
        return "危险：过了压缩线还没降 —— 查日志 compaction、试 /compact，或换窗"
    if pressure >= line:
        return "到线了：下一步前会自动压缩；压完看回落"
    if pressure >= line * 0.75:
        return "留意：快到线了"
    return "健康"


def row_status(r: dict, ratio: float = DEFAULT_RATIO, threshold_source: str = "default") -> dict:
    w = max(int(r["window"]), 1)
    surface = r["surface"]
    pressure = r["pressure"]
    sp = 100.0 * surface / w
    pp = 100.0 * pressure / w if pressure else 0.0
    line = int(w * ratio)
    return {
        "sid": r["sid"],
        "title": r["title"],
        "surfaceTokens": surface,
        "pressureTokens": pressure,
        "contextWindow": w,
        "surfacePercent": round(sp, 1),
        "pressurePercent": round(pp, 1),
        "thresholdRatio": ratio,
        "thresholdSource": threshold_source,
        "thresholdTokens": line,
        "remainingTokens": max(0, line - pressure),
        "verdict": _verdict(pressure, line, w),
    }


def _fmt(n) -> str:
    n = int(n)
    if n >= 1_000_000:
        return f"{n / 1_000_000:.2f}M"
    if n >= 1000:
        return f"{n / 1000:.0f}K"
    return str(n)


def show(r: dict, ratio: float = DEFAULT_RATIO, threshold_source: str = "default") -> None:
    s = row_status(r, ratio, threshold_source)
    src = {"profile": "取自 profile", "cli": "--ratio", "default": "默认"}.get(
        threshold_source, threshold_source)
    print(f"{r['title'][:32]}  {r['sid'][:24]}")
    print(f"  显示水位 {_fmt(s['surfaceTokens'])} / {_fmt(s['contextWindow'])} = {s['surfacePercent']:.1f}%"
          "   （surface 启发式估算，不是压缩判定值）")
    if s["pressureTokens"]:
        print(f"  压缩压力 {_fmt(s['pressureTokens'])} / {_fmt(s['contextWindow'])} = "
              f"{s['pressurePercent']:.1f}%   {s['verdict']}")
        print(f"    阈值 ≈ {_fmt(s['thresholdTokens'])}（thresholdRatio={ratio:g}，{src}）；"
              f"离阈值还差 {_fmt(s['remainingTokens'])}")
    else:
        print("  还没收到 provider usage，只有 surface 估算。")
    print(f"  拆开看：系统 {_fmt(r['system'])} · 工具定义 {_fmt(r['tools'])} · 对话 {_fmt(r['messages'])}"
          f"  ({r['turns']} 轮 / {r['steps']} 步)")
    if r["steps"]:
        print(f"  平均每步 {r['messages'] // max(r['steps'], 1) / 1000:.1f}K 字进对话")
    if not r.get("window_reported", True):
        print("  （缓存里没有 contextWindow，用了默认值 1,048,576）")


def cmd_status(args) -> int:
    rows = load_sessions(prefix=args.session)
    if not rows:
        print(f"没找到会话缓存：{session_cache_dir()}")
        print("确认 DSH 正在用这个 home（可用环境变量 DSH_HOME）；或者用 --session 指定前缀。")
        return 1
    ratio, threshold_source = resolve_threshold_ratio(args.ratio)
    if args.all:
        rows = sorted(rows, key=lambda x: (x["pressure"] or x["surface"]), reverse=True)[:10]
        for i, r in enumerate(rows):
            if args.json:
                print(json.dumps(row_status(r, ratio, threshold_source), ensure_ascii=False))
            else:
                if i:
                    print()
                show(r, ratio, threshold_source)
        return 0
    r = max(rows, key=lambda x: (x["last"], x["mtime"]))
    if args.json:
        print(json.dumps(row_status(r, ratio, threshold_source), ensure_ascii=False, indent=2))
    else:
        show(r, ratio, threshold_source)
    return 0


def _workspace(args) -> Path:
    if getattr(args, "workspace", None):
        return Path(args.workspace).expanduser().resolve()
    return ROOT


def cmd_diary(args) -> int:
    text = args.text
    if text == "-" or text is None:
        text = sys.stdin.read()
    text = text.strip()
    if not text:
        print("没写内容。用法：python tools/continuity.py diary \"今天学到……\"", file=sys.stderr)
        return 2
    ws = _workspace(args)
    now = dt.datetime.now()
    path = ws / "memory" / "diary" / f"{now:%Y-%m}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with path.open("a", encoding="utf-8") as fh:
        if new:
            fh.write(f"# {now:%Y-%m} 日记\n\n")
        fh.write(f"- {now:%m-%d %H:%M} {text}\n")
    print(f"已写入 {path}")
    return 0


def cmd_tail(args) -> int:
    ws = _workspace(args)
    lines: list[str] = []
    for p in sorted((ws / "memory" / "diary").glob("*.md")):
        lines.extend(p.read_text(encoding="utf-8").splitlines())
    for line in lines[-max(1, args.n):]:
        print(line)
    return 0


def cmd_init(args) -> int:
    """首次安装：从仓库 checkout 拷模板到目标工作区；已存在的文件一律不覆盖（除非 --force）。"""
    template = Path(os.environ.get("DSH_CONTINUITY_TEMPLATE")
                    or (Path(__file__).resolve().parent.parent / "template"))
    if not template.is_dir():
        print(f"找不到模板目录：{template}")
        print("请在 kit 的 checkout 里运行 `python tools/continuity.py init --workspace <工作区>`。")
        return 1
    ws = Path(args.workspace).expanduser().resolve() if args.workspace else Path.cwd()
    ws.mkdir(parents=True, exist_ok=True)

    pairs = [
        ("CONTINUITY.md", "CONTINUITY.md"),
        ("memory/handoff.md", "memory/handoff.md"),
        ("memory/facts.md", "memory/facts.md"),
        ("memory/warm.md", "memory/warm.md"),
        ("memory/todo.md", "memory/todo.md"),
        ("heartbeat/prompt.zh.md", "continuity/heartbeat/prompt.zh.md"),
        ("heartbeat/config.example.json", "continuity/heartbeat/config.example.json"),
    ]
    made = []
    skipped = []
    for rel_src, rel_dst in pairs:
        src = template / rel_src
        dst = ws / rel_dst
        if not src.exists():
            continue
        if dst.exists() and not args.force:
            skipped.append(rel_dst)
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        made.append(rel_dst)
    (ws / "memory" / "diary").mkdir(parents=True, exist_ok=True)
    (ws / "notes" / "自习").mkdir(parents=True, exist_ok=True)

    me = Path(__file__).resolve()
    dst_tool = ws / "tools" / "continuity.py"
    if not dst_tool.exists() or args.force:
        dst_tool.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(me, dst_tool)
        made.append("tools/continuity.py")
    else:
        skipped.append("tools/continuity.py")

    print(f"工作区：{ws}")
    for f in made:
        print(f"  写入 {f}")
    for f in skipped:
        print(f"  已有，跳过 {f}")
    print()
    print("下一步：")
    print("  1) 在 DSH 里打开这个工作区，对助手说：「先读 CONTINUITY.md，按里面的说明接入」。")
    print("  2) 装清单插件：DSH 的 插件 → 添加插件，选 kit 里的 plugins/dsh-continuity-board；")
    print("     或者对助手说：用 plugin_manager install_bundle 安装 <kit>/plugins/dsh-continuity-board。")
    print("  3) 看水位：python tools/continuity.py status")
    return 0


def cmd_check(args) -> int:
    ws = _workspace(args)
    print(f"workspace : {ws}")
    for rel in ("CONTINUITY.md", "memory/handoff.md", "memory/facts.md",
                "memory/warm.md", "memory/todo.md", "tools/continuity.py",
                "continuity/heartbeat/prompt.zh.md"):
        print(f"  {'OK ' if (ws / rel).exists() else '缺 '} {rel}")
    d = session_cache_dir()
    print(f"session cache : {d}  {'OK' if d.is_dir() else '不存在'}")
    if d.is_dir():
        rows = load_sessions(cache_dir=d)
        print(f"  会话数：{len(rows)}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description="DSH Continuity Kit — 水位与记忆小工具")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("status", help="看会话的上下文水位")
    p.add_argument("session", nargs="?", default=None, help="session id 前缀（默认：最新一个）")
    p.add_argument("--all", action="store_true", help="所有会话按压力排序")
    p.add_argument("--json", action="store_true", help="输出 JSON")
    p.add_argument("--ratio", type=float, default=None,
                   help="手给的 thresholdRatio；不传就从当前 profile 的 compaction-basic 读，"
                        f"读不到用 {DEFAULT_RATIO}")
    p.set_defaults(func=cmd_status)

    p = sub.add_parser("diary", help="往今天的日记追加一条")
    p.add_argument("text", nargs="?", default=None, help='要写的话；"-" 或留空则读 stdin')
    p.add_argument("--workspace", default=None)
    p.set_defaults(func=cmd_diary)

    p = sub.add_parser("tail", help="看最近的日记")
    p.add_argument("n", nargs="?", type=int, default=20)
    p.add_argument("--workspace", default=None)
    p.set_defaults(func=cmd_tail)

    p = sub.add_parser("init", help="首次安装：拷模板到这个工作区（不覆盖已有文件）")
    p.add_argument("--workspace", default=None, help="目标工作区（默认当前目录）")
    p.add_argument("--force", action="store_true", help="覆盖已存在的模板文件（小心）")
    p.set_defaults(func=cmd_init)

    p = sub.add_parser("check", help="看模板文件和水位缓存都在不在")
    p.add_argument("--workspace", default=None)
    p.set_defaults(func=cmd_check)
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
