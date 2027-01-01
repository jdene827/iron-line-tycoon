# IRON LINE TYCOON

철길을 깔고 기관차를 연구·운행해 도시를 잇는 3D 로우폴리 타이쿤 게임입니다.
원작(Transport Tycoon 계열)의 상표·에셋·음악은 쓰지 않고 규칙과 손맛만 계승한 오리지널 웹 게임입니다.

## 라이브 데모

- https://jdene827g.github.io/iron-line-m1/ (현재 `v21-16`, Pages 커밋 `9d0be15`)

## 핵심 기준 요약

- **3D 로우폴리 · 쿼터뷰 자유 회전**: 한 화면에서 마을·철길·열차를 입체로 보고 시점을 돌려 가며 조작
- **8방향 철길**: 가로·세로·대각(45°) 선로 조합
- **기관차 연구 해제**: 연구로 기관차를 열어 노선에 투입
- **도시 / 생산 / 정제**: 석탄·철강 생산지와 정제 시설, 도시 승객 수요를 노선으로 연결
- **저~고사양 대응**: 저사양 기기에서도 돌아가는 가벼운 구성
- **배속 없음**: 시간 가속 버튼 없이 기본 속도로 진행
- **쉬운 조작**: 탭·드래그 중심의 단순한 조작

## 폴더 구조

```
index.html                    현재 라이브(v21-16)와 동일한 단일 실행본 (기준 실행본, 직접 수정 금지)
src/game.js                   코어 게임 로직 (ESM, Node 유닛 테스트에서 직접 import)
src/app_main.js               렌더러·입력·HUD (index.html 내장 app_main 부분)
src/styles.css                스타일
src/template.html             단일 HTML 껍데기 ({{STYLES}} · {{BUNDLE}} 자리표시자)
assets/*.glb                  GLB 에셋 18개 (index.html 내장 base64에서 추출, glTF 바이너리)
vendor/                       three.js r181 (three.core.js · three.module.js · GLTFLoader · BufferGeometryUtils)
scripts/build.mjs             단일 HTML 빌드 스크립트 (외부 패키지 0, Node 내장 모듈만)
tests/core.test.mjs           코어 로직 유닛 테스트 (node --test)
package.json                  type: module · build / test / check 스크립트
dist/index.html               빌드 산출물 (gitignore, npm run build 로 생성)
AGENTS.md                     AI Coder가 PR 작업 시 지킬 규칙
.github/workflows/ci.yml      경량 CI (문법 검사 + index.html 존재 확인)
```

## 빌드 · 테스트

```bash
npm run check   # node --check src/game.js && node --check scripts/build.mjs
npm test        # node --test tests/core.test.mjs (외부 의존성 없음)
npm run build   # assets/*.glb + vendor + src → dist/index.html 단일 파일
```

- `dist/index.html` 은 `index.html`(기준 실행본)과 동일한 self-contained 단일 파일로, 브라우저 동작이 기준 실행본과 같습니다.
- `index.html` 은 기준 실행본이라 직접 고치지 않고, `src/` 와 테스트를 고친 뒤 `npm run build` 로 `dist/index.html` 을 만들어 확인합니다.

## AI Coder 운영 흐름

1. **Issue**: 할 일을 이슈로 등록 (범위·규칙·검증 방법을 본문에 명시)
2. **PR**: AI Coder가 `src/` 모듈과 테스트를 수정해 Pull Request 생성
3. **CI 통과 확인**: `ci.yml`의 `node --check src/game.js`와 `index.html` 존재 확인 통과
4. **병합 / 배포**: 리뷰 후 `main`에 병합하고, 배포는 별도 저장소(`Jdene827g/Jdene827g.github.io`의 `iron-line-m1/`)에서 진행
