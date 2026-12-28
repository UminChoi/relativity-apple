#!/usr/bin/env bash
# 개발 폴더의 최신 커밋을 이 배포 폴더로 가져와 GitHub 에 올린다 (개발 폴더는 읽기만 한다).
# 사용: bash update.sh [개발 폴더 경로] [브랜치]
set -euo pipefail
SRC="${1:-C:/Users/admin/relativity_apple}"
BRANCH="${2:-overnight-2026-12-28}"
KEEP="README.md update.sh vite.config.ts .github .gitattributes"
cd "$(dirname "$0")"
git fetch -q "$SRC" "$BRANCH"
HASH=$(git rev-parse --short FETCH_HEAD)
git read-tree --reset -u FETCH_HEAD      # 작업 트리를 개발 커밋 내용으로 교체
git checkout -q HEAD -- $KEEP            # 배포 전용 파일 복원
git add -A
if git diff --cached --quiet; then echo "변경 없음 ($HASH)"; exit 0; fi
git commit -q -m "개발 커밋 $HASH 반영"
git push -q origin main
echo "push 완료: $HASH -> 1~2분 뒤 Pages 에 반영"
