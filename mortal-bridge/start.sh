#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_PY="$HOME/.pq-mortal-bridge/.venv/bin/python"
V4_MODEL="$HOME/.pq-mortal-bridge/models/mortal4-s42.onnx"
V3_MODEL="$HOME/.pq-mortal-bridge/models/mortal3.onnx"

if [[ ! -x "$VENV_PY" ]]; then
  echo "找不到 Python 3.12 虛擬環境：$VENV_PY" >&2
  exit 1
fi

if [[ -z "${MORTAL_MODEL_PATH:-}" ]]; then
  if [[ -f "$V4_MODEL" ]]; then
    export MORTAL_MODEL_PATH="$V4_MODEL"
  elif [[ -f "$V3_MODEL" ]]; then
    export MORTAL_MODEL_PATH="$V3_MODEL"
  else
    echo "找不到 Mortal 模型檔（$V4_MODEL 或 $V3_MODEL）" >&2
    exit 1
  fi
fi

exec "$VENV_PY" "$SCRIPT_DIR/server.py"
