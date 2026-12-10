#!/bin/bash

###########################################################################
# Enable Perfetto Tracing
# This script enables Perfetto tracing on a Roku device via ECP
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

# Default channel ID is "dev" (can be overridden via CHANNEL_ID env var)
CHANNEL_ID=${CHANNEL_ID:-dev}

echo "Enabling Perfetto tracing on Roku device at $ROKU_IP_ADDRESS..."
echo "Channel ID: $CHANNEL_ID"

# Enable Perfetto tracing via ECP
response=$(curl -s -X POST "http://$ROKU_IP_ADDRESS:8060/perfetto/enable/$CHANNEL_ID")

if [ $? -eq 0 ]; then
  echo "Perfetto tracing enabled successfully!"
  echo "Response:"
  echo "$response" | xmllint --format - 2>/dev/null || echo "$response"
else
  echo "Error: Failed to enable Perfetto tracing"
  echo "Make sure:"
  echo "  1. The Roku device is on the same network"
  echo "  2. The IP address is correct: $ROKU_IP_ADDRESS"
  echo "  3. The device supports Perfetto (Roku OS 15.1+)"
  exit 1
fi
