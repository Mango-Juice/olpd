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
| 장면 그리기와 재생 시각 | `src/render/`, `src/components/useCanvasPlayback.ts` |
| 해석 API와 제공자 호출 | `api/`, `server/` |

장 데이터에는 정답 문장이나 장면 ID에 따른 실행 분기를 두지 않는다. 1장과 후속 장은 판정 코어만 다르고 메모장, 입력, 재생, 점수, 기록 화면을 함께 쓴다. 자동 진행은 재생 완료 콜백으로만 다음 판단을 요청한다.

여러 장면에서 쓰는 수칙은 장면 ID 대신 공개 종류(`publicKind`)에 묶는다. 보이는 대상이 하나면 결합하고, 없으면 건너뛰고, 둘 이상이면 임의로 고르지 않는다. 숨은 연결이나 내부 `kind`를 공개 종류로 복사하지 않는다.

## 저장

- 실행은 `StageRun v3`와 `contentRevision: spatial-v1`, 캠페인 문서는 IndexedDB v5다. 완료하면 장별 완료, 해금, 최고 기록, 마지막 완료 참조와 시각만 남긴다.
- v2~v4 문서와 localStorage의 1장 저장을 읽는다. 완료 원본은 옛 규칙으로 검증해 요약하고, 새 문서 저장이 성공한 뒤 동일한 원본만 지운다. 이전 콘텐츠의 활성 실행은 복구 자료로 보존한다.
- 1장은 `layoutVersion: 3`으로 시작한다. 버전이 없거나 1인 진행은 지우고 새로 시작하며, 버전 2는 옛 좌표로 검증해 이어간다.
- 저장된 경로는 다시 계산하지 않고 재생한다. 다중 창 충돌은 revision으로 감지해 멈춘다.
- QA(`/?qa=1`)는 `one-line-per-death:qa:spatial-v1` localStorage 슬롯만 쓰며 옛 QA 슬롯은 지우지 않는다.

## 검사가 말해 주는 것

- `npm test`는 54개 장면의 해석 예시를 실제 실행기에 넣고, 저장 이전, API 경계, 그리기 규칙을 확인한다.
- `npm run test:*` 브라우저 검사는 고정 응답으로 입력, 재생, 저장, 배치를 확인한다.
- 둘 다 실제 AI의 해석 정확도나 사람이 느끼는 난이도를 보여 주지 않는다. 실제 AI는 유료인 `eval:*`, `test:priority:live`, `test:guards`로만 표본 확인하며, 그 결과를 전체 정확도로 옮겨 말하지 않는다.
