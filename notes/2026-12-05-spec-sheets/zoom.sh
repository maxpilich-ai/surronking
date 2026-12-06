#!/usr/bin/env bash
# Makes enlarged crops of the supplier's (tiny) spec sheets with headless Edge,
# so the numbers can be read. Windows / Git Bash. Usage, from any folder:
#   bash zoom.sh <folder to work in>
# Copy spec-sheet-*.png from photos-new/ into that folder first.
set -e
S="$1"; cd "$S"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
# mk <file> <x> <y> <w> <h> <scale> <out> <file width>
mk() {
  cat > "$7.html" <<EOF
<html><body style="margin:0;background:#fff"><div style="width:$(($4*$6))px;height:$(($5*$6))px;overflow:hidden;position:relative"><img src="$1" style="position:absolute;left:-$(($2*$6))px;top:-$(($3*$6))px;width:$(($8*$6))px"></div></body></html>
EOF
  "$EDGE" --headless=new --disable-gpu --user-data-dir="$S/prof" --screenshot="$(cygpath -w "$S/$7.png")" \
    --window-size=$(($4*$6)),$(($5*$6)) "file:///$(cygpath -m "$S/$7.html")" 2>/dev/null
}
mk spec-sheet-light-bee-x-2026.png 0 95 258 135 5 lbx-top 258
mk spec-sheet-light-bee-x-2026.png 0 225 258 135 5 lbx-bot 258
mk spec-sheet-hyper-bee-2026.png 180 55 180 115 5 hb-right 360
mk spec-sheet-hyper-bee-2026.png 180 250 180 110 5 hb-box 360
rm -rf prof
