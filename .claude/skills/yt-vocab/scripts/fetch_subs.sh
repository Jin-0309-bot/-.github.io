#!/usr/bin/env bash
# Usage: fetch_subs.sh <YouTube URL> <out_dir>
# Tries to download English subtitles (manual first, then auto) as VTT and
# converts them to plain text at <out_dir>/transcript.txt. Exit 1 on failure.
set -u
url="$1"; out="$2"; mkdir -p "$out"
command -v yt-dlp >/dev/null || pip install -q yt-dlp >/dev/null 2>&1
for client in default web_safari; do
  yt-dlp --extractor-args "youtube:player_client=$client" --skip-download \
    --write-subs --write-auto-subs --sub-langs "en,en-orig,en-GB,en-US" --sub-format vtt \
    -o "$out/subs.%(ext)s" "$url" >"$out/yt-dlp.log" 2>&1
  f=$(ls "$out"/subs*.vtt 2>/dev/null | head -1)
  if [ -n "$f" ]; then
    python3 - "$f" "$out/transcript.txt" <<'PY'
import re,sys
seen=[];prev=None
for l in open(sys.argv[1],encoding='utf-8'):
    l=l.strip()
    if not l or '-->' in l or l.startswith(('WEBVTT','Kind:','Language:')) or l.isdigit(): continue
    l=re.sub(r'<[^>]+>','',l).strip()
    if l and l!=prev: seen.append(l); prev=l
open(sys.argv[2],'w').write('\n'.join(seen))
PY
    echo "OK $out/transcript.txt"; exit 0
  fi
done
echo "FAILED (see $out/yt-dlp.log)"; tail -3 "$out/yt-dlp.log"; exit 1
