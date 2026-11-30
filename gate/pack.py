#!/usr/bin/env python3
"""把 launcher stub + build/.env + build/yoyo-gate-inner.exe 打成单个 yoyo-gate.exe

模板 .env 可提交；上传地址/Token 通过 --server / --token 仅注入到打包产物，不改磁盘上的 .env。
"""

from __future__ import annotations

import argparse
import re
import struct
import subprocess
import sys
from pathlib import Path

MAGIC = b"YOYOGATEPACK001"
GATE_DIR = Path(__file__).resolve().parent
BUILD_DIR = GATE_DIR / "build"
LAUNCHER_SRC = GATE_DIR / "launcher" / "yoyo_gate_launcher.c"
LAUNCHER_OBJ = GATE_DIR / "launcher" / "yoyo_gate_launcher.exe"
DEFAULT_OUT = GATE_DIR.parent / "yoyo-gate.exe"


def upsert_env_lines(raw: str, updates: dict[str, str]) -> str:
  lines = raw.replace("\r\n", "\n").split("\n")
  seen: set[str] = set()
  out: list[str] = []
  for line in lines:
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=", line)
    if m and m.group(1) in updates:
      key = m.group(1)
      out.append(f"{key}={updates[key]}")
      seen.add(key)
    else:
      out.append(line)
  for key, value in updates.items():
    if key not in seen:
      out.append(f"{key}={value}")
  text = "\n".join(out)
  if not text.endswith("\n"):
    text += "\n"
  return text


def build_launcher(cc: str) -> Path:
  LAUNCHER_SRC.parent.mkdir(parents=True, exist_ok=True)
  cmd = [cc, str(LAUNCHER_SRC), "-o", str(LAUNCHER_OBJ), "-mwindows", "-O2", "-s", "-luser32"]
  print("building launcher:", " ".join(cmd))
  subprocess.check_call(cmd)
  return LAUNCHER_OBJ


def pack(
  stub: Path,
  env_path: Path,
  inner_exe: Path,
  out: Path,
  *,
  server: str | None = None,
  token: str | None = None,
) -> None:
  stub_bytes = stub.read_bytes()
  env_text = env_path.read_text(encoding="utf-8")
  updates: dict[str, str] = {}
  if server is not None:
    updates["YOYO_GATE_SERVER"] = server
  if token is not None:
    updates["YOYO_GATE_TOKEN"] = token
  if updates:
    env_text = upsert_env_lines(env_text, updates)
  env_bytes = env_text.encode("utf-8")
  exe_bytes = inner_exe.read_bytes()
  payload = (
    MAGIC
    + struct.pack("<I", len(env_bytes))
    + env_bytes
    + struct.pack("<I", len(exe_bytes))
    + exe_bytes
  )
  out.parent.mkdir(parents=True, exist_ok=True)
  out.write_bytes(stub_bytes + payload)
  print(
    f"packed {out} (stub={len(stub_bytes)} env={len(env_bytes)} "
    f"inner={len(exe_bytes)} total={out.stat().st_size})"
  )


def main() -> int:
  ap = argparse.ArgumentParser(description="Pack yoyo-gate.exe from gate/build")
  ap.add_argument("--cc", default="x86_64-w64-mingw32-gcc")
  ap.add_argument("--env", type=Path, default=BUILD_DIR / ".env")
  ap.add_argument("--inner", type=Path, default=BUILD_DIR / "yoyo-gate-inner.exe")
  ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
  ap.add_argument("--skip-build", action="store_true")
  ap.add_argument("--server", default=None, help="注入 YOYO_GATE_SERVER（不改磁盘 .env）")
  ap.add_argument("--token", default=None, help="注入 YOYO_GATE_TOKEN（不改磁盘 .env）")
  args = ap.parse_args()

  if not args.env.is_file():
    print(f"missing env: {args.env}", file=sys.stderr)
    return 1
  if not args.inner.is_file():
    print(f"missing inner exe: {args.inner}", file=sys.stderr)
    return 1

  if args.skip_build:
    stub = LAUNCHER_OBJ
    if not stub.is_file():
      print(f"missing launcher stub: {stub}", file=sys.stderr)
      return 1
  else:
    stub = build_launcher(args.cc)

  pack(
    stub,
    args.env,
    args.inner,
    args.out,
    server=args.server,
    token=args.token,
  )
  side = GATE_DIR / "yoyo-gate.exe"
  if args.out.resolve() != side.resolve():
    side.write_bytes(args.out.read_bytes())
    print(f"copied {side}")
  return 0


if __name__ == "__main__":
  raise SystemExit(main())
