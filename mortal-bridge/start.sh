#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_PY="$HOME/.pq-mortal-bridge/.venv/bin/python"
MODEL_PATH="${MORTAL_MODEL_PATH:-$HOME/.pq-mortal-bridge/models/mortal3.onnx}"

if [[ ! -x "$VENV_PY" ]]; then
  echo "找不到 Python 3.12 虛擬環境：$VENV_PY" >&2
  exit 1
fi

if [[ ! -f "$MODEL_PATH" ]]; then
  echo "找不到 Mortal 模型檔：$MODEL_PATH" >&2
  exit 1
fi

exec "$VENV_PY" "$SCRIPT_DIR/server.py"
