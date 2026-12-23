#!/bin/zsh -f
# Stay dormant between checks and manage only the process that we started.
zmodload zsh/zselect
cd "${0:A:h}" || exit 1
bridge=""
stop_bridge() {
  if [[ -n "$bridge" ]]; then
    kill -TERM "$bridge" 2>/dev/null
    wait "$bridge" 2>/dev/null
    bridge=""
  fi
}
trap 'stop_bridge; exit 0' TERM INT HUP
while true; do
  if [[ -n "$bridge" ]] && ! kill -0 "$bridge" 2>/dev/null; then
    wait "$bridge" 2>/dev/null
    bridge=""
  fi
  if [[ "$(/usr/bin/lsappinfo find bundleID=com.t3tools.t3code)" == *ASN:* ]]; then
    if [[ -z "$bridge" ]]; then
      "$1" start.mjs --no-open &
      bridge=$!
    fi
  else
    stop_bridge
  fi
  zselect -t 300
done
