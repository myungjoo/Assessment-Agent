---
id: T-2102
title: BackfillRunResult 를 평가 실행 runner 로 옮기고 옛 BackfillRunnerService 를 삭제한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-027]
estimatedDiff: 410
estimatedFiles: 5
created: 2026-12-18
independentStream: backfill-dead-code-removal
dependsOn: [T-2101]
touchesFiles: [src/scheduling/evaluation-tick-runner.service.ts, src/scheduling/backfill.controller.ts, src/scheduling/backfill.controller.spec.ts, src/scheduling/backfill-runner.service.ts, src/scheduling/backfill-runner.service.spec.ts]
sizeExempt: true
exemptReason: "dead-code-deletion: 약 410 LOC 중 약 391 LOC 가 호출처 0 인 파일 · spec 2 개의 통삭제이고, 추가 · 수정은 약 20 LOC 뿐이다"
plannerNote: P7 · T-2101 이 나눈 옛 backfill 코드 삭제 3 분할 중 2 — 결과 type 이동 + 옛 runner 삭제
---

# T-2102 — BackfillRunResult 를 평가 실행 runner 로 옮기고 옛 BackfillRunnerService 를 삭제한다

## Why

T-2100 (PR #1659, `3cd403f4`) 이후 `POST /api/schedules/backfill/:personId` 는 `EvaluationTickRunnerService.runBackfill` 을 탄다 (REQ-027, README 신규 인원 1 년치 평가). T-2101 (PR #1660, `6ce1a8d1`) 이 옛 `BackfillRunnerService` 의 module 등록을 해제했으므로 이제 그 파일은 어디서도 주입되지 않는다. 다만 결과 type `BackfillRunResult` 가 아직 `backfill-runner.service.ts` 에 정의돼 있어 살아 있는 코드 3 곳 (`evaluation-tick-runner.service.ts` `20 행`, `backfill.controller.ts` `21 행`, `backfill.controller.spec.ts` `36 행`) 이 그 파일을 type import 한다. 본 task 는 T-2101 §Why 가 정한 분할의 2 번째다 — type 을 실제 반환자 쪽으로 옮기고 옛 runner 와 spec 을 지운다.

issue-still-relevant 확인 (main `c5259f40`): `git grep "BackfillRunnerService\|BackfillRunResult\|ALREADY_BACKFILLED_CHECKER" -- src test web/src` 의 결과는 위 3 import 와 `backfill-runner.service.ts` · 그 spec 자신, 그리고 `src/assessment-collection/assessment-collection.module.ts` `167 행` 의 주석뿐이다. `scripts/` · `package.json` · `.github/` · `test/` 의 참조는 0 건이다. 동작은 바뀌지 않는다 (type 위치 이동 + 호출되지 않는 파일 삭제).

추정 (planner 판정, cap): 삭제 `backfill-runner.service.ts` 134 행 + spec 257 행 = 391 LOC, 추가 · 수정은 interface 이동 ~13 행 + import 3 줄 + 주석 몇 줄 ≈ 20 LOC → 합계 약 410 LOC 로 300 LOC cap 을 넘는다. 넘는 부분이 전부 dead code 통삭제라 위험이 LOC 에 비례하지 않는다. 더 쪼개도 안전한 절단면이 없다 — service 만 지우면 spec 이 import 를 잃어 깨지고, spec 만 지우면 `scripts/check-spec-presence.sh` 가 spec 없는 service 를 잡는다. 그래서 split 대신 `sizeExempt` 로 진행한다. 파일 수는 5 개로 cap 안이다.

## Required Reading

- `src/scheduling/backfill-runner.service.ts` `40 ~ 60 행` (`ALREADY_BACKFILLED_CHECKER`, `BackfillRunResult` 정의와 주석)
- `src/scheduling/evaluation-tick-runner.service.ts` `1 ~ 35 행`, `85 ~ 110 행` (`runBackfill`)
- `src/scheduling/backfill.controller.ts` (전체, 39 행)
- `src/scheduling/backfill.controller.spec.ts` `30 ~ 60 행` (import 와 결과 fixture)
- `docs/tasks/T-2101-unwire-dead-backfill-checker.md` §Why (분할 계획)

## Acceptance Criteria

- [ ] `BackfillRunResult` interface 를 `src/scheduling/evaluation-tick-runner.service.ts` 로 옮겨 `export` 한다. 필드 4 개 (`personId`, `totalWindows`, `triggeredCount`, `skipped`) 와 타입은 그대로 두고, 필드 주석은 현재 `runBackfill` 의 의미에 맞게 고친다 (예: `skipped` 는 식별자가 없거나 미평가 주가 없을 때 true).
- [ ] `evaluation-tick-runner.service.ts` 에서 `./backfill-runner.service` import 를 지운다. `backfill.controller.ts` 와 `backfill.controller.spec.ts` 의 `BackfillRunResult` type import 를 `./evaluation-tick-runner.service` 로 바꾼다.
- [ ] `src/scheduling/backfill-runner.service.ts` 와 colocated spec `src/scheduling/backfill-runner.service.spec.ts` 를 삭제한다.
- [ ] happy-path: `backfill.controller.spec.ts` 의 기존 202 응답 test (`FRESH_RESULT` · `SKIPPED_RESULT` fixture) 가 새 import 경로로 수정 없이 통과한다. `evaluation-tick-runner.service.spec.ts` 의 `runBackfill` test 들도 수정 없이 통과한다.
- [ ] error path / negative: controller spec 의 기존 404 · 409 · 401 · 403 test 가 수정 없이 통과한다. 새 분기를 추가하지 않는다 — type 이동과 삭제뿐이라 분기 test 추가는 생략한다.
- [ ] `git grep -n "BackfillRunnerService\|ALREADY_BACKFILLED_CHECKER\|backfill-runner.service" -- src test web/src scripts` 결과가 `src/assessment-collection/assessment-collection.module.ts` 의 주석 1 곳에만 남는다 (그 주석은 후속 slice 3 이 고친다).
- [ ] `pnpm lint && pnpm build && pnpm test` 통과, `pnpm test:smoke` · `pnpm test:e2e` 통과.
- [ ] `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경은 `touchesFiles` 5 개다. 추가 · 수정 (삭제 제외) 은 50 LOC 이내다.

## Out of Scope

- `src/scheduling/backfill-plan.ts` · `backfill-plan.spec.ts` 삭제 (본 task 후 spec 외 사용처가 0 이 된다 — 후속 slice 3).
- `src/assessment-collection/assessment-collection.module.ts` `167 행`, `src/scheduling/recent-deletion-window.ts` `10 행` 의 옛 runner · plan 주석 정리 (slice 3).
- `SchedulingModule` (`scheduling.module.ts`) 의 `imports` 정리. `AssessmentCollectionModule` 이 아직 필요한지의 판단은 slice 3 이후.
- `BackfillRunResult` 의 필드 · 이름 변경, `runBackfill` 동작 변경, controller 응답 계약 변경.
- 문서 (`docs/architecture/*`, UC, REQ) 정합.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups
