---
id: T-2108
title: frontend-api-contract.md 의 낡은 스케줄 gap 서술을 지우고 스케줄 · 1 년치 평가 소비 행을 적는다
phase: P7
status: DONE
commitMode: direct
coversReq: [REQ-027, REQ-039, REQ-040, REQ-041]
estimatedDiff: 20
estimatedFiles: 1
created: 2026-12-28
independentStream: frontend-contract-doc-sync
dependsOn: [T-2107]
touchesFiles: [docs/architecture/frontend-api-contract.md]
plannerNote: P7 · T-2107 Out of Scope 의 doc 후속 — frontend-api-contract §3.3 · §5 가 스케줄을 아직 "endpoint 미존재" 로 적는다
---

# T-2108 — frontend-api-contract.md 의 낡은 스케줄 gap 서술을 지우고 스케줄 · 1 년치 평가 소비 행을 적는다

## Why

T-2107 (PR #1663) 이 관리 화면에 1 년치 평가 시작 버튼 (`web/src/views/BackfillTriggerSection.tsx`) 을 붙였고, 그 task 의 Out of Scope 가 `frontend-api-contract.md` 행 추가를 머지 뒤 별도 `direct` task 로 남겼다. 이 문서는 화면이 어느 `/api/*` endpoint 를 쓰는지 적는 소비 측 매핑이다 (문서 첫머리의 "living document" 안내). 그런데 지금도 §3.3 `78 행` 과 §5 `109 행` 은 스케줄을 "endpoint 미존재 · P7" gap 으로 적는다.

issue-still-relevant 확인 (main `544efc40`): `src/scheduling/` 에 `@Controller("api/schedules")` 가 3 개 있다. `cron-schedule.controller.ts` 는 `GET` · `PUT` · `DELETE :name` · `POST trigger`, `recent-deletion.controller.ts` 는 `POST` · `GET recent-deletion/:personId`, `backfill.controller.ts` 는 `POST backfill/:personId` 다. 화면 쪽 소비처도 모두 main 에 있다. `web/src/views/adminScheduleRunners.ts` (`SCHEDULES_PATH` · `SCHEDULE_TRIGGER_PATH`) 와 `useAdminSchedule.ts` 가 스케줄을, `ReEvaluationTriggerPanel` 이 최근 N 일 재수집을, `BackfillTriggerSection.tsx` 가 1 년치 평가를 맡는다. `frontend-api-contract.md` 에는 `backfill` 이 0 건이고, 이 파일의 마지막 변경은 T-1850 이다. 구현과 무관한 문서 drift 를 바로잡는 작업이므로 기존 architecture 문서의 비-결정 수정 (CLAUDE.md §3.1 `direct`) 에 해당한다.

## Required Reading

- `docs/architecture/frontend-api-contract.md` `16 행` (§1 의 "현재 §5 의 4 항목"), `63~79 행` (§3.3 표), `103~110 행` (§5 머리말과 목록).
- `docs/architecture/api.md` `169 행` (backfill 행 — 경로 · 202 · Admin 표기의 정본) 과 같은 표의 `/api/schedules` 행들.
- `src/scheduling/cron-schedule.controller.ts` `67~140 행`, `src/scheduling/recent-deletion.controller.ts` `31~56 행`, `src/scheduling/backfill.controller.ts` `26~39 행` — route 와 `@Roles` 확인만 한다.
- `web/src/views/AdminView.tsx` `1290~1350 행` — 스케줄 패널 · 재평가 패널 · `BackfillTriggerSection` 의 mount 위치 확인만 한다.

## Acceptance Criteria

- [ ] §3.3 표의 `78 행` (`**스케줄 (cron 주기 지정)** | — | — | gap (§5) …`) 을 실제 소비 행으로 바꾼다. endpoint 는 `GET/PUT /api/schedules` `DELETE /api/schedules/:name` `POST /api/schedules/trigger`, tier 는 controller 의 `@Roles` 와 같게 적는다. 비고에는 소비처 (`adminScheduleRunners.ts` · `useAdminSchedule.ts`) 와 ADR-0042 를 적는다.
- [ ] §3.3 표에 행 2 개를 더한다. 하나는 최근 N 일 재수집 (`POST/GET /api/schedules/recent-deletion/:personId`, 소비처 `ReEvaluationTriggerPanel`) 이다. 다른 하나는 1 년치 평가 시작 (`POST /api/schedules/backfill/:personId`, 202, 소비처 `BackfillTriggerSection.tsx`, T-2107) 이다. 1 년치 평가 행의 비고에는 확인 단계를 거친 뒤 POST 한다는 점과 `skipped` 결과 표시를 한 구절로 적는다.
- [ ] §5 목록에서 3 번 "스케줄 (cron 주기 지정)" 항목을 지우고 남은 항목을 `1~3` 으로 다시 번호 붙인다. §5 머리말의 재번호 문장에 이번 제거 (스케줄 endpoint shipped, T-2108) 를 한 구절로 더한다.
- [ ] §1 `16 행` 의 "현재 §5 의 4 항목" 을 "3 항목" 으로 고치고 스케줄 endpoint 도 shipped 되어 빠졌다는 점을 같은 괄호에 적는다.
- [ ] 표의 열 수가 그대로이고 (§3.3 은 4 열), 표 앞뒤의 다른 행 · 절은 바뀌지 않는다. `git diff --stat` 이 이 파일 1 개만 보여 준다.
- [ ] 새로 쓰는 행 범위 표기는 CLAUDE.md §12 규칙 (`~` 구분자, 단일 행은 `N 행`, `L` prefix 금지) 을 따른다.

## Out of Scope

- §3.3 `79 행` 과 §5 2 번의 "재평가 batch (`DELETE /api/assessments` · `POST /api/assessments/reeval` · `…/reset`) 미구현" 서술. 이 서술이 낡았는지는 따로 확인해야 하므로 고치지 않는다 (필요하면 Follow-ups 에 적는다).
- §2 · §3.1 · §3.2 · §3.4 · §4 · §6 · §7 의 다른 서술.
- `docs/architecture/api.md` 와 그 밖의 다른 문서 · `docs/requirements.md` 재판정.
- 코드 (`src/` · `web/`) 변경 전부.

## Suggested Sub-agents

`implementer` (doc-only `direct` — tester 면제, CLAUDE.md §3.2 R-110)

## Follow-ups

- frontend-api-contract.md §3.3 "재평가 batch" 행과 §5 2 번이 아직 "미구현" 으로 적혀 있다 (api.md 107 행 · 176 행은 다른 route 로 구현됐다고 적음) — 낡은 서술 정정 direct task 후보.
- §4 RBAC 표 Admin 행에 스케줄 · 1 년치 평가가 빠져 있다 — 같은 doc-sync stream 의 direct task 후보.
