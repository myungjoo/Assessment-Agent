---
id: T-2101
title: 쓰이지 않는 backfill 판정자와 옛 runner 의 module 등록을 걷어낸다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-027]
estimatedDiff: 220
estimatedFiles: 4
created: 2026-12-16
independentStream: backfill-dead-code-removal
dependsOn: [T-2100]
touchesFiles: [src/scheduling/scheduling.module.ts, src/scheduling/scheduling.module.spec.ts, src/scheduling/assessment-backfill-checker.service.ts, src/scheduling/assessment-backfill-checker.service.spec.ts]
plannerNote: P7 · T-2100 Follow-up 옛 backfill 코드 삭제 3 분할 중 1 — module 등록 해제 + 판정자 삭제
---

# T-2101 — 쓰이지 않는 backfill 판정자와 옛 runner 의 module 등록을 걷어낸다

## Why

T-2100 (PR #1659, `3cd403f4`) 이후 `POST /api/schedules/backfill/:personId` 는 `EvaluationTickRunnerService.runBackfill` 을 탄다 (REQ-027, README 신규 인원 1 년치 평가). 그래서 옛 `BackfillRunnerService` 와 그 중복 판정자 `AssessmentBackfillChecker` (`ALREADY_BACKFILLED_CHECKER` 바인딩) 는 `SchedulingModule` 에 등록만 돼 있고 호출하는 곳이 없다. T-2100 §Follow-ups 가 이 삭제를 맡겼고, 6 파일을 넘으므로 3 개로 나눈다.

- 1 (본 task): module 의 등록 해제 + 판정자 파일과 spec 삭제 (4 파일).
- 2 (후속): `BackfillRunResult` 를 `evaluation-tick-runner.service.ts` 로 옮기고 controller · controller spec 의 import 를 고친 뒤 `backfill-runner.service.ts` 와 spec 삭제 (5 파일).
- 3 (후속): `backfill-plan.ts` 와 spec 삭제 + 옛 runner 를 가리키는 주석 정리 (`src/assessment-collection/assessment-collection.module.ts` `167 행` 부근, `src/scheduling/recent-deletion-window.ts` `10 행`).

issue-still-relevant 확인: main `12f71cc2` 에 네 파일이 있고, `AssessmentBackfillChecker` · `ALREADY_BACKFILLED_CHECKER` 의 사용처는 `scheduling.module.ts` 와 각 파일 자신 · spec 뿐이다. `test/` 와 `web/src` 의 사용은 0 건이다. 동작은 바뀌지 않는다 (호출되지 않는 provider 만 뺀다).

추정: 삭제 위주라 multiplier 없이 base 220 LOC, 4 파일로 cap 안이다.

## Required Reading

- `src/scheduling/scheduling.module.ts` (전체, 103 행)
- `src/scheduling/scheduling.module.spec.ts` `70 ~ 136 행`
- `src/scheduling/backfill.controller.ts` (현재 주입 대상이 `EvaluationTickRunnerService` 임을 확인)
- `docs/tasks/T-2100-backfill-evaluates-closed-weeks.md` §Follow-ups

## Acceptance Criteria

- [ ] `src/scheduling/assessment-backfill-checker.service.ts` 와 colocated spec `src/scheduling/assessment-backfill-checker.service.spec.ts` 를 삭제한다.
- [ ] `src/scheduling/scheduling.module.ts` 의 `providers` 에서 `BackfillRunnerService` · `AssessmentBackfillChecker` · `ALREADY_BACKFILLED_CHECKER` 바인딩을, `exports` 에서 `BackfillRunnerService` 를 뺀다. 관련 import 와 주석도 현재 구조에 맞게 고친다 (BackfillController 는 `EvaluationTickRunnerService` 를 주입받는다고 적는다). `imports` 배열은 그대로 둔다.
- [ ] happy-path: `scheduling.module.spec.ts` 의 `BackfillRunnerService` resolve · override 두 test 를 걷어내고, 그 자리에 `BackfillController` 가 resolve 되는 test 1 개를 colocated spec 에 둔다.
- [ ] error path / negative: 기존 "SchedulerRegistry 공급이 없으면 compile 이 reject 된다" test 는 수정 없이 통과한다. 분기 추가 없음 — 이 항목 외 분기 test 생략.
- [ ] `git grep -n "AssessmentBackfillChecker\|ALREADY_BACKFILLED_CHECKER" -- src test` 결과가 `src/scheduling/backfill-runner.service.ts` · `backfill-runner.service.spec.ts` 안에만 남는다 (두 파일은 후속 slice 2 가 지운다).
- [ ] `pnpm lint && pnpm build && pnpm test` 통과, `pnpm test:smoke` · `pnpm test:e2e` 통과.
- [ ] `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경은 `touchesFiles` 4 개, 300 LOC 이내.

## Out of Scope

- `backfill-runner.service.ts` · spec, `backfill-plan.ts` · spec 삭제 (후속 slice 2 · 3).
- `BackfillRunResult` 이동, `backfill.controller.ts` · spec 변경.
- `SchedulingModule.imports` 정리 (`AssessmentCollectionModule` 이 아직 필요한지 판단은 slice 2 이후).
- `src/assessment-collection/` 변경, 문서 (`docs/architecture/*`, UC, REQ) 정합.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups
