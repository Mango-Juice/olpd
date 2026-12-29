# 구현 경계와 저장, 검증

## 책임

| 책임 | 위치 |
| --- | --- |
| 1장 판정과 저장 | `src/game/core.ts`, `src/game/storage.ts` |
| 메모 누적, 작성권, 삭제 비용 | `src/game/memory.ts` |
| 1장 화면, 후속 장 화면 | `src/chapter-one/`, `src/campaign-play/` |
| 공용 메모장, 입력, 대사, 기록 화면 | `src/components/` |
| 2~10장의 생애, 우선순위, 재생 경계 | `src/campaign/run.ts`, `src/campaign/scheduler.ts` |
| 후속 장의 배치와 연결 | `src/campaign/spatial/{early,middle,late}.ts` |
| 후속 장의 행동 판정 | `src/campaign/spatial/actions.ts`에서 이동은 `travel.ts`, 물체 조작은 `handling.ts` |
| 후속 장의 바닥과 충돌, 장치 주기와 접촉 | `src/campaign/spatial/{collision,movement}.ts`, `src/campaign/spatial/{dynamics,mechanisms}.ts` |
| 행동 프로그램 검증과 대상 결합 | `src/campaign/validation.ts`, `src/campaign/bindings.ts` |
| 진행과 활성 실행 저장 | `src/campaign/repository.ts`, `src/campaign/progress.ts` |
| 저장 문서 형식, 이전 버전 변환 | `src/campaign/campaign-document.ts`, `src/campaign/campaign-migration.ts` |
| 장면 그리기와 재생 시각 | `src/render/`, `src/hooks/useCanvasPlayback.ts` |
| 해석 API와 제공자 호출 | `api/`, `server/` |

장 데이터에는 정답 문장이나 장면 ID에 따른 실행 분기를 두지 않는다. 1장과 후속 장은 판정 코어만 다르고 메모장, 입력, 재생, 점수, 기록 화면을 함께 쓴다. 자동 진행은 재생 완료 콜백으로만 다음 판단을 요청한다.

여러 장면에서 쓰는 수칙은 장면 ID 대신 공개 종류(`publicKind`)에 묶는다. 보이는 대상이 하나면 결합하고, 없으면 건너뛰고, 둘 이상이면 임의로 고르지 않는다. 장면 선언에 `publicKind`가 없으면 `kind`가 그대로 공개되어 AI에 전달된다. 그래서 `kind`에 숨은 연결이나 풀이를 짐작하게 하는 말을 쓰지 않고, 필요하면 `publicKind`를 따로 적는다.

## 고칠 때 깨지기 쉬운 곳

- 서버가 읽는 파일은 상대 경로 import에 `.js` 확장자를 붙인다. 빠뜨려도 빌드는 통과하지만 배포한 API가 시작하지 못한다. `tests/server-imports.test.ts`가 확인한다.
- 제출 버튼의 `pointerdown`에는 `preventDefault`를 쓰지 않는다. WebKit에서 제출이 사라진다. 포커스 이동은 `mousedown`에서만 막고, 고친 뒤에는 `BROWSER=webkit npm run test:errors`로 본다.

## 저장

- 실행은 `StageRun v3`와 `contentRevision: spatial-v1`, 캠페인 문서는 IndexedDB v5다. 완료하면 장별 완료, 해금, 최고 기록, 마지막 완료 참조와 시각만 남긴다.
- v2~v4 문서와 localStorage의 1장 저장을 읽는다. 완료 원본은 옛 규칙으로 검증해 요약하고, 새 문서 저장이 성공한 뒤 동일한 원본만 지운다. 이전 콘텐츠의 활성 실행은 복구 자료로 보존한다.
- 1장은 `layoutVersion: 3`으로 시작한다. 버전이 없거나 1인 진행은 지우고 새로 시작하며, 버전 2는 옛 좌표로 검증해 이어간다.
- 저장된 경로는 다시 계산하지 않고 재생한다. 다중 창 충돌은 revision으로 감지해 멈춘다.
- QA(`/?qa=1`)는 `one-line-per-death:qa:spatial-v1` localStorage 슬롯만 쓰며 옛 QA 슬롯은 지우지 않는다.

## 검사가 말해 주는 것

- `npm test`는 54개 장면의 해석 예시를 실제 실행기에 넣고, 저장 이전, API 경계, 그리기 규칙을 확인한다.
- `npm run test:*` 브라우저 검사는 고정 응답으로 입력, 재생, 저장, 배치를 확인한다.

브라우저 검사는 처음 한 번 `npx playwright install chromium webkit`을 실행하고, 다른 터미널에 개발 서버를 켠 뒤 돌린다.

| 명령 | 보는 것 |
| --- | --- |
| `test:browser` | 1장 화면과 후속 장의 공용 화면 |
| `test:ui`, `test:notebook`, `test:composer`, `test:drag` | 화면 크기, 메모장, 해석 중 입력창 배치, 메모 순서 바꾸기 |
| `test:errors`, `test:priority`, `test:hints`, `test:stagnation` | 해석 오류, 수칙 순서, 접촉 힌트, 진전 없는 반복의 정지 |
| `test:campaign:scenes`, `test:canvas`, `test:roadmap` | 후속 장 장면의 크기, 멈춘 동안의 그리기, 장 선택 |
| `test:campaign:storage`, `test:campaign:recovery`, `test:retired-tail`, `test:slow-save` | IndexedDB 저장과 이전, 옛 활성 실행 보존, 없앤 1장 구간의 저장, 저장이 느릴 때의 진행 |

두 검사 모두 실제 AI의 해석 정확도나 사람이 느끼는 난이도를 보여 주지 않는다. 실제 AI는 유료인 `eval:*`, `test:priority:live`, `test:guards`로만 표본 확인하며, 그 결과를 전체 정확도로 옮겨 말하지 않는다.
