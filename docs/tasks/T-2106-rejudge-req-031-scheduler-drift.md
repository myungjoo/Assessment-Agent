---
id: T-2106
title: requirements.md 의 REQ-031 행에서 낡은 scheduler 서술과 dedup 좌표를 현행 구현 기준으로 정정한다
phase: P7
status: PENDING
commitMode: direct
coversReq: [REQ-031]
estimatedDiff: 6
estimatedFiles: 1
created: 2026-12-26
independentStream: req-row-drift
dependsOn: []
touchesFiles: [docs/requirements.md]
plannerNote: P7 · T-2105 Follow-ups — REQ-031 행의 no-op stub scheduler 서술 · dedup 행 좌표 drift 정정 (구현 arc 무관 예외)
---

# T-2106 — requirements.md 의 REQ-031 행에서 낡은 scheduler 서술과 dedup 좌표를 현행 구현 기준으로 정정한다

## Why

T-2105 `Follow-ups` 가 REQ-031 (README `58 행`, 재수집 중복 방지 + 최근 1 주 재수집) 행의 scheduler 서술이 낡았을 수 있다고 남겼다. 이 행은 T-1365 (`4d4166b6`) 에서 재판정됐고, 그 뒤 scheduling 배선과 GitHub dedup 경로가 바뀌었다. 새 구현 slice 가 아니라 지금 코드와 행 서술이 어긋난 drift 를 바로잡는 일이라 CLAUDE.md §3.1 의 "구현 arc 와 무관한 drift 정정" 예외에 해당한다.

issue-still-relevant 확인 (main `c2f869dd`): `docs/requirements.md` `50 행` (REQ-031) 에 아래 낡은 서술이 남아 있다.
- 행 서술: "`scheduling.module.ts` 의 `CRON_TICK_HANDLER` 기본 provider 가 logging no-op stub 이라 자동 주기 재수집은 미결선 — 현재는 manual `backfill.controller.ts` 호출에 의존한다". 현행 `src/scheduling/scheduling.module.ts` `31 ~ 36 행` 은 `useFactory: createCronTickHandler` + `inject: [EvaluationTickRunnerService]` 다. cron tick 은 `EvaluationTickRunnerService.run` 을 부르고, 이 메서드는 닫힌 기간 (`CLOSED_WINDOWS`: 일 7 개 · 주 1 개 · 월 1 개) 의 미평가 좌표를 평가한다. 최근 N 일 결과를 다시 수집해 교체하는 경로는 `recent-deletion.controller.ts` 에 따로 있다. `backfill.controller.ts` 는 신규 인원 1 년치 (REQ-027) 용이라 재수집 근거로 맞지 않다.
- 행 좌표: "`github-collection.service.ts` 32·115 행". 현행은 import 가 `42 ~ 43 행`, 호출이 `154 ~ 155 행` 이다. 행에 빠져 있는 2 차 내용 지문 dedup `dedupGithubActivitiesByContent` (`commit-dedup.ts` `118 행`) 도 생겼다.
- 행 좌표: "`confluence-collection.service.ts` 41·90 행". 현행 호출은 `96 행` 이다.

위 세 가지가 아직 main 에 남아 있으므로 이 task 는 유효하다.

추정: 표 1 행만 inline 으로 고친다 (doc-only inline-amend, × 0.64). 기본은 삭제 1 + 추가 1 이고, 행이 길어 여유를 두어 약 6 LOC 로 잡는다.

## Required Reading

- `docs/requirements.md` `50 행` (REQ-031 현행 행). 형식 비교용으로 `46 행` (REQ-027, T-2105 재판정분)
- `src/scheduling/scheduling.module.ts` `31 ~ 36 행` (`cronTickHandlerProvider`)
- `src/scheduling/evaluation-tick-runner.service.ts` `1 ~ 3 행` (책임 주석), `32 ~ 37 행` (`CLOSED_WINDOWS`), `56 ~ 63 행` (`createCronTickHandler`), `80 ~ 95 행` (`run`), `132 행` 근처 (`execute`), `199 ~ 215 행` 근처 (`planGaps`), `245 ~ 280 행` 근처 (`fillPerson` → `generateAndPersistIfCollected`)
- `src/scheduling/cron-schedule.service.ts` `45 ~ 75 행` (Admin 이 cron 식을 등록할 때만 job 이 생긴다는 점, 부팅 시 기본 job 이 있는지 확인)
- `src/scheduling/cron-schedule.controller.ts` `63 ~ 80 행` (`CRON_TICK_HANDLER` token), `137 행` (`@Post("trigger")`)
- `src/scheduling/recent-deletion.controller.ts` `42 행` · `54 행`, `src/scheduling/recent-deletion-runner.service.ts` `1 ~ 2 행`
- `src/assessment-collection/github-collection.service.ts` `10 ~ 20 행` (2 pass dedup 주석), `42 ~ 43 행`, `150 ~ 158 행`
- `src/assessment-collection/confluence-collection.service.ts` `41 행`, `90 ~ 96 행`
- `src/assessment-collection/domain/commit-dedup.ts` `64 행` (`dedupGithubActivities`), `118 행` (`dedupGithubActivitiesByContent`)
- `src/assessment-collection/since-derivation.service.ts` `46 ~ 59 행`, `src/assessment-collection/collection-trigger.service.ts` `67 행`
- `docs/tasks/T-2105-rejudge-req-027-runbackfill.md` `## Follow-ups`

## Acceptance Criteria

- [ ] `docs/requirements.md` `50 행` 의 REQ-031 status 셀이 `DONE (implemented-on-main — ...)` 형식을 유지한다.
- [ ] 중복 방지 축의 좌표를 실측값으로 바꾼다. `github-collection.service.ts` 의 import · 호출 행을 적고, 2 차 내용 지문 dedup `dedupGithubActivitiesByContent` (`content:<author>:<digest>` 지문, 1 차 결과에 이어 적용) 를 추가한다. `confluence-collection.service.ts` 호출 행도 바꾼다. 나머지 좌표 (`since-derivation.service.ts` 25 · 59 행, `collection-trigger.service.ts` 67 행, `schema.prisma` 348 행 `@@unique([assessmentId, sourceRef])`, `RECOLLECTION_WINDOW_DAYS = 7`) 는 다시 재보고, 어긋난 것만 고친다.
- [ ] 검증 근거의 unit spec 목록과 it 수를 실측으로 다시 센다 (`commit-dedup.spec.ts` · `page-dedup.spec.ts` · `recollection-window.spec.ts` · `since-derivation.service.spec.ts`, 합계 포함). 셀 때 `it(` 와 `it.each` 기준을 행 안에 짧게 밝힌다.
- [ ] 한계 서술 중 scheduler 부분을 현행 동작으로 다시 쓴다.
  - "`CRON_TICK_HANDLER` 기본 provider 가 logging no-op stub" 문구와 "manual `backfill.controller.ts` 호출에 의존" 문구를 뺀다.
  - 지금 동작을 실측해 적는다. Admin 이 `cron-schedule.controller.ts` 로 cron 식을 등록하면 tick 이 `createCronTickHandler` → `EvaluationTickRunnerService.run` 을 부르고, 이 메서드가 닫힌 기간의 미평가 좌표를 수집 · 평가한다. 이미 평가된 최근 N 일을 다시 수집해 교체하는 일은 `recent-deletion.controller.ts` 의 manual POST 가 맡는다. 부팅 시 기본 cron job 이 없다면 그 점도 적는다.
  - README 원문 "뒤늦게 push 된 과거 자료를 놓치지 않는다" 축의 부분 충족 판정 (window 밖 late-arriving 데이터 보정 경로 부재) 은 실측으로 다시 확인한다. 맞으면 유지하고, 틀리면 사실대로 고친다.
- [ ] 검증: `sed -n '50p' docs/requirements.md | grep -cE "no-op stub|backfill\.controller"` 결과가 `0` 이다.
- [ ] 변경은 `docs/requirements.md` 1 파일의 REQ-031 1 행뿐이다 (`git diff --stat` 로 확인). 다른 REQ 행과 표 머리는 건드리지 않는다. 행 범위 표기는 CLAUDE.md §12 규칙 (`~` 구분자, `L` prefix 금지) 을 따른다.
- [ ] direct doc-only commit 이라 tester 는 면제다 (R-110). `src/` · `test/` · `web/` 변경이 0 인지 확인한다.

## Out of Scope

- REQ-031 의 status 값을 `DONE` 외 값으로 바꾸는 것. 실측해 보니 DONE 판정이 깨진다고 보이면 고치지 말고 `Follow-ups` 에 이유를 적는다.
- 다른 REQ 행 (REQ-027 · REQ-039 · REQ-041 등) 의 scheduler · 재수집 서술. 같은 drift 가 보여도 `Follow-ups` 에 행 번호만 적는다.
- `docs/use-cases/REQ-COVERAGE-AUDIT.md`, `docs/decisions/ADR-*.md`, `docs/tasks/`, `docs/progress/` 의 옛 서술. 이력 기록이라 그대로 둔다.
- `src/` · `test/` · `web/` 코드 변경, spec 추가, 부팅 시 기본 cron 등록 같은 동작 변경.

## Suggested Sub-agents

`implementer` (doc-only, 1 행 inline 수정). direct doc-only 라 tester 는 면제다.

## Follow-ups
