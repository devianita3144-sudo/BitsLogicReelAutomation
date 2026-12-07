set -e
cd "$(dirname "$0")/../../tech-shorts"
mkdir -p out; ffmpeg -y -v error -f lavfi -i color=c=red:s=320x240:d=2 -c:v libx264 out/e00-how-barcodes-work.mp4
if node scripts/verify-video.mjs e00 >/tmp/vv.txt 2>&1; then echo "bad video was accepted"; cat /tmp/vv.txt; exit 1; fi
grep -q "VIDEO ISSUES" /tmp/vv.txt && grep -q "no audio track" /tmp/vv.txt && echo ok
