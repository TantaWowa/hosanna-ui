#!/bin/bash

###########################################################################
# Record Perfetto Tracing
# This script records Perfetto traces from a Roku device via WebSocket
# This script will enable Perfetto first using enable-perfetto.sh
###########################################################################

# Function to load .env file
load_env_file() {
  local env_file=$1
  if [ -f "$env_file" ]; then
    # Read .env file line by line and export variables
    while IFS= read -r line || [ -n "$line" ]; do
      # Skip empty lines and comments
      if [[ -z "$line" ]] || [[ "$line" =~ ^[[:space:]]*# ]]; then
        continue
      fi
      # Remove leading/trailing whitespace
      line=$(echo "$line" | xargs)
      # Export the variable if it contains an equals sign
      if [[ "$line" == *"="* ]]; then
        export "$line"
      fi
    done < "$env_file"
    return 0
  fi
  return 1
}

# Load .env file - check .vscode/.env first, then root .env
ENV_FILE=""
if [ -f .vscode/.env ]; then
  ENV_FILE=".vscode/.env"
  load_env_file "$ENV_FILE"
elif [ -f .env ]; then
  ENV_FILE=".env"
  load_env_file "$ENV_FILE"
fi

# Determine Roku IP from .env file or environment variable
# Priority: ROKU_DEV_TARGET > ROKU_IP > default
if [ -z "$ROKU_DEV_TARGET" ] && [ -z "$ROKU_IP" ]; then
  echo "Error: ROKU_DEV_TARGET or ROKU_IP not set in .env file or environment"
  echo ""
  if [ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ]; then
    echo "Found .env file at: $ENV_FILE"
    echo "Contents:"
    cat "$ENV_FILE" | grep -v '^#' | grep -v '^$' || echo "  (empty or only comments)"
  else
    echo ".env file not found in .vscode/.env or .env"
    echo "Current directory: $(pwd)"
  fi
  echo ""
  echo "Please set one of these variables in your .env file:"
  echo "  ROKU_DEV_TARGET=<ROKU DEVICE IP>"
  echo "  or"
  echo "  ROKU_IP=<ROKU DEVICE IP>"
  exit 1
fi

# Use ROKU_DEV_TARGET if available, otherwise use ROKU_IP
ROKU_IP_ADDRESS=${ROKU_DEV_TARGET:-$ROKU_IP}

# Check if websocat is installed
if ! command -v websocat &> /dev/null; then
  echo "Error: websocat is not installed"
  echo ""
  echo "Install websocat using one of these methods:"
  echo "  macOS: brew install websocat"
  echo "  Linux: cargo install websocat"
  echo "  Or download from: https://github.com/vi/websocat"
  exit 1
fi

# Output file (can be overridden via OUTPUT_FILE env var)
OUTPUT_FILE=${OUTPUT_FILE:-perfetto_data.trace}
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
OUTPUT_FILE="${OUTPUT_FILE%.trace}_${TIMESTAMP}.trace"

# Enable Perfetto tracing (unless explicitly skipped)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENABLE_SCRIPT="$SCRIPT_DIR/enable-perfetto.sh"

if [ "${SKIP_PERFETTO_ENABLE:-0}" != "1" ]; then
  if [ ! -f "$ENABLE_SCRIPT" ]; then
    echo "Error: enable-perfetto.sh not found at: $ENABLE_SCRIPT"
    echo "Set SKIP_PERFETTO_ENABLE=1 to skip enabling."
    exit 1
  fi

  echo "Enabling Perfetto tracing before recording..."
  # Forward CHANNEL_ID if set, otherwise enable-perfetto.sh will default to "dev"
  if ! CHANNEL_ID="${CHANNEL_ID:-}" "$ENABLE_SCRIPT"; then
    echo ""
    echo "Error: Failed to enable Perfetto tracing. Aborting trace recording."
    exit 1
  fi
  echo ""
fi

echo "Recording Perfetto trace from Roku device at $ROKU_IP_ADDRESS..."
echo "Output file: $OUTPUT_FILE"
echo ""
echo "Press Ctrl+C to stop recording"
echo ""

# Function to handle cleanup and show success message
cleanup_and_check() {
  echo ""
  if [ -f "$OUTPUT_FILE" ] && [ -s "$OUTPUT_FILE" ]; then
    FILE_SIZE=$(du -h "$OUTPUT_FILE" | cut -f1)
    echo "Perfetto trace recorded successfully!"
    echo "Trace file: $OUTPUT_FILE"
    echo "File size: $FILE_SIZE"
    echo ""
    echo "To view the trace, open it in Perfetto UI:"
    echo "  https://ui.perfetto.dev/"
    exit 0
  else
    echo "Error: Failed to record Perfetto trace"
    echo "Make sure:"
    echo "  1. Perfetto tracing is enabled (run enable-perfetto.sh first)"
    echo "  2. The Roku device is on the same network"
    echo "  3. The IP address is correct: $ROKU_IP_ADDRESS"
    echo "  4. The device supports Perfetto (Roku OS 15.1+)"
    exit 1
  fi
}

# Trap SIGINT (Ctrl+C) to handle graceful shutdown
trap cleanup_and_check INT

# Record Perfetto trace via WebSocket
# Use tee to show bytes being received (in hex format) while saving to file
# Set SHOW_TRAFFIC=0 to disable traffic logging
if [ "${SHOW_TRAFFIC:-1}" != "0" ]; then
  # Show hex dump of received data
  # Use bash process substitution to tee to both file and hexdump
  bash -c "websocat --binary 'ws://$ROKU_IP_ADDRESS:8060/perfetto-session' | tee >(hexdump -C | sed 's/^/  /') > '$OUTPUT_FILE'"
else
  # Save to file only
  websocat --binary "ws://$ROKU_IP_ADDRESS:8060/perfetto-session" > "$OUTPUT_FILE"
fi
EXIT_CODE=$?

# If websocat exited normally (not interrupted), check the result
if [ $EXIT_CODE -eq 0 ]; then
  cleanup_and_check
else
  # If websocat exited with error, check if file was created anyway
  cleanup_and_check
fi
