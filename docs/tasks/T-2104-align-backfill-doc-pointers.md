---
id: T-2104
title: 삭제된 옛 backfill 파일을 가리키는 현행 문서 5 개를 runBackfill 기준으로 고친다
phase: P7
status: PENDING
commitMode: direct
coversReq: [REQ-027]
estimatedDiff: 30
estimatedFiles: 5
created: 2026-12-22
independentStream: backfill-dead-code-removal
dependsOn: [T-2103]
touchesFiles: [docs/PLAN.md, docs/architecture/api.md, docs/architecture/components.md, docs/architecture/modules.md, docs/use-cases/UC-03-person-crud.md]
plannerNote: P7 · T-2103 Follow-ups 문서 정합 2 분할 중 1 — 현행 문서 5 개의 옛 backfill pointer 를 runBackfill 로 교정
---

# T-2104 — 삭제된 옛 backfill 파일을 가리키는 현행 문서 5 개를 runBackfill 기준으로 고친다

## Why

T-2101 ~ T-2103 (PR #1660 ~ #1662) 이 옛 backfill 경로 (`buildBackfillPlan`, `BackfillRunnerService`, `AssessmentBackfillChecker`) 를 지웠다. 이제 신규 인원 1 년치 평가 (README `50 행`, REQ-027) 는 `src/scheduling/evaluation-tick-runner.service.ts` 의 `EvaluationTickRunnerService.runBackfill` 이 맡는다. 이 메서드는 `BACKFILL_WEEKS = 52` (`39 행`) 와 fill planner 로 끝난 최근 52 주 중 미평가 주만 평가하고, `BackfillRunResult` (`22 행`) 를 반환한다. 그런데 현행 문서 5 개는 아직 삭제된 파일과 클래스를 가리킨다. T-2103 `Follow-ups` 가 요청한 문서 정합 작업이다. 6 파일이라 cap 을 넘으므로 둘로 나눈다. 본 task 는 그중 1 이고, `docs/requirements.md` REQ-027 재판정은 후속 task 로 1 회만 한다 (CLAUDE.md §3.1).

issue-still-relevant 확인 (main `9e2fed4f`): `git grep -nE "buildBackfillPlan|backfill-plan|BackfillRunnerService|backfill-runner|AssessmentBackfillChecker"` 를 아래 5 파일에서 돌리면 아직 9 개 행이 나온다. T-2103 이후 main 에 문서 commit 은 bookkeeping 외에 없다.

추정: 기존 문서의 행 단위 inline 수정 (doc-only inline-amend, × 0.64) 이다. 9 개 행 × (삭제 1 + 추가 1) ≈ 18 LOC, 각주 보강 여유를 더해 약 30 LOC.

## Required Reading

- `src/scheduling/evaluation-tick-runner.service.ts` `20 ~ 40 행`, `98 ~ 124 행` (현행 `runBackfill` 동작과 `BackfillRunResult`)
- `src/scheduling/backfill.controller.ts` `1 ~ 40 행` (현행 endpoint 위임처)
- `docs/tasks/T-2103-remove-backfill-plan-helper.md` `## Follow-ups` (수정 대상 행 목록의 출처)
- 수정 대상 행 (아래 AC 의 좌표)

## Acceptance Criteria

- [ ] `docs/PLAN.md` `145 행`: `buildBackfillPlan` (`backfill-plan.ts`) 과 `BackfillRunnerService` (`backfill-runner.service.ts`) 링크를 `EvaluationTickRunnerService.runBackfill` (`../src/scheduling/evaluation-tick-runner.service.ts`, `BACKFILL_WEEKS = 52`, 미평가 주만 평가) 링크로 바꾼다. 체크 상태 `[x]` 와 ADR-0042 링크는 유지한다.
- [ ] `docs/architecture/api.md` `169 행`: 위임처를 `EvaluationTickRunnerService.runBackfill(personId)` 로 고친다. `skipped:true` 의 조건을 현행 동작으로 바꾼다 (식별자 없음 또는 미평가 주 없음, Assessment 존재 proxy 아님). 실행 중 · 종료 중 409 를 반영한다. RBAC 와 202 서술은 유지한다.
- [ ] `docs/architecture/api.md` `190 행`: `BackfillRunnerService.runBackfill` 을 `EvaluationTickRunnerService.runBackfill` 로 고친다.
- [ ] `docs/architecture/components.md` `177 행` · `190 행` · `314 행`: 이 세 문단은 당시 판정 기록이다. 판정 본문은 고치지 않는다. 각 문단 끝에 한 줄 각주를 붙인다: `backfill-runner.service.ts` 는 T-2102 로 삭제됐고, backfill 은 현재 `EvaluationTickRunnerService.runBackfill` 이 맡는다. `177 행` 의 기존 `(T-2043 으로 해소 ...)` 괄호 형식을 따른다.
- [ ] `docs/architecture/modules.md` `42 행`: ③ manual backfill 서술의 `BackfillController` / `BackfillRunnerService` 를 `BackfillController` → `EvaluationTickRunnerService.runBackfill` 로 고친다. 같은 행의 다른 서술은 건드리지 않는다.
- [ ] `docs/use-cases/UC-03-person-crud.md` `108 행`: shipped 구현 참조 문단의 `AssessmentBackfillChecker` · `BackfillRunnerService.runBackfill` · `backfilledAt` 서술을 현행 `runBackfill` 동작으로 고친다 (끝난 최근 52 주 중 미평가 주만 평가, 다시 부르면 빠진 주만 이어서 채움). 이력으로 걸린 task 파일 링크는 유지해도 된다.
- [ ] 검증: `git grep -nE "buildBackfillPlan|backfill-plan\.ts|BackfillRunnerService|backfill-runner\.service\.ts|AssessmentBackfillChecker" -- docs/PLAN.md docs/architecture/api.md docs/architecture/modules.md docs/use-cases/UC-03-person-crud.md` 결과가 0 건이다. `docs/architecture/components.md` 에는 각주의 "삭제됐다" 문맥으로만 남는다.
- [ ] 변경은 `touchesFiles` 5 개 이내, 300 LOC 이내다. 행 범위 표기는 CLAUDE.md §12 규칙 (`~` 구분자, `L` prefix 금지) 을 따른다.
- [ ] direct doc-only commit 이라 tester 는 면제다 (R-110). 다만 `src/` · `test/` 변경이 0 인지 `git diff --stat` 으로 확인한다.

## Out of Scope

- `docs/requirements.md` REQ-027 status 재판정. 후속 task 로 1 회만 한다.
- `docs/use-cases/REQ-COVERAGE-AUDIT.md`, `docs/decisions/ADR-*.md`, `docs/tasks/`, `docs/progress/` 의 옛 이름. 이력 기록이라 고치지 않는다.
- `src/` · `test/` · `web/` 코드 변경.
- `components.md` 세 문단의 판정 본문 재작성과 다른 행 정리.

## Suggested Sub-agents

`implementer` (doc-only inline 수정). tester 는 direct doc-only 라 면제.

## Follow-ups

- (planner) `docs/requirements.md` REQ-027 행 (`46 행`) 재판정 1 회 (`direct`). endpoint · 구현 · spec 좌표를 `EvaluationTickRunnerService.runBackfill` 과 `evaluation-tick-runner.service.spec.ts` `describe("runBackfill")` 기준으로 고치고, 삭제된 `backfill-plan.spec.ts` · `backfill-runner.service.spec.ts` · `assessment-backfill-checker.service.spec.ts` 인용을 뺀다.
