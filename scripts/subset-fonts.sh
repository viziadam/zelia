#!/bin/sh
# Builds the self-hosted font files the shop uses from the @fontsource-variable packages (Inter, Fraunces).
# Per family: `<name>-latin.woff2` (Basic Latin, Latin-1, common punctuation and symbols) and `<name>-ext.woff2`
# (only what Romanian and Hungarian add: ă Ă ő Ő ű Ű and the comma-below letters ș Ș ț Ț). Together ~65 kB for
# both families instead of ~200 kB for the stock latin + latin-ext files, which matters on a slow phone.
# Needs: pip install fonttools brotli
set -e
cd "$(dirname "$0")/.."
LATIN="U+0020-007E,U+00A0-00FF,U+0131,U+0152,U+0153,U+02C6,U+02DA,U+02DC,U+2010-2015,U+2018-201E,U+2020-2022,U+2026,U+2030,U+2032,U+2033,U+2039,U+203A,U+20AC,U+2122,U+2190-2193,U+2212"
EXT="U+0102,U+0103,U+0150,U+0151,U+0170,U+0171,U+0218-021B"
mkdir -p src/styles/fonts
for name in inter fraunces; do
  src=node_modules/@fontsource-variable/$name/files
  pyftsubset "$src/$name-latin-wght-normal.woff2" --unicodes="$LATIN" --flavor=woff2 --layout-features='kern,liga,ccmp,locl,mark,mkmk,calt,case,tnum,lnum,pnum,onum,frac' \
    --output-file="src/styles/fonts/$name-latin.woff2"
  pyftsubset "$src/$name-latin-ext-wght-normal.woff2" --unicodes="$EXT" --flavor=woff2 --layout-features='kern,liga,ccmp,locl,mark,mkmk,calt,case,tnum,lnum,pnum,onum,frac' \
    --output-file="src/styles/fonts/$name-ext.woff2"
done
ls -l src/styles/fonts
# The letters Romanian and Hungarian text needs must be in the result.
python3 - <<'PY'
from fontTools.ttLib import TTFont
need = "ăâîșțĂÂÎȘȚőűŐŰéáíóöüÉ"
for name in ("inter", "fraunces"):
    cmap = {}
    for part in ("latin", "ext"):
        cmap.update(TTFont(f"src/styles/fonts/{name}-{part}.woff2").getBestCmap())
    missing = [c for c in need if ord(c) not in cmap]
    assert not missing, (name, missing)
print("glyph coverage ok")
PY
