#!/usr/bin/env bash
# Host-side launcher for the private Linux review display.
set -euo pipefail
if [[ $# != 3 || ! $2 =~ ^:[0-9]+$ || ! -r $3 ]]; then
  echo "Usage: $0 XEPHYR :DISPLAY PRIVATE_XAUTHORITY" >&2
  exit 2
fi
xephyr=$1
display=$2
authority=$3
if [[ -e /tmp/.X11-unix/X${display#:} || -e /tmp/.X${display#:}-lock ]]; then
  echo "The requested review display is already in use." >&2
  exit 1
fi
"$xephyr" "$display" -name researchos-r01 -title ResearchOS -screen 1280x800 -dpi 96 \
  -resizeable -no-host-grab -noreset -nolisten tcp -auth "$authority" &
server=$!
fitter=
stop_display() {
  if [[ -n "$fitter" ]]; then kill "$fitter" 2>/dev/null || true; fi
  kill "$server" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap stop_display EXIT
trap 'exit 0' TERM INT
export DISPLAY="$display" XAUTHORITY="$authority"
for ((i=0; i<100; i++)); do
  kill -0 "$server"
  if xdpyinfo >/dev/null 2>&1; then break; fi
  sleep .1
done
if ! xdpyinfo >/dev/null 2>&1; then
  echo "The private review display did not become ready." >&2
  exit 1
fi
perl "$(dirname "$0")/linux-review-fit.pl" "$display" &
fitter=$!
wait -n "$server" "$fitter"
