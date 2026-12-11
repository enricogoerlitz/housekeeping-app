#!/usr/bin/env bash
# Sleep until the next keep-warm wake-up, then print one line and exit.
#
# Usage: wait-next.sh <HH:MM> [interval-minutes]
#   HH:MM     resume time, Berlin time (Europe/Berlin). The final wake-up is one minute after it.
#   interval  minutes between wake-ups, default 45 (the prompt cache lives 60 minutes).
#
# Wakes at min(now + interval, resume + 1 min). If the resume time has already passed today, it
# means tomorrow. Checks the wall clock every 30 s, so a laptop that slept still wakes on time.
# Output: "WAKE <HH:MM> next=<HH:MM>" or "FINAL <HH:MM>".
set -euo pipefail
export TZ=Europe/Berlin

target="${1:?usage: wait-next.sh <HH:MM> [interval-minutes]}"
interval="${2:-45}"
[[ "$target" =~ ^([01]?[0-9]|2[0-3]):[0-5][0-9]$ ]] || { echo "invalid time: $target" >&2; exit 2; }

now=$(date +%s)
final=$(( $(date -j -f '%Y-%m-%d %H:%M:%S' "$(date +%Y-%m-%d) ${target}:00" +%s) + 60 ))
(( final <= now )) && final=$(( final + 86400 ))

wake=$(( now + interval * 60 ))
(( wake > final )) && wake=$final

while (( $(date +%s) < wake )); do sleep 30; done

if (( wake == final )); then
  echo "FINAL $(date +%H:%M)"
else
  next=$(( wake + interval * 60 ))
  (( next > final )) && next=$final
  echo "WAKE $(date +%H:%M) next=$(date -r "$next" +%H:%M) final=$(date -r "$final" +%H:%M)"
fi
