#!/usr/bin/env bash
# Local development only; no externally accessible listener or cloud endpoint.
set -euo pipefail
home="$HOME/.cache/skilltrackr-llm"
runtime="$home/llama-b13712"
model="$home/qwen2.5-1.5b-instruct-q4_k_m.gguf"
[[ -d "$runtime" && -f "$model" ]] || { echo "Run bash ops/scripts/install_local_llm.sh first." >&2; exit 1; }
server="$(find "$runtime" -name llama-server -print -quit)"
[[ -n "$server" && -x "$server" ]] || { echo "llama-server not found." >&2; exit 1; }
printf '%s  %s\n' '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e' "$model" | sha256sum --check --status ||
  { echo "STOP: model checksum mismatch." >&2; exit 1; }
export LD_LIBRARY_PATH="$(dirname "$server"):$runtime/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$server" --model "$model" --alias skilltrackr-qwen25-1.5b-q4km \
  --host 127.0.0.1 --port 8010 --threads 2 --threads-batch 2 \
  --ctx-size 4096 --parallel 1 --n-gpu-layers 0 --no-ui --no-context-shift
