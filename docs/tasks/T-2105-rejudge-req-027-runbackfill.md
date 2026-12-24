---
id: T-2105
title: requirements.md 의 REQ-027 행을 현행 runBackfill 구현 기준으로 1 회 재판정한다
phase: P7
status: PENDING
commitMode: direct
coversReq: [REQ-027]
estimatedDiff: 6
estimatedFiles: 1
created: 2026-12-24
independentStream: backfill-dead-code-removal
dependsOn: [T-2104]
touchesFiles: [docs/requirements.md]
plannerNote: P7 · T-2103 Follow-ups 문서 정합 2 분할 중 2 — REQ-027 행을 runBackfill 기준으로 1 회 재판정
---

# T-2105 — requirements.md 의 REQ-027 행을 현행 runBackfill 구현 기준으로 1 회 재판정한다

## Why

T-2100 ~ T-2103 (PR #1659 ~ #1662) 으로 신규 인원 1 년치 평가 (README `50 행`, REQ-027) 는 `src/scheduling/evaluation-tick-runner.service.ts` 의 `EvaluationTickRunnerService.runBackfill` 로 옮겨졌다. 옛 경로 (`BackfillRunnerService` · `buildBackfillPlan` · `AssessmentBackfillChecker`) 는 삭제됐다. T-2104 가 현행 문서 5 개의 pointer 를 고쳤고, 본 task 는 T-2103 `Follow-ups` 문서 정합 2 분할 중 2 다. T-2104 `Follow-ups` 가 남긴 REQ-027 재판정을 처리한다. 이 REQ 를 구현하는 slice 는 모두 머지됐으므로, CLAUDE.md §3.1 에 따라 이 재판정은 1 회만 한다.

issue-still-relevant 확인 (main `a8a17297`): `docs/requirements.md` `46 행` (REQ-027) 은 아직 다음을 인용한다.
- 삭제된 `BackfillRunnerService.runBackfill`, `src/scheduling/backfill-plan.ts` `17 행` `DEFAULT_WEEKS = 52`
- 삭제된 spec 3 개 (`backfill-runner.service.spec.ts` · `backfill-plan.spec.ts` · `assessment-backfill-checker.service.spec.ts`)
- 옛 e2e 서술 (192 행 · `Assessment` 52 건 영속 · "직전 Assessment 존재" proxy · 동기 await 후 202)

현행 실측 좌표는 다음과 같다.
- `src/scheduling/backfill.controller.ts` `32 ~ 39 행`: `@Post("backfill/:personId")` + `@HttpCode(202)` + `@Roles("Admin")` → `runner.runBackfill(personId)`
- `evaluation-tick-runner.service.ts`: `22 행` `BackfillRunResult`, `39 행` `BACKFILL_WEEKS = 52`, `102 ~ 124 행` `runBackfill` (끝난 최근 52 주 중 미평가 주만 평가를 백그라운드로 시작하고 바로 반환한다. 식별자 0 개 또는 미평가 주 0 개면 `skipped:true`, 실행 중 · 종료 중이면 409), `164 행` `executeBackfill`
- `src/scheduling/evaluation-tick-runner.service.spec.ts` `327 행` `describe("runBackfill")`: it 4 개
- `test/e2e/schedules-backfill.e2e-spec.ts`: 160 행 · it 5 개 (T-2100 `3cd403f4` 에서 개정)

추정: 표 1 행만 inline 으로 고친다 (doc-only inline-amend, × 0.64). 삭제 1 + 추가 1 을 기본으로 보고, 행이 길어 여유를 둔 약 6 LOC 이다.

## Required Reading

- `docs/requirements.md` `46 행` (REQ-027 현행 행), 비교용으로 `45 행` (REQ-026) · `49 행` (REQ-030) 의 재판정 서술 형식
- `src/scheduling/backfill.controller.ts` `1 ~ 40 행`
- `src/scheduling/evaluation-tick-runner.service.ts` `20 ~ 40 행`, `98 ~ 124 행`, `164 행` 근처 (`executeBackfill`)
- `src/scheduling/evaluation-tick-runner.service.spec.ts` `327 행` 부터 `describe("runBackfill")` 블록 끝까지
- `test/e2e/schedules-backfill.e2e-spec.ts` 전체 (160 행, it 5 개 이름과 단언)
- `docs/tasks/T-2104-align-backfill-doc-pointers.md` `## Follow-ups`

## Acceptance Criteria

- [ ] `docs/requirements.md` `46 행` 의 REQ-027 status 셀이 `DONE (implemented-on-main — ...)` 형식을 유지한다. 근거 서술은 현행 구현으로 바꾼다.
  - endpoint 는 `backfill.controller.ts` 의 `@Post("backfill/:personId")` + `@HttpCode(202)` + `@Roles("Admin")` 이고, 이것이 `EvaluationTickRunnerService.runBackfill` 로 위임한다. 행 좌표는 실측으로 적는다.
  - 1 년치 범위는 `evaluation-tick-runner.service.ts` 의 `BACKFILL_WEEKS = 52` 이고, 끝난 최근 52 주 중 미평가 주만 평가한다.
- [ ] 검증 근거를 현행 spec 으로 바꾼다. colocated unit spec 은 `backfill.controller.spec.ts` 와 `evaluation-tick-runner.service.spec.ts` 의 `describe("runBackfill")` (it 수는 실측) 이고, e2e 는 `test/e2e/schedules-backfill.e2e-spec.ts` (행 수 · it 수 실측) 다. e2e it 5 개가 R-112 4 축 (happy · 분기 · 401 / 403 / 404 negative) 에 어떻게 대응하는지를 현행 it 이름과 단언 기준으로 다시 적는다. 특히 happy it 은 이제 "LLM 설정이 없으면 Assessment 0 건" 을 단언하고, 분기 it 은 "식별자 없는 인원 → skipped" 를 단언한다.
- [ ] 한계 서술을 현행 동작으로 다시 판정한다.
  - "직전 Assessment 존재 proxy" 문구를 뺀다. 지금은 미평가 주만 고르므로, 다시 부르면 빠진 주만 이어서 채운다.
  - "동기 await 후 202" 문구를 뺀다. 지금은 백그라운드로 시작하고 바로 반환하며, 실행 중 · 종료 중이면 409 다.
  - 남는 한계는 실측해서 적는다. 예: `weeks` · 기준일 파라미터 부재로 52 주 고정, e2e 가 실 GitHub / Confluence 수집을 거치지 않는 점, 백그라운드 진행 결과를 HTTP 로 추적하는 경로의 유무.
- [ ] 검증: `git grep -nE "BackfillRunnerService|backfill-plan|backfill-runner|AssessmentBackfillChecker|assessment-backfill-checker|DEFAULT_WEEKS" -- docs/requirements.md` 결과가 0 건이다.
- [ ] 변경은 `docs/requirements.md` 1 파일의 REQ-027 1 행뿐이다 (`git diff --stat` 로 확인). 다른 REQ 행과 표 머리는 건드리지 않는다. 행 범위 표기는 CLAUDE.md §12 규칙 (`~` 구분자, `L` prefix 금지) 을 따른다.
- [ ] direct doc-only commit 이라 tester 는 면제다 (R-110). `src/` · `test/` · `web/` 변경이 0 인지 확인한다.

## Out of Scope

- REQ-031 행 (`50 행`) 의 scheduler 서술 (`CRON_TICK_HANDLER` 기본 provider 가 logging no-op stub 이라는 부분, manual `backfill.controller.ts` 호출 의존). 같은 backfill arc 가 아니라 별도 REQ 의 drift 라서 본 task 에서는 고치지 않는다. 아래 Follow-ups 참고.
- `docs/use-cases/REQ-COVERAGE-AUDIT.md`, `docs/decisions/ADR-*.md`, `docs/tasks/`, `docs/progress/` 의 옛 이름. 이력 기록이므로 그대로 둔다.
- `src/` · `test/` · `web/` 코드 변경, spec 추가.
- REQ-027 의 status 값 자체를 `DONE` 외 값으로 바꾸는 것. 실측 결과 DONE 판정이 깨진다고 보이면 고치지 말고 `Follow-ups` 에 사유를 적는다.

## Suggested Sub-agents

`implementer` (doc-only inline 수정 1 행). tester 는 direct doc-only 라 면제다.

## Follow-ups

- (planner 후보, 미검증) REQ-031 행의 "`scheduling.module.ts` 의 `CRON_TICK_HANDLER` 기본 provider 가 logging no-op stub" 서술이 낡았을 수 있다. 현행 `src/scheduling/scheduling.module.ts` `33 ~ 34 행` 은 `useFactory: createCronTickHandler` 다. 구현 arc 와 무관한 drift 정정 예외 (CLAUDE.md §3.1) 에 해당하는지, issue-still-relevant pre-check 로 따로 판단한다.
