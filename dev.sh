#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
BACKEND_DIR="$ROOT_DIR/backend"
LOG_DIR="$ROOT_DIR/logs"

BACKEND_LOG="$LOG_DIR/backend.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

# Use colors only when outputting to a terminal
if [ -t 1 ]; then
  C_RESET="\033[0m"
  C_BACKEND="\033[36m"   # cyan
  C_FRONTEND="\033[35m"  # magenta
  C_INFO="\033[32m"      # green
  C_WARN="\033[33m"      # yellow
  C_ERR="\033[31m"       # red
else
  C_RESET=""
  C_BACKEND=""
  C_FRONTEND=""
  C_INFO=""
  C_WARN=""
  C_ERR=""
fi

info() { printf "%b[dev]%b %s\n" "$C_INFO" "$C_RESET" "$*"; }
warn() { printf "%b[dev]%b %s\n" "$C_WARN" "$C_RESET" "$*" >&2; }
err()  { printf "%b[dev]%b %s\n" "$C_ERR" "$C_RESET" "$*" >&2; }

# Pick existing venv (backend/venv or backend/.venv), default to backend/venv
if [ -d "$BACKEND_DIR/.venv" ] && [ ! -d "$BACKEND_DIR/venv" ]; then
  VENV_DIR="$BACKEND_DIR/.venv"
else
  VENV_DIR="$BACKEND_DIR/venv"
fi

VENV_PYTHON="$VENV_DIR/bin/python"
VENV_PIP="$VENV_DIR/bin/pip"

setup_python_env() {
  local req_file="$BACKEND_DIR/requirements.txt"

  if [ ! -f "$req_file" ]; then
    err "Missing $req_file"
    exit 1
  fi

  if [ ! -x "$VENV_PYTHON" ]; then
    if ! command -v python3 >/dev/null 2>&1; then
      err "python3 is required but was not found in PATH."
      exit 1
    fi

    info "Creating Python virtual environment at ${VENV_DIR#"$ROOT_DIR"/}..."
    python3 -m venv "$VENV_DIR"

    info "Installing backend Python dependencies..."
    "$VENV_PIP" install --upgrade pip
    "$VENV_PIP" install -r "$req_file"
  elif ! "$VENV_PYTHON" -c "import uvicorn, fastapi" >/dev/null 2>&1; then
    warn "Python venv found, but required packages (uvicorn/fastapi) are missing."
    info "Installing backend Python dependencies..."
    "$VENV_PIP" install -r "$req_file"
  else
    info "Using existing Python venv at ${VENV_DIR#"$ROOT_DIR"/}."
  fi
}

check_frontend() {
  if [ ! -f "$FRONTEND_DIR/package.json" ]; then
    err "Missing $FRONTEND_DIR/package.json"
    exit 1
  fi

  if command -v pnpm >/dev/null 2>&1; then
    FRONTEND_CMD=(pnpm dev)
  elif command -v npm >/dev/null 2>&1; then
    FRONTEND_CMD=(npm run dev)
  else
    err "Neither pnpm nor npm was found in PATH."
    exit 1
  fi

  if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
    warn "frontend/node_modules not found. Install dependencies first or run 'cd frontend && pnpm install'."
  fi
}

mkdir -p "$LOG_DIR"
: > "$BACKEND_LOG"
: > "$FRONTEND_LOG"

setup_python_env
check_frontend

PIDS=()

cleanup() {
  local exit_code=$?
  trap - SIGINT SIGTERM EXIT
  if [ "${#PIDS[@]}" -gt 0 ]; then
    info "Stopping dev servers..."
    for pid in "${PIDS[@]}"; do
      if kill -0 "$pid" 2>/dev/null; then
        # Kill the process group so child servers (next/uvicorn reloader) also stop
        kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
      fi
    done
    wait "${PIDS[@]}" 2>/dev/null || true
  fi
  exit "$exit_code"
}

trap cleanup SIGINT SIGTERM EXIT

prefix_and_log() {
  local label="$1"
  local color="$2"
  local logfile="$3"
  while IFS= read -r line || [ -n "$line" ]; do
    printf "%s\n" "$line" >> "$logfile"
    printf "%b[%s]%b %s\n" "$color" "$label" "$C_RESET" "$line"
  done
}

info "Starting backend  -> http://localhost:$BACKEND_PORT (log: logs/backend.log)"
info "Starting frontend -> http://localhost:$FRONTEND_PORT (log: logs/frontend.log)"
info "Press Ctrl+C to stop both servers."

# Run backend in its own process group, streaming + logging stdout/stderr
(
  cd "$BACKEND_DIR"
  export PYTHONUNBUFFERED=1
  exec setsid "$VENV_PYTHON" -m uvicorn main:app --host 0.0.0.0 --port "$BACKEND_PORT" --reload
) > >(prefix_and_log "backend" "$C_BACKEND" "$BACKEND_LOG") 2>&1 &
BACKEND_PID=$!
PIDS+=("$BACKEND_PID")

# Run frontend in its own process group, streaming + logging stdout/stderr
(
  cd "$FRONTEND_DIR"
  export FORCE_COLOR=1
  export PORT="$FRONTEND_PORT"
  exec setsid "${FRONTEND_CMD[@]}"
) > >(prefix_and_log "frontend" "$C_FRONTEND" "$FRONTEND_LOG") 2>&1 &
FRONTEND_PID=$!
PIDS+=("$FRONTEND_PID")

# Wait until either server exits
wait -n "$BACKEND_PID" "$FRONTEND_PID"
