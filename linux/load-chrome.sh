#!/usr/bin/env bash
# 리눅스 Google Chrome에 이 확장 폴더를 올릴 준비를 한다.
# Chrome이 보안상 명령줄로 압축해제 확장을 자동 등록하지 않으므로,
# 파일 확인 뒤 chrome://extensions 를 연다.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

need=(manifest.json grouper.js popup.html popup.js popup.css icons/icon16.png icons/icon48.png icons/icon128.png)
for f in "${need[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "빠진 파일: $f" >&2
    exit 1
  fi
done

python3 - << 'PY'
import json
from pathlib import Path
manifest = json.loads(Path("manifest.json").read_text())
assert manifest.get("manifest_version") == 3, "Manifest V3가 아닙니다"
assert manifest.get("version") == "1.1.0", manifest.get("version")
perms = set(manifest.get("permissions") or [])
assert perms == {"tabs", "tabGroups"}, perms
print(f"확인: {manifest.get('name')} {manifest.get('version')}")
PY

if [[ -f test/grouper.test.js ]]; then
  node test/grouper.test.js
fi

CHROME=""
for bin in google-chrome google-chrome-stable; do
  if command -v "$bin" >/dev/null 2>&1; then
    CHROME="$bin"
    break
  fi
done

if [[ -z "$CHROME" ]]; then
  echo "Google Chrome을 찾지 못했습니다. chrome://extensions 를 직접 여세요." >&2
  echo "올릴 폴더: $ROOT"
  exit 1
fi

echo "Chrome: $($CHROME --version)"
echo "올릴 폴더: $ROOT"
echo "chrome://extensions 에서 개발자 모드를 켠 뒤, 위 폴더를 압축해제 확장으로 로드하세요."

if [[ -n "${DISPLAY:-}" ]]; then
  "$CHROME" "chrome://extensions" >/dev/null 2>&1 &
fi
