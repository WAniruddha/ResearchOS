#!/bin/sh
set -eu

if [ "$(uname -s)" != Linux ]; then
  echo 'The native file chooser test needs a Linux desktop runtime.' >&2
  exit 2
fi

private=$(mktemp -d)
cleanup() {
  # The document portal unmounts its private FUSE directory after D-Bus exits.
  for delay in 0.05 0.1 0.2 0.4 0.8 1.6; do
    if ! mountpoint -q -- "$private/runtime/doc" && rm -rf --one-file-system -- "$private"; then return; fi
    sleep "$delay"
  done
  echo 'The private file chooser runtime did not finish shutting down.' >&2
  return 1
}
trap cleanup EXIT
mkdir -m 700 "$private/runtime" "$private/config" "$private/data" "$private/cache"
export XDG_RUNTIME_DIR="$private/runtime" XDG_CONFIG_HOME="$private/config"
export XDG_DATA_HOME="$private/data" XDG_CACHE_HOME="$private/cache"
export RESEARCHOS_NATIVE_PICKER_TEST=1
unset WAYLAND_DISPLAY AT_SPI_BUS_ADDRESS
xvfb-run -a -s '-screen 0 1600x1000x24 -dpi 96 -nolisten tcp' \
  dbus-run-session -- sh -eu -c '
    dbus-monitor --session --profile "$2" > "$1/portal-calls" &
    watcher=$!
    trap "kill $watcher 2>/dev/null || true" EXIT
    ./node_modules/.bin/playwright test --grep @linux-picker
    calls=$(grep -c -F OpenFile "$1/portal-calls" || true)
    if [ "$calls" -ne 3 ]; then
      echo "Expected three native portal OpenFile calls, observed $calls." >&2
      exit 1
    fi
    echo "Verified all three native portal OpenFile calls."
  ' sh "$private" "type='method_call',interface='org.freedesktop.portal.FileChooser',member='OpenFile'"
