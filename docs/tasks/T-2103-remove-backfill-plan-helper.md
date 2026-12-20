---
id: T-2103
title: 쓰이지 않는 backfill-plan helper 와 옛 backfill 배선을 걷어낸다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-027]
estimatedDiff: 215
estimatedFiles: 5
created: 2026-12-20
independentStream: backfill-dead-code-removal
dependsOn: [T-2102]
touchesFiles: [src/scheduling/backfill-plan.ts, src/scheduling/backfill-plan.spec.ts, src/scheduling/scheduling.module.ts, src/scheduling/recent-deletion-window.ts, src/assessment-collection/assessment-collection.module.ts]
plannerNote: P7 · T-2101 이 나눈 옛 backfill 코드 삭제 3 분할 중 3 — plan helper 삭제 + 남은 module 배선 · 주석 정리
---

# T-2103 — 쓰이지 않는 backfill-plan helper 와 옛 backfill 배선을 걷어낸다

## Why

T-2101 §Why 가 정한 옛 backfill 코드 삭제 3 분할의 마지막이다 (REQ-027, README 신규 인원 1 년치 평가). T-2100 (PR #1659) 이후 1 년치 평가는 `EvaluationTickRunnerService.runBackfill` 이 자체 상수 `BACKFILL_WEEKS = 52` 와 fill planner 로 처리하고, 옛 판정자와 runner 는 T-2101 · T-2102 가 지웠다.

issue-still-relevant 확인 (main `d38fd8d3`):

- `buildBackfillPlan` 의 사용처는 `src/scheduling/backfill-plan.spec.ts` 뿐이다. `test/` · `web/` · `scripts/` 사용은 0 건이다.
- 옛 runner 때문에 열어 둔 배선 두 곳도 이제 쓰이지 않는다. `SchedulingModule` 의 controller 3 개와 service 3 개 중 `AssessmentCollectionModule` 의 provider 를 주입받는 것이 없다. `CollectionTriggerService` 는 같은 module 의 `AssessmentCollectionController` 만 주입받으므로 export 할 이유가 없다.
- 옛 이름이 남은 주석은 세 곳이다 (`scheduling.module.ts` `67 행`, `recent-deletion-window.ts` `10 행`, `assessment-collection.module.ts` `167 ~ 171 행`).

배선 정리를 별도 task 로 빼지 않고 여기 포함한다. 고칠 주석이 바로 그 배선을 설명하고 있고, 합쳐도 5 파일로 cap 안이다. 동작은 바뀌지 않는다. `AssessmentCollectionModule` 은 `AppModule` 과 `AssessmentEvaluationModule` 이 계속 import 한다.

우선순위 판정: PLAN `157 행` 의 R-91 은 k6 도입과 baseline 실측이 끝났고, 남은 실 수집 · 평가 축은 실 LLM 자격증명이 필요해 (PLAN `161 행`) 자동 진행 대상이 아니다. PR #1642 의 변경은 전부 `web/` 이라 본 task 와 겹치지 않는다.

추정: 삭제 위주라 multiplier 없이 산정했다. `backfill-plan.ts` 64 행 + spec 119 행 삭제 = 183 LOC, module 2 개와 주석 수정 약 32 LOC → 약 215 LOC.

## Required Reading

- `src/scheduling/scheduling.module.ts` (전체, 81 행)
- `src/assessment-collection/assessment-collection.module.ts` `130 ~ 180 행`
- `src/scheduling/recent-deletion-window.ts` `1 ~ 16 행`
- `src/scheduling/backfill-plan.ts` (삭제 대상 확인)
- `src/scheduling/scheduling.module.spec.ts` `85 ~ 125 행` (수정하지 않고 통과해야 하는 test)

## Acceptance Criteria

- [ ] `src/scheduling/backfill-plan.ts` 와 colocated spec `src/scheduling/backfill-plan.spec.ts` 를 삭제한다.
- [ ] `src/scheduling/scheduling.module.ts` 에서 `AssessmentCollectionModule` 의 import 문과 `imports` 항목을 뺀다. `40 ~ 41 행` 의 설명과 `67 행` 의 옛 `BackfillRunnerService` 문장도 지우고, 남는 주석은 현재 구조만 설명하게 한다.
- [ ] `src/assessment-collection/assessment-collection.module.ts` 의 `exports` 에서 `CollectionTriggerService` 와 그 주석 (`167 ~ 171 행`) 을 뺀다. `providers` 의 등록은 그대로 둔다.
- [ ] `src/scheduling/recent-deletion-window.ts` `10 행` 의 `(backfill-plan.ts 와 동형)` 문구를 지운다. 코드는 바꾸지 않는다.
- [ ] happy-path: 아래 기존 test 가 수정 없이 통과한다 — `scheduling.module.spec.ts` 의 `CronScheduleService` · `BackfillController` resolve, `assessment-collection.module.spec.ts` 의 `CollectionTriggerService` resolve, `app.module.spec.ts` 의 SchedulingModule 배선.
- [ ] error path / negative: `scheduling.module.spec.ts` 의 "SchedulerRegistry 공급이 없으면 compile 이 reject 된다", `assessment-collection.module.spec.ts` 의 "AssessmentCollectionModule 없이는 resolve 되지 않는다", `test/e2e/schedules-backfill.e2e-spec.ts` 의 거부 응답 test 가 수정 없이 통과한다. 새 public symbol 과 분기가 없으므로 새 test 는 추가하지 않는다 (분기 없음 — 이 항목 생략).
- [ ] `git grep -nE "buildBackfillPlan|backfill-plan|BackfillRunnerService|backfill-runner" -- src test web scripts` 결과가 0 건이다.
- [ ] `pnpm lint && pnpm build && pnpm test` 통과, `pnpm test:smoke` · `pnpm test:e2e` 통과.
- [ ] `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경은 `touchesFiles` 5 개, 300 LOC 이내다.

module compile 이 DI 오류로 깨지면 위 "주입받는 것이 없다" 판정이 틀린 것이다. 그때는 다른 파일을 고쳐 우회하지 말고 해당 import 또는 export 를 되살린 뒤, 필요한 이유를 주석과 `Follow-ups` 에 적는다.

## Out of Scope

- `runBackfill` 의 동작, `BackfillRunResult`, controller 응답 계약 변경.
- `AssessmentCollectionModule` 의 다른 export (`SinceDerivationService`, `CollectionEntryService` 등) 정리.
- `src/scheduling/scheduling.module.spec.ts` 변경. `6 ~ 10 행` 머리 주석은 다음에 이 spec 을 고치는 task 에서 함께 다듬는다 (포함하면 6 파일이 된다).
- 문서 변경 (아래 Follow-ups 의 `direct` task).

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- (planner) 문서 정합 (`direct`): 삭제된 backfill 파일을 가리키는 현행 문서를 `runBackfill` 기준으로 고친다 — `docs/PLAN.md` `145 행`, `docs/architecture/api.md` `169 행` · `190 행`, `docs/architecture/components.md` `177 행` · `190 행` · `314 행`, `docs/architecture/modules.md` `42 행`, `docs/use-cases/UC-03-person-crud.md` `108 행`, `docs/requirements.md` REQ-027 재판정 1 회. 5 파일을 넘으므로 나눈다.
