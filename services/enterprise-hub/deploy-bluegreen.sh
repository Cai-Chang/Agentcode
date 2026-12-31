#!/usr/bin/env bash
# Zero-downtime Blue/Green hot-swap deployment script for Enterprise Hub on 192.168.210.11
# Usage: bash /home/bld/beiliande-enterprise-hub/deploy-bluegreen.sh
set -euo pipefail

BASE_DIR="/home/bld/beiliande-enterprise-hub"
NODE_BIN="$BASE_DIR/node/bin/node"
APP_ENTRY="$BASE_DIR/app/server.mjs"
PROXY_ENTRY="$BASE_DIR/app/bluegreen-proxy.mjs"
DB_PATH="$BASE_DIR/data/enterprise-hub.sqlite"
STATE_FILE="$BASE_DIR/active-slot.json"

export HUB_DB_PATH="$DB_PATH"
export EMBEDDING_BASE_URL="${EMBEDDING_BASE_URL:-http://127.0.0.1:8001/v1}"
export EMBEDDING_MODEL="${EMBEDDING_MODEL:-BAAI/bge-m3}"
export PROXY_STATE_FILE="$STATE_FILE"

cd "$BASE_DIR"

# 1. Determine current active port from proxy (or default to 18781 if first boot)
CURRENT_PORT=""
if curl -sf http://127.0.0.1:18780/status >/tmp/bg-status.json 2>/dev/null; then
  CURRENT_PORT="$(python3 -c 'import json; print(json.load(open("/tmp/bg-status.json"))["activePort"])' 2>/dev/null || true)"
fi

if [ "$CURRENT_PORT" = "18781" ]; then
  NEXT_PORT=18782
  NEXT_SLOT="green"
  OLD_PORT=18781
elif [ "$CURRENT_PORT" = "18782" ]; then
  NEXT_PORT=18781
  NEXT_SLOT="blue"
  OLD_PORT=18782
else
  NEXT_PORT=18781
  NEXT_SLOT="blue"
  OLD_PORT=""
fi

echo "[deploy] Starting new $NEXT_SLOT instance on 127.0.0.1:$NEXT_PORT ..."
# Clean any stale process on NEXT_PORT before starting
OLD_STALE_PID="$(ss -tlnp 2>/dev/null | grep ":$NEXT_PORT " | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -n 1 || true)"
if [ -n "$OLD_STALE_PID" ]; then
  kill -TERM "$OLD_STALE_PID" 2>/dev/null || true
  sleep 1
fi

HUB_HOST=127.0.0.1 HUB_PORT="$NEXT_PORT" setsid "$NODE_BIN" "$APP_ENTRY" \
  > "$BASE_DIR/hub-${NEXT_SLOT}.log" 2>&1 < /dev/null &
NEW_PID=$!

# 2. Wait for new instance health check
READY=0
for i in $(seq 1 40); do
  if curl -sf "http://127.0.0.1:${NEXT_PORT}/health" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.5
done

if [ "$READY" != "1" ]; then
  echo "[deploy] ERROR: New instance on $NEXT_PORT failed health check!"
  tail -n 20 "$BASE_DIR/hub-${NEXT_SLOT}.log" || true
  kill -TERM "$NEW_PID" 2>/dev/null || true
  exit 1
fi
echo "[deploy] New $NEXT_SLOT instance (pid=$NEW_PID) is HEALTHY on 127.0.0.1:$NEXT_PORT."

# 3. Ensure bluegreen-proxy is running on 0.0.0.0:8787
if ! curl -sf http://127.0.0.1:18780/status >/dev/null 2>&1; then
  # First-time cutover from single-process 8787 -> bluegreen-proxy 8787
  LEGACY_PID="$(ss -tlnp 2>/dev/null | grep ':8787 ' | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -n 1 || true)"
  if [ -n "$LEGACY_PID" ]; then
    echo "[deploy] Stopping legacy direct-8787 instance (pid=$LEGACY_PID) for one-time proxy bootstrap..."
    kill -TERM "$LEGACY_PID" 2>/dev/null || true
    sleep 1
  fi
  echo "{\"activePort\": $NEXT_PORT, \"slot\": \"$NEXT_SLOT\"}" > "$STATE_FILE"
  PROXY_HOST=0.0.0.0 PROXY_PORT=8787 CONTROL_PORT=18780 setsid "$NODE_BIN" "$PROXY_ENTRY" \
    > "$BASE_DIR/proxy.log" 2>&1 < /dev/null &
  sleep 1
  curl -sf http://127.0.0.1:18780/status >/dev/null
  echo "[deploy] Blue/Green proxy is UP on 0.0.0.0:8787 -> $NEXT_SLOT ($NEXT_PORT)."
else
  # Atomic 0ms switch!
  SWITCH_RES="$(curl -sf -X POST http://127.0.0.1:18780/switch \
    -H 'Content-Type: application/json' \
    -d "{\"targetPort\": $NEXT_PORT}")"
  echo "[deploy] Atomic switch complete: $SWITCH_RES"

  # 4. Gracefully drain old instance (in-flight SSE streams continue uninterrupted until finished!)
  if [ -n "$OLD_PORT" ]; then
    OLD_PID="$(ss -tlnp 2>/dev/null | grep ":$OLD_PORT " | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -n 1 || true)"
    if [ -n "$OLD_PID" ]; then
      echo "[deploy] Sending SIGTERM to old instance on $OLD_PORT (pid=$OLD_PID) for graceful drain..."
      kill -TERM "$OLD_PID" 2>/dev/null || true
    fi
  fi
fi

echo "[deploy] DONE! Public endpoint http://192.168.210.11:8787 is now serving $NEXT_SLOT ($NEXT_PORT)."
curl -sf http://127.0.0.1:18780/status
echo ""
