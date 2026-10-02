#!/usr/bin/env bash
# transcode.sh — one MP4 in, an AES-128 encrypted adaptive-bitrate HLS ladder out.
#
#   ./transcode.sh <input.mp4> <video_id> [out_root]
#
#   video_id   the LESSON ID (uuid) from Admin → Learning → the episode. It becomes both the folder
#              the HLS lands in and the key name; the media Worker only serves a token its
#              own lesson. (Any [A-Za-z0-9_-] id of 8-64 chars is accepted.)
#   out_root   default ./out
#
# Produces
#   <out_root>/hls/<video_id>/master.m3u8
#   <out_root>/hls/<video_id>/v0/ v1/ v2/ v3/   index.m3u8 + seg_0000.ts ...
#   <out_root>/keys/<video_id>.key              16-byte AES key — NEVER upload to the HLS bucket
#
# The playlists point at the key as  /keys/<video_id>.key , which the Worker
# serves only to a valid short-lived token.
#
# Ladder (India / 4G tuned) — rungs taller than the source are skipped (no
# upscaling), the 360p rung is always produced:
#   v0 360p  640x360   500k  (max 856k)
#   v1 480p  854x480  1000k
#   v2 720p 1280x720  2000k
#   v3 1080p 1920x1080 3000k
#
# Env overrides: FFMPEG, FFPROBE, GOP (frames; default = 2 seconds of the source
# frame rate, which is 48 at 24 fps), HLS_TIME (default 6), PRESET (default medium).

set -euo pipefail

FFMPEG="${FFMPEG:-ffmpeg}"
FFPROBE="${FFPROBE:-ffprobe}"
HLS_TIME="${HLS_TIME:-6}"
PRESET="${PRESET:-medium}"

usage() { sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-1}"; }
[[ $# -ge 2 ]] || usage 1

INPUT="$1"
VIDEO_ID="${2#/}"; VIDEO_ID="${VIDEO_ID%/}"
OUT_ROOT="${3:-./out}"

[[ -f "$INPUT" ]] || { echo "error: input not found: $INPUT" >&2; exit 1; }
[[ "$VIDEO_ID" =~ ^[A-Za-z0-9_-]{8,64}$ ]] \
  || { echo "error: video_id must be 8-64 characters of letters, digits, _ or - (use the lesson id)" >&2; exit 1; }
command -v "$FFMPEG" >/dev/null || { echo "error: ffmpeg not found (set FFMPEG=/path/to/ffmpeg)" >&2; exit 1; }
command -v "$FFPROBE" >/dev/null || { echo "error: ffprobe not found (set FFPROBE=/path/to/ffprobe)" >&2; exit 1; }
command -v openssl >/dev/null || { echo "error: openssl not found" >&2; exit 1; }

# ---- probe the source -------------------------------------------------------
SRC_H=$("$FFPROBE" -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$INPUT" | head -n1 | tr -d '\r')
SRC_FPS=$("$FFPROBE" -v error -select_streams v:0 -show_entries stream=avg_frame_rate -of csv=p=0 "$INPUT" | head -n1 | tr -d '\r')
HAS_AUDIO=$("$FFPROBE" -v error -select_streams a:0 -show_entries stream=codec_type -of csv=p=0 "$INPUT" | head -n1 | tr -d '\r')
[[ "$SRC_H" =~ ^[0-9]+$ ]] || { echo "error: no video stream found in $INPUT" >&2; exit 1; }

# avg_frame_rate is "num/den"
FPS=$(awk -v r="$SRC_FPS" 'BEGIN{split(r,a,"/"); f=(a[2]>0)?a[1]/a[2]:24; if(f<10||f>120)f=24; printf "%.3f", f}')
# GOP = 2 s of frames (48 at 24 fps). Identical on every rung, so every rung
# has keyframes at the same instants and the player can switch cleanly.
GOP="${GOP:-$(awk -v f="$FPS" 'BEGIN{printf "%d", f*2+0.5}')}"

# ---- the ladder: name height bitrate maxrate bufsize audio ------------------
LADDER=(
  "360p 360  500k  856k  1000k 64k"
  "480p 480  1000k 1500k 2000k 96k"
  "720p 720  2000k 3000k 4000k 96k"
  "1080p 1080 3000k 4500k 6000k 128k"
)
RUNGS=()
for r in "${LADDER[@]}"; do
  read -r name h _ <<<"$r"
  if (( h <= SRC_H )) || [[ "$name" == "360p" ]]; then RUNGS+=("$r"); fi
done
N=${#RUNGS[@]}

HLS_DIR="$OUT_ROOT/hls/$VIDEO_ID"
KEY_FILE="$OUT_ROOT/keys/$VIDEO_ID.key"
rm -rf "$HLS_DIR"
mkdir -p "$HLS_DIR" "$(dirname "$KEY_FILE")"
for ((i = 0; i < N; i++)); do mkdir -p "$HLS_DIR/v$i"; done

# ---- AES-128 key + keyinfo --------------------------------------------------
# Work in a scratch dir and give ffmpeg relative paths: the keyinfo file is read
# by ffmpeg itself, so its paths must be valid for ffmpeg on every OS.
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
openssl rand 16 > "$WORK/enc.key"
KEY_URI="/keys/$VIDEO_ID.key"
# A random IV per video. (Left out, ffmpeg writes IV=0x00…00 and every segment of
# every video would share it.) One IV per playlist is what the HLS spec means by
# an IV attribute, so every segment of this video uses it.
IV_HEX="$(openssl rand -hex 16)"
printf '%s\n%s\n%s\n' "$KEY_URI" "enc.key" "$IV_HEX" > "$WORK/enc.keyinfo"

# ---- build the ffmpeg command ----------------------------------------------
FILTER="[0:v]split=$N"
for ((i = 0; i < N; i++)); do FILTER+="[s$i]"; done
FILTER+=";"
MAPS=(); VSM=()
for ((i = 0; i < N; i++)); do
  read -r name h vb maxr buf ab <<<"${RUNGS[$i]}"
  FILTER+="[s$i]scale=-2:$h:flags=lanczos,format=yuv420p[o$i];"
  MAPS+=(-map "[o$i]"
         -c:v:$i libx264 -profile:v main -preset "$PRESET"
         -b:v:$i "$vb" -maxrate:v:$i "$maxr" -bufsize:v:$i "$buf"
         -g:v:$i "$GOP" -keyint_min:v:$i "$GOP" -sc_threshold:v:$i 0)
  if [[ -n "$HAS_AUDIO" ]]; then
    MAPS+=(-map 0:a:0 -c:a:$i aac -b:a:$i "$ab" -ac:a:$i 2 -ar:a:$i 48000)
    VSM+=("v:$i,a:$i")
  else
    VSM+=("v:$i")
  fi
done
FILTER="${FILTER%;}"

# Absolute-ish paths for output are fine; only the keyinfo path must be relative.
ABS_HLS="$(cd "$HLS_DIR" && pwd)"
ABS_IN="$INPUT"
case "$INPUT" in /*|?:*) ;; *) ABS_IN="$(cd "$(dirname "$INPUT")" && pwd)/$(basename "$INPUT")";; esac

echo "▶ $VIDEO_ID  source ${SRC_H}p @ ${FPS}fps  GOP=$GOP  rungs=$N  audio=${HAS_AUDIO:-none}"

(
  cd "$WORK"
  "$FFMPEG" -hide_banner -loglevel warning -stats -y -i "$ABS_IN" \
    -filter_complex "$FILTER" \
    "${MAPS[@]}" \
    -f hls -hls_time "$HLS_TIME" -hls_playlist_type vod \
    -hls_flags independent_segments \
    -hls_key_info_file enc.keyinfo \
    -hls_segment_type mpegts \
    -master_pl_name master.m3u8 \
    -var_stream_map "${VSM[*]}" \
    -hls_segment_filename "$ABS_HLS/v%v/seg_%04d.ts" \
    "$ABS_HLS/v%v/index.m3u8"
)

cp "$WORK/enc.key" "$KEY_FILE"
chmod 600 "$KEY_FILE" 2>/dev/null || true

# ---- verify what we produced ------------------------------------------------
[[ -s "$HLS_DIR/master.m3u8" ]] || { echo "error: master.m3u8 was not produced" >&2; exit 1; }
for ((i = 0; i < N; i++)); do
  [[ -s "$HLS_DIR/v$i/index.m3u8" ]] || { echo "error: v$i/index.m3u8 missing" >&2; exit 1; }
  grep -q "METHOD=AES-128,URI=\"$KEY_URI\"" "$HLS_DIR/v$i/index.m3u8" \
    || { echo "error: v$i playlist is not pointing at $KEY_URI" >&2; exit 1; }
  segs=$(find "$HLS_DIR/v$i" -name 'seg_*.ts' | wc -l | tr -d ' ')
  echo "  v$i  $(awk '{print $1}' <<<"${RUNGS[$i]}")  $segs segments"
done
[[ "$(wc -c < "$KEY_FILE" | tr -d ' ')" == "16" ]] || { echo "error: key is not 16 bytes" >&2; exit 1; }

# Prove the key + IV in the playlist really decrypt the segments: decrypt the
# first segment of every rung and make sure it is a readable MPEG-TS stream (and
# that the untouched file is NOT — i.e. it really is encrypted).
KEY_HEX="$(od -An -tx1 -v "$KEY_FILE" | tr -d ' \n')"
for ((i = 0; i < N; i++)); do
  seg="$HLS_DIR/v$i/seg_0000.ts"
  pl_iv="$(grep -o 'IV=0x[0-9a-fA-F]*' "$HLS_DIR/v$i/index.m3u8" | head -n1 | cut -d= -f2 | sed 's/^0x//')"
  [[ "${pl_iv,,}" == "${IV_HEX,,}" ]] || { echo "error: v$i playlist IV is not the one we asked for" >&2; exit 1; }
  if "$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$seg" >/dev/null 2>&1; then
    echo "error: v$i/seg_0000.ts is readable without the key — it is not encrypted" >&2; exit 1
  fi
  dec="$WORK/check_$i.ts"
  openssl enc -d -aes-128-cbc -K "$KEY_HEX" -iv "$pl_iv" -in "$seg" -out "$dec" 2>/dev/null \
    || { echo "error: v$i/seg_0000.ts does not decrypt with the key" >&2; exit 1; }
  dur="$("$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$dec" 2>/dev/null | head -n1 | tr -d '\r')"
  [[ -n "$dur" && "$dur" != "N/A" ]] || { echo "error: v$i/seg_0000.ts decrypted but is not valid video" >&2; exit 1; }
done
echo "  ✔ encrypted, and the key + IV decrypt every rung's first segment"

echo "✔ HLS : $HLS_DIR/master.m3u8"
echo "✔ key : $KEY_FILE   (goes to the KEY bucket only)"
