# AI 해석 API

키와 제공자의 원문 응답은 브라우저로 보내지 않는다. 서버는 관찰을 저장하거나 물리 결과를 판정하지 않는다. 로그에는 모델, 규칙 버전, 토큰, 지연, 오류 코드만 남긴다.

## `POST /api/campaign-interpret`

2~10장의 해석이다. 본문은 정확히 여섯 필드이며 256 KiB까지 받는다.

| 필드 | 형식 |
| --- | --- |
| `text` | 제어 문자를 뺀 1~500 code point |
| `stageId` | 장 번호 |
| `runId` | 비어 있지 않은 실행 ID |
| `revision` | 0 이상의 정수 |
| `attempt` | 1 이상의 정수 |
| `world` | 현재 장면의 `WorldState` |

서버는 장면 목록과 대조해 이름, 설명, 공개 종류를 복원하고 공개된 정보만 DeepSeek(`deepseek-flash`, 기본 thinking `disabled`)에 보낸다. 요청당 한 번만 호출하며 제한은 8초, 요청 256 KiB, 응답 128 KiB다. 자동 재시도나 모델 교체는 없고 클라이언트가 끊기면 중단한다.

```json
{
  "program": {
    "version": 2,
    "id": "deepseek-example",
    "model": "deepseek-flash",
    "text": "모든 방에서 상자를 밀어",
    "scope": { "stageId": 2 },
    "bindings": { "crate-1": { "kind": "public-kind", "value": "crate" } },
    "guard": false,
    "body": { "kind": "action", "actor": "hero", "verb": "push", "target": "crate-1" }
  },
  "confidence": null,
  "needsConfirmation": false,
  "sourceSpans": { "actions": [], "condition": null }
}
```

`body`는 행동, 조건, 순서, 병렬, 대기 노드만 쓴다. 장 범위 수칙에는 화면에서 확인한 공개 종류 결합이 있어야 한다. `{ "kind": "visible", "entity": "ID" }`는 실행 시점의 `world.visible`로 평가한다. `guard`는 이전 저장과의 호환 필드이며 우선순위에 영향을 주지 않는다. 모호하거나 지원하지 않는 입력은 추측하지 않고 오류로 돌려준다.

개발 서버의 `/?qa=1`은 같은 계약을 `POST /api/qa/campaign-interpret`로 보낸다. loopback 접속만 받으며 실제 API를 호출한다. 운영 배포에는 없다.

## `POST /api/interpret`

프롤로그와 1장의 Jev 해석이다. `text`(1~80자), `dungeonVersion`, `rulesVersion`(둘 다 `"1"`)만 받고 본문은 2 KiB, 요청 제한은 15초다. 응답은 `Interpretation`의 행동과 적용 상황이다. 기존 메모와의 충돌은 클라이언트 코어가 판정한다.

## `GET /api/status`

`aiEnabled`, Jev 키 여부 `configured`, 둘을 합친 `ready`, Jev 모델과 규칙 버전, 프로세스 단위 집계를 돌려준다. `ready`는 DeepSeek 설정을 확인하지 않는다.

## 오류와 제한

오류는 `{ "error": { "code", "message", "retryable" } }`다. 입력 오류는 400, 크기 초과는 413, 지원하지 않는 장면이나 입력은 422, 제한 초과는 429, 제공자 응답 오류는 502, 비활성, 키 누락, 시간 초과, 취소, 연결 실패는 503이다. 해석에 실패해도 작성 기회와 메모는 그대로다.

IP별 분당 30회 제한은 프로세스마다 따로 세며 전역 비용 상한이 아니다. `AI_ENABLED=false`면 새 제공자 호출을 멈춘다.
