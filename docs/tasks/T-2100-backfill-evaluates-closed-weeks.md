---
id: T-2100
title: 신규 인원 1 년치 backfill 이 빈 평가 대신 실제 평가를 저장하게 한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-027, REQ-034]
estimatedDiff: 290
estimatedFiles: 5
created: 2026-12-14
independentStream: backfill-real-evaluation
dependsOn: []
touchesFiles: [src/scheduling/evaluation-tick-runner.service.ts, src/scheduling/evaluation-tick-runner.service.spec.ts, src/scheduling/backfill.controller.ts, src/scheduling/backfill.controller.spec.ts, test/e2e/schedules-backfill.e2e-spec.ts]
plannerNote: P7 R-50 bullet 결함 — backfill 이 0 점 · 빈 평가문 row 52 건만 만들고 그 row 가 이후 자동 평가를 막는다
---

# T-2100 — 신규 인원 1 년치 backfill 이 빈 평가 대신 실제 평가를 저장하게 한다

## Why

README `50 행` 은 새 인원의 1 년치 활동을 한 번 평가하라고 요구한다 (PLAN P7 의 R-50 bullet). 그런데 `POST /api/schedules/backfill/:personId` 는 주마다 `CollectionTriggerService.triggerCollection` 을 부르고, 이 함수는 점수 0 · 평가문 `""` 인 Assessment 를 만든 뒤 수집만 한다. LLM 평가가 없고, 활동을 그 주로 자르지도 않는다. 자동 평가와 미평가 채움은 row 가 있는 좌표를 평가된 것으로 보므로, 이 빈 row 가 이후의 진짜 평가까지 막는다. 아직 끝나지 않은 이번 주 row 도 만든다 (README `61 ~ 62 행` 위반).

ADR-0042 `43 ~ 44 행` 은 cron · 수동 실행 · backfill 이 같은 평가 실행 경로로 모인다고 이미 정했다. cron 과 수동 실행은 T-2043 에서 실제 평가로 바뀌었고 backfill 만 남았다. 따라서 새 ADR 은 필요 없다.

issue-still-relevant 확인: main `3945a749` 에서 `src/scheduling/backfill-runner.service.ts` `107 ~ 115 행` 이 여전히 `triggerCollection` 을 부른다. 오너 PR #1642 의 파일 (모두 `web/`) 과 겹치지 않는다.

runner 메서드와 소비처인 controller 배선이 한 PR 에 들어가므로 소비처 동반 의무를 충족한다. 추정은 base 195 × 1.5 ≈ 290 LOC, 5 파일이다. 쓰이지 않게 되는 옛 runner 삭제까지 넣으면 cap 을 넘으므로 Follow-ups 로 뺀다.

## 설계 (implementer 가 따른다)

- `EvaluationTickRunnerService` 에 `runBackfill(personId): Promise<BackfillRunResult>` 를 더한다. 이름과 응답 타입은 옛 runner 와 같게 두어 controller spec 변경을 줄인다. 타입은 `backfill-runner.service.ts` 에서 `import type` 한다.
- 순서:
  1. `persons.findByIdWithIdentities(personId)`. 인원이 없으면 `NotFoundException` 이 그대로 나간다 (404).
  2. 끝난 최근 52 주에서 미평가 좌표를 계획한다. `planGaps` 안의 기간 경계 계산과 `planner.planUnevaluatedFill` 호출을 private 메서드로 빼서 함께 쓴다 (`period: "week"`, `count: 52`, scope `aggregate`). tick 의 "한 축의 계획 실패는 그 축만 포기" 처리는 `planGaps` 에 남긴다. backfill 의 계획 실패는 삼키지 않고 던진다.
  3. 식별자가 0 개이거나 미평가 좌표가 0 개면 실행하지 않고 `{ personId, totalWindows: 0, triggeredCount: 0, skipped: true }` 를 돌려준다.
  4. `stopping` 이거나 `current` 가 있거나 `runStatus.snapshot().evaluation.active` 면 `ConflictException` (409). 문구는 `RecentDeletionRunnerService.startRefresh` 와 같은 취지로 쓴다. 이 검사와 `current` 대입 사이에는 `await` 를 두지 않는다.
  5. 실행을 `current` 에 넣고 기다리지 않은 채 `{ personId, totalWindows: 52, triggeredCount: <시작한 좌표 수>, skipped: false }` 를 돌려준다. 52 주 LLM 평가는 HTTP 응답 안에서 끝낼 수 없다.
- 백그라운드 실행은 절대 reject 하지 않는다. `runStatus.begin` / `end` 로 감싸고, tally 를 초기화하고, config id 를 해석한 뒤 기존 `fillPerson` 을 그대로 쓴다. 완료 · 중단은 로그로 남긴다.
- `recordEvaluationRun` 은 부르지 않는다. ADR-0060 §Decision 6 이 기록 대상을 tick 과 fill-run 두 경로로 한정했다.
- 멱등성은 좌표 단위다. 이미 평가된 주는 건너뛰고 빠진 주만 채우므로, 중간에 멈췄거나 수집이 불완전했던 backfill 을 다시 부르면 이어서 채운다. 인원에게 평가가 1 건이라도 있으면 전부 건너뛰던 옛 `AssessmentBackfillChecker` 는 쓰지 않는다.
- backfill 중에 cron tick 이 오면 기존 `run()` 이 경고만 남기고 건너뛴다. 다음 tick 이 최근 7 일을 다시 보므로 그대로 둔다.
- `BackfillController` 는 주입 대상만 `EvaluationTickRunnerService` 로 바꾼다. route · 202 · RBAC · 응답 필드는 그대로다. 파일 주석에서 옛 동작 (동기 실행, 1 회 skip 판정, `triggerCollection`) 을 말하는 부분을 현재 사실로 고친다.
- `scheduling.module.ts` 는 바꾸지 않는다. 두 provider 가 이미 같은 module 에 있다.

## Required Reading

- `src/scheduling/evaluation-tick-runner.service.ts` · `evaluation-tick-runner.service.spec.ts`
- `src/scheduling/recent-deletion-runner.service.ts` `73 ~ 115 행` (시작 · 409 · 백그라운드 관례)
- `src/scheduling/backfill.controller.ts` · `backfill.controller.spec.ts`
- `src/scheduling/backfill-runner.service.ts` `45 ~ 60 행` (응답 타입)
- `test/e2e/schedules-backfill.e2e-spec.ts`
- `docs/decisions/ADR-0042-nestjs-schedule-adoption.md` `39 ~ 44 행` · `docs/decisions/ADR-0060-evaluation-run-status-endpoint.md` §Decision 6

## Acceptance Criteria

unit test 는 colocated spec `evaluation-tick-runner.service.spec.ts` 와 `backfill.controller.spec.ts` 에 둔다.

- [ ] happy-path: 미평가 주가 있는 인원이면 응답이 먼저 오고, 이어서 각 주가 자기 KST 경계의 `since` · `until` 과 config id 로 `generateAndPersistIfCollected` 를 거친다. 시작한 좌표 수가 `triggeredCount` 와 같다.
- [ ] 기간: 계획 범위가 정확히 끝난 52 주이고 이번 주는 들어가지 않는다.
- [ ] error path: 인원 부재 404 와 계획 실패는 그대로 전파되고, `runStatus.begin` 이 불리지 않는다.
- [ ] branch: 식별자 0 개, 미평가 좌표 0 개는 각각 `skipped: true` 이고 평가를 시작하지 않는다. 일부 주만 비어 있으면 그 주만 시작한다.
- [ ] negative: tick 실행 중 · 다른 평가 활성 · 종료 중 각각 409. backfill 중 `run()` 은 두 번째 실행을 만들지 않는다. 동시에 들어온 backfill 두 건 중 하나만 시작한다.
- [ ] negative: config id 해석 실패와 좌표 평가 실패가 unhandled rejection 을 만들지 않고, `runStatus.end` 가 1 회 불리며, 그 뒤 새 실행을 시작할 수 있다. backfill 은 `recordEvaluationRun` 을 부르지 않는다.
- [ ] controller: 404 와 409 가 HTTP 응답으로 나가고 기존 RBAC test 는 그대로 통과한다.
- [ ] e2e regression: 식별자가 있는 인원을 LLM 설정이 없는 상태로 backfill 하면 202 (`52` / `52` / `skipped: false`) 이고, `GET /api/run-status` 의 `evaluation.active` 가 false 가 된 뒤 Assessment 가 0 건이다 (옛 코드는 빈 row 52 건). 식별자 없는 인원은 202 + `skipped: true` + 0 건이다. 실 network 호출은 없고, 다음 test 의 truncate 전에 실행이 끝났음을 확인한다. 401 · 403 · 404 test 는 유지한다.
- [ ] 기존 tick test 는 동작 변화 없이 통과한다.
- [ ] `pnpm lint && pnpm build && pnpm test` 와 `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경은 `touchesFiles` 5 개와 300 LOC 이내다.

## Out of Scope

- 옛 `BackfillRunnerService` · `AssessmentBackfillChecker` · `buildBackfillPlan` 삭제와 module 정리.
- 인원 추가 시 자동 backfill, web 버튼, `weeks` 파라미터.
- backfill 결과 조회 endpoint, ADR-0060 의 기록 대상 확대.
- 옛 backfill 이 이미 만든 빈 row 정리. `POST /api/assessment-evaluation/reset` (`personId` + `period: "week"`) 뒤 다시 backfill 하면 되지만, 그 인원의 주간 평가가 모두 지워지므로 운영자가 판단한다.
- `POST /api/assessment-collection/collect` 동작, 문서 갱신 (docs 라 `direct` 로 따로 간다).

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- (planner) 쓰이지 않게 된 옛 backfill 코드 삭제 (`pr`): `src/scheduling/` 의 `backfill-runner.service.ts` · `assessment-backfill-checker.service.ts` · `backfill-plan.ts` 와 각 spec, `scheduling.module.ts` · `scheduling.module.spec.ts`. `BackfillRunResult` 타입은 tick runner 로 옮긴다. 5 파일을 넘으므로 나눈다.
- (planner) 문서 정합 (`direct`): `docs/architecture/api.md` 의 backfill 행과 202 설명, `docs/use-cases/UC-03-person-crud.md` §6.3 addendum, `docs/architecture/modules.md` `42 행`, REQ-027 재판정 1 회.
- (planner) Admin 화면에서 인원별 1 년치 평가를 시작하는 버튼 (`pr`). 현재 `web/src` 의 backfill 호출은 0 건이다.
- (planner) backfill 이 끝난 결과를 화면에서 알 수 있게 ADR-0060 §Decision 6 의 기록 대상에 backfill 을 더할지 검토.
