#!/usr/bin/env bash
# Explicitly download pinned CPU runtime and public GGUF model outside Git.
set -euo pipefail
[[ "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]] ||
  { echo "This package is for Linux x86_64 Codespaces." >&2; exit 1; }
home="$HOME/.cache/skilltrackr-llm"
mkdir -p "$home"
runtime="$home/llama-b13712"
archive="$home/llama-b13712-bin-ubuntu-x64.tar.gz"
model="$home/qwen2.5-1.5b-instruct-q4_k_m.gguf"
runtime_sha=d3c9ba3865eb52b2eea80f84a3185cf6a2cb4b5a80c8909d43f5eda2368bfeec
model_sha=6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e
if [[ ! -f "$archive" || ! -f "$model" ]]; then
  free_kb="$(df -Pk "$home" | awk 'END{print $4}')"
  [[ "$free_kb" =~ ^[0-9]+$ ]] && (( free_kb >= 2097152 )) ||
    { echo "At least 2 GiB free is recommended for the runtime and model." >&2; exit 1; }
fi
temp=""
stage=""
cleanup() {
  [[ -z "$temp" ]] || rm -f -- "$temp"
  [[ -z "$stage" ]] || rm -rf -- "$stage"
}
trap cleanup EXIT
download_checked() {
  local url="$1" sha="$2" destination="$3"
  if [[ ! -f "$destination" ]]; then
    temp="$(mktemp "$home/.download.XXXXXX")"
    curl --fail --location --retry 2 --progress-bar --proto '=https' "$url" --output "$temp"
    printf '%s  %s\n' "$sha" "$temp" | sha256sum --check --status || { echo "STOP: downloaded file failed checksum." >&2; exit 1; }
    mv -- "$temp" "$destination"
    temp=""
  fi
  if ! printf '%s  %s\n' "$sha" "$destination" | sha256sum --check --status; then
    echo "STOP: checksum mismatch: $destination. Do not run this file." >&2
    exit 1
  fi
}
download_checked 'https://github.com/ggml-org/llama.cpp/releases/download/b13712/llama-b13712-bin-ubuntu-x64.tar.gz' "$runtime_sha" "$archive"
if [[ ! -d "$runtime" ]]; then
  stage="$(mktemp -d "$home/.runtime.XXXXXX")"
  tar --no-same-owner --no-same-permissions -xzf "$archive" -C "$stage"
  server="$(find "$stage" -name llama-server -print -quit)"
  [[ -n "$server" && -x "$server" ]] || { echo "llama-server not found in archive." >&2; exit 1; }
  mv -- "$stage" "$runtime"
  stage=""
fi
download_checked 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/dd26da440ef0330c47919d1ecae0966d24022222/qwen2.5-1.5b-instruct-q4_k_m.gguf' "$model_sha" "$model"
server="$(find "$runtime" -name llama-server -print -quit)"
[[ -n "$server" && -x "$server" ]] || { echo "llama-server not found; inspect runtime cache." >&2; exit 1; }
server_dir="$(dirname "$server")"
LD_LIBRARY_PATH="$server_dir:$runtime/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" "$server" --version
echo "Local LLM runtime and model SHA-256: VERIFIED"
du -h "$model"
echo "Local LLM: READY"
