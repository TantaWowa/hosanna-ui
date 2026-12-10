#!/bin/bash
# check-cursor-performance.sh
#
# Prints Cursor file descriptor health: system-wide FDs, per-window extension host FDs,
# subprocess counts, and EMFILE errors. Helps diagnose EMFILE exhaustion.
#
# Usage:
#   ./scripts/check-cursor-performance.sh           # One-time snapshot
#   ./scripts/check-cursor-performance.sh --watch    # Sample every 60s, show trend
#   ./scripts/check-cursor-performance.sh --trend    # Show recent trend from log
#
# Log file: ~/.cursor-performance.log (when using --watch)

set -e

LOG_FILE="${CURSOR_PERF_LOG:-$HOME/.cursor-performance.log}"
SAMPLE_INTERVAL=60

snapshot() {
  echo "=== System-wide file descriptors ==="
  sysctl kern.num_files
  echo ""

  echo "=== Cursor main process uptime ==="
  main_pid=$(pgrep -f "Cursor.app" | head -1)
  if [ -n "$main_pid" ]; then
    uptime=$(ps -p "$main_pid" -o etime= 2>/dev/null | tr -d ' ')
    echo "  PID $main_pid uptime: $uptime"
  else
    echo "  (Cursor not running)"
  fi
  echo ""

  echo "=== Total FDs across all Cursor processes ==="
  total=0
  count=0
  for pid in $(pgrep -f "Cursor" 2>/dev/null); do
    fds=$(lsof -p "$pid" 2>/dev/null | wc -l | tr -d ' ')
    total=$((total + fds))
    count=$((count + 1))
  done
  echo "  Total: $total FDs across $count processes"
  echo ""

  echo "=== Extension host FD counts (user) ==="
  ps aux | grep "extension-host (user)" | grep -v grep | while read -r line; do
    pid=$(echo "$line" | awk '{print $2}')
    tag=$(echo "$line" | grep -o '\[.*\]' || echo "?")
    fds=$(lsof -p "$pid" 2>/dev/null | wc -l | tr -d ' ')
    echo "  Window $tag PID $pid: $fds FDs"
  done
  if ! ps aux | grep -q "[e]xtension-host (user)"; then
    echo "  (none)"
  fi
  echo ""

  echo "=== Subprocess counts ==="
  echo "  Vitest workers: $(pgrep -f 'vitest' 2>/dev/null | wc -l | tr -d ' ')"
  echo "  esbuild: $(pgrep -f 'esbuild' 2>/dev/null | wc -l | tr -d ' ')"
  echo "  node in .cursor/extensions: $(pgrep -f '\.cursor/extensions' 2>/dev/null | wc -l | tr -d ' ')"
  echo ""

  echo "=== EMFILE in current session logs ==="
  log_base="$HOME/Library/Application Support/Cursor/logs"
  log_dir=$(ls -t "$log_base" 2>/dev/null | head -1)
  if [ -n "$log_dir" ]; then
    full_path="$log_base/$log_dir"
    emfile_total=0
    for w in window1 window2 window3 window4 window5 window6 window7; do
      log="$full_path/$w/exthost/exthost.log"
      if [ -f "$log" ]; then
        c=$(grep -c "EMFILE" "$log" 2>/dev/null | tr -d '[:space:]' || echo 0)
        c=${c:-0}
        echo "  $w: $c EMFILE"
        emfile_total=$((emfile_total + c))
      fi
    done
    echo "  Session: $log_dir"
    if [ "$emfile_total" -gt 0 ]; then
      echo "  *** WARNING: $emfile_total total EMFILE errors ***"
    fi
  else
    echo "  (no Cursor logs found)"
  fi
}

# Output numeric values for logging (kern, total, max_ext, emfile, windows, uptime_sec)
snapshot_values() {
  kern=$(sysctl -n kern.num_files 2>/dev/null || echo 0)
  total=0
  max_ext=0
  min_ext=9999
  for pid in $(pgrep -f "Cursor" 2>/dev/null); do
    fds=$(lsof -p "$pid" 2>/dev/null | wc -l | tr -d ' ')
    total=$((total + fds))
  done
  windows=0
  for pid in $(ps aux | grep "extension-host (user)" | grep -v grep | awk '{print $2}'); do
    fds=$(lsof -p "$pid" 2>/dev/null | wc -l | tr -d ' ')
    [ "$fds" -gt "$max_ext" ] && max_ext=$fds
    [ "$fds" -lt "$min_ext" ] && [ "$fds" -gt 0 ] && min_ext=$fds
    windows=$((windows + 1))
  done
  [ "$min_ext" -eq 9999 ] && min_ext=0
  log_base="$HOME/Library/Application Support/Cursor/logs"
  log_dir=$(ls -t "$log_base" 2>/dev/null | head -1)
  emfile=0
  if [ -n "$log_dir" ]; then
    full_path="$log_base/$log_dir"
    for w in window1 window2 window3 window4 window5 window6 window7; do
      log="$full_path/$w/exthost/exthost.log"
      if [ -f "$log" ]; then
        n=$(grep -c "EMFILE" "$log" 2>/dev/null | tr -d '[:space:]' || echo 0)
        emfile=$((emfile + ${n:-0}))
      fi
    done
  fi
  main_pid=$(pgrep -f "Cursor.app" | head -1)
  uptime_str=""
  if [ -n "$main_pid" ]; then
    uptime_str=$(ps -p "$main_pid" -o etime= 2>/dev/null | tr -d ' ' || echo "")
  fi
  echo "$kern $total $max_ext $emfile $windows $main_pid $uptime_str $min_ext"
}

# Format number (with commas if printf supports it)
fmt_num() { printf "%'d" "$1" 2>/dev/null || printf "%d" "$1"; }

# Format uptime (raw etime string from ps, e.g. "29:41" or "1-02:30:45")
fmt_uptime() { [ -z "$1" ] && echo "—" || echo "$1"; }

# Show comparison table (Last | Now | Change) and pretty graph
show_comparison_and_graph() {
  local now_vals
  now_vals=($(snapshot_values))
  local now_kern=${now_vals[0]} now_total=${now_vals[1]} now_max_ext=${now_vals[2]} now_emfile=${now_vals[3]}
  local now_windows=${now_vals[4]} now_pid=${now_vals[5]} now_uptime=${now_vals[6]} now_min_ext=${now_vals[7]}

  # Read last from log (most recent line, before we append)
  # Log format: ts kern total max_ext emfile windows pid uptime min_ext
  local last_kern last_total last_max_ext last_emfile last_windows last_pid last_uptime last_min_ext
  if [ -f "$LOG_FILE" ] && [ -s "$LOG_FILE" ]; then
    last_line=$(tail -1 "$LOG_FILE")
    IFS=$'\t' read -r _ last_kern last_total last_max_ext last_emfile last_windows last_pid last_uptime last_min_ext _ <<< "${last_line}"$'\t'
    # Validate numeric fields (old log may have fewer cols)
    [[ ! "$last_kern" =~ ^[0-9]+$ ]] && last_kern=""
    [[ ! "$last_total" =~ ^[0-9]+$ ]] && last_total=""
    [[ ! "$last_max_ext" =~ ^[0-9]+$ ]] && last_max_ext=""
    [[ ! "$last_emfile" =~ ^[0-9]+$ ]] && last_emfile=""
    [[ ! "$last_windows" =~ ^[0-9]+$ ]] && last_windows=""
    [[ ! "$last_min_ext" =~ ^[0-9]+$ ]] && last_min_ext=""
  fi

  # Append current to log
  ts=$(date '+%Y-%m-%dT%H:%M:%S')
  echo "$ts	$now_kern	$now_total	$now_max_ext	$now_emfile	$now_windows	$now_pid	$now_uptime	$now_min_ext" >> "$LOG_FILE"

  # Build change strings
  local ch_kern ch_total ch_ext ch_emfile ch_uptime ch_windows
  if [ -n "$last_kern" ] && [[ "$last_kern" =~ ^[0-9]+$ ]]; then
    diff=$((now_kern - last_kern))
    [ "$diff" -gt 0 ] && ch_kern="+$(fmt_num $diff)" || ch_kern="$(fmt_num $diff)"
  else
    ch_kern="—"
  fi
  if [ -n "$last_total" ] && [[ "$last_total" =~ ^[0-9]+$ ]]; then
    diff=$((now_total - last_total))
    [ "$diff" -gt 0 ] && ch_total="+$(fmt_num $diff)" || ch_total="$(fmt_num $diff)"
  else
    ch_total="—"
  fi
  if [ -n "$last_max_ext" ] && [[ "$last_max_ext" =~ ^[0-9]+$ ]]; then
    diff=$((now_max_ext - last_max_ext))
    if [ "$diff" -eq 0 ]; then ch_ext="Stable"
    elif [ "$diff" -gt 0 ]; then ch_ext="+$diff"
    else ch_ext="$diff"; fi
  else
    ch_ext="—"
  fi
  if [ -n "$last_emfile" ] && [[ "$last_emfile" =~ ^[0-9]+$ ]]; then
    [ "$now_emfile" -eq 0 ] && [ "$last_emfile" -eq 0 ] && ch_emfile="None" || ch_emfile="+$((now_emfile - last_emfile))"
  else
    ch_emfile="—"
  fi
  if [ -n "$last_pid" ] && [ -n "$now_pid" ]; then
    [ "$last_pid" = "$now_pid" ] && ch_uptime="No restart" || ch_uptime="Restarted"
  else
    ch_uptime="—"
  fi
  if [ -n "$last_windows" ] && [[ "$last_windows" =~ ^[0-9]+$ ]]; then
    diff=$((now_windows - last_windows))
    [ "$diff" -gt 0 ] && ch_windows="+$diff" || ch_windows="$diff"
  else
    ch_windows="—"
  fi

  # Print comparison table
  echo ""
  echo "┌──────────────────────────┬──────────────┬──────────────┬──────────────┐"
  echo "│ Metric                   │ Last         │ Now          │ Change       │"
  echo "├──────────────────────────┼──────────────┼──────────────┼──────────────┤"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "System-wide FDs" "${last_kern:-—}" "$(fmt_num $now_kern)" "$ch_kern"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "Total Cursor FDs" "${last_total:-—}" "$(fmt_num $now_total)" "$ch_total"
  local last_ext_range="—" now_ext_range="${now_min_ext}–${now_max_ext}"
  [ -n "$last_min_ext" ] && [ -n "$last_max_ext" ] && last_ext_range="${last_min_ext}–${last_max_ext}"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "Extension host FDs" "$last_ext_range" "$now_ext_range" "$ch_ext"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "EMFILE errors" "${last_emfile:-0}" "$now_emfile" "$ch_emfile"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "Cursor main uptime" "$(fmt_uptime $last_uptime)" "$(fmt_uptime $now_uptime)" "$ch_uptime"
  printf "│ %-24s │ %-12s │ %-12s │ %-12s │\n" "Windows" "${last_windows:-—}" "$now_windows" "$ch_windows"
  echo "└──────────────────────────┴──────────────┴──────────────┴──────────────┘"
  echo ""

  # Pretty graph (sparklines)
  if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE")" -ge 2 ]; then
    echo "┌─────────────────────────────────────────────────────────────────────────┐"
    echo "│ Cursor Performance Over Time (last 20 samples)                           │"
    echo "├─────────────────────────────────────────────────────────────────────────┤"
    vals_kern=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $2}'))
    vals_total=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $3}'))
    vals_ext=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $4}'))
    vals_emfile=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $5}'))
    min_kern=$(printf '%s\n' "${vals_kern[@]}" | sort -n | head -1)
    max_kern=$(printf '%s\n' "${vals_kern[@]}" | sort -n | tail -1)
    min_total=$(printf '%s\n' "${vals_total[@]}" | sort -n | head -1)
    max_total=$(printf '%s\n' "${vals_total[@]}" | sort -n | tail -1)
    min_ext=$(printf '%s\n' "${vals_ext[@]}" | sort -n | head -1)
    max_ext=$(printf '%s\n' "${vals_ext[@]}" | sort -n | tail -1)
    min_emfile=$(printf '%s\n' "${vals_emfile[@]}" | sort -n | head -1)
    max_emfile=$(printf '%s\n' "${vals_emfile[@]}" | sort -n | tail -1)
    echo -n "│ kern.num_files  "
    for v in "${vals_kern[@]}"; do printf "%s" "$(sparkline "$v" "$min_kern" "$max_kern")"; done
    printf "  (%s - %s)\n" "$(fmt_num $min_kern)" "$(fmt_num $max_kern)"
    echo -n "│ total Cursor    "
    for v in "${vals_total[@]}"; do printf "%s" "$(sparkline "$v" "$min_total" "$max_total")"; done
    printf "  (%s - %s)\n" "$(fmt_num $min_total)" "$(fmt_num $max_total)"
    echo -n "│ max ext host    "
    for v in "${vals_ext[@]}"; do printf "%s" "$(sparkline "$v" "$min_ext" "$max_ext")"; done
    printf "  (%s - %s)\n" "$min_ext" "$max_ext"
    echo -n "│ EMFILE          "
    for v in "${vals_emfile[@]}"; do printf "%s" "$(sparkline "$v" "$min_emfile" "$max_emfile")"; done
    printf "  (%s - %s)\n" "$min_emfile" "$max_emfile"
    echo "└─────────────────────────────────────────────────────────────────────────┘"
  fi
  echo ""
  echo "Log: $LOG_FILE  (run with --watch to sample every ${SAMPLE_INTERVAL}s)"
}

# Simple ASCII sparkline: value, min, max -> character height 0-7
sparkline() {
  local val=$1 min=$2 max=$3
  local range=$((max - min))
  [ "$range" -lt 1 ] && range=1
  local h=$(( (val - min) * 8 / range ))
  [ "$h" -lt 0 ] && h=0
  [ "$h" -gt 7 ] && h=7
  local chars=("▁" "▂" "▃" "▄" "▅" "▆" "▇" "█")
  echo -n "${chars[$h]}"
}

show_trend() {
  if [ ! -f "$LOG_FILE" ]; then
    echo "No log file found. Run with --watch first to collect samples."
    exit 1
  fi
  echo "=== Cursor performance trend (last 20 samples) ==="
  echo ""

  # Parse log: timestamp<TAB>kern<TAB>total<TAB>max_ext<TAB>emfile
  tail -20 "$LOG_FILE" | while IFS=$'\t' read -r ts kern total max_ext emfile; do
    [ -z "$ts" ] && continue
    printf "  %s  kern:%6s  total:%6s  max_ext:%4s  EMFILE:%s\n" "$ts" "$kern" "$total" "$max_ext" "$emfile"
  done

  echo ""
  echo "=== Sparklines (last 20) ==="
  vals_kern=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $2}'))
  vals_total=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $3}'))
  vals_ext=($(tail -20 "$LOG_FILE" | awk -F'\t' '{print $4}'))

  min_kern=$(printf '%s\n' "${vals_kern[@]}" | sort -n | head -1)
  max_kern=$(printf '%s\n' "${vals_kern[@]}" | sort -n | tail -1)
  min_total=$(printf '%s\n' "${vals_total[@]}" | sort -n | head -1)
  max_total=$(printf '%s\n' "${vals_total[@]}" | sort -n | tail -1)
  min_ext=$(printf '%s\n' "${vals_ext[@]}" | sort -n | head -1)
  max_ext=$(printf '%s\n' "${vals_ext[@]}" | sort -n | tail -1)

  echo -n "  kern.num_files: "
  for v in "${vals_kern[@]}"; do
    printf "%s" "$(sparkline "$v" "$min_kern" "$max_kern")"
  done
  echo "  ($min_kern - $max_kern)"

  echo -n "  total Cursor:  "
  for v in "${vals_total[@]}"; do
    printf "%s" "$(sparkline "$v" "$min_total" "$max_total")"
  done
  echo "  ($min_total - $max_total)"

  echo -n "  max ext host:  "
  for v in "${vals_ext[@]}"; do
    printf "%s" "$(sparkline "$v" "$min_ext" "$max_ext")"
  done
  echo "  ($min_ext - $max_ext)"

  echo ""
  echo "Log: $LOG_FILE"
}

watch_mode() {
  echo "Starting Cursor performance monitor (sample every ${SAMPLE_INTERVAL}s)"
  echo "Log: $LOG_FILE"
  echo "Press Ctrl+C to stop"
  echo ""

  while true; do
    clear 2>/dev/null || true
    echo "=== Cursor performance @ $(date '+%Y-%m-%d %H:%M:%S') ==="
    show_comparison_and_graph
    echo ""
    echo "Next sample in ${SAMPLE_INTERVAL}s... (Ctrl+C to stop)"
    sleep "$SAMPLE_INTERVAL"
  done
}

case "${1:-}" in
  --watch)
    watch_mode
    ;;
  --trend)
    show_trend
    ;;
  --help|-h)
    echo "Usage: $0 [--watch|--trend]"
    echo ""
    echo "  (no args)  Snapshot + comparison table (Last|Now|Change) + sparkline graph"
    echo "  --watch    Sample every ${SAMPLE_INTERVAL}s, append to $LOG_FILE"
    echo "  --trend    Show last 20 samples + sparklines from log"
    echo ""
    echo "Each run appends to the log. Comparison uses previous sample as 'Last'."
    echo "Set CURSOR_PERF_LOG to override log path."
    ;;
  *)
    snapshot
    show_comparison_and_graph
    ;;
esac
