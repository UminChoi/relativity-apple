# 상대성 사과

게임: https://uminchoi.github.io/relativity-apple/

시간이 장소마다 다르게 흐르는 세계에서, 사과가 상하기 전에 가져오는 길을 판단하는 퍼즐 게임.

## 조작

- WASD/방향키 이동, Space 정지(분석 모드), R 재시작, Esc 레벨 선택, `[` `]` 이전/다음 레벨, M 소리 끄기/켜기.
- 정지 중에는 마우스 드래그로 카메라 이동, 휠로 확대·축소.
- 소리는 첫 키 입력이나 클릭 뒤에 켜진다(브라우저 정책).

## 갱신 방법

이 레포는 개발 폴더(`C:/Users/admin/relativity_apple`)와 이력이 분리된 배포 전용 사본이다.
개발 폴더에서 커밋한 뒤, 배포 폴더(`C:/Users/admin/AppData/Local/hermes/cache/scratch/rel_deploy_work`)에서 아래를 실행한다.

```
bash update.sh            # 기본: 개발 폴더의 overnight-2026-12-28 브랜치 최신 커밋
bash update.sh C:/Users/admin/relativity_apple 다른브랜치
```

개발 폴더는 읽기만 하고(커밋된 내용만 반영, 커밋 안 된 수정은 제외), `main` 에 push 되면
GitHub Actions(`.github/workflows/pages.yml`)가 빌드해서 1~2분 뒤 Pages 에 반영한다.
배포 전용 파일은 `README.md`, `update.sh`, `vite.config.ts`, `.gitattributes`, `.github/` 다.

## 로컬 실행

```
npm ci
npm run dev      # 개발 서버
npm run build    # dist/ 정적 파일
npm test
```

설계·구현 기록은 `NOTES.md`, `SPEC.md`, `OVERNIGHT.md`.
