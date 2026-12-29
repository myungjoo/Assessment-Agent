---
id: T-2109
title: frontend-api-contract.md 의 낡은 재평가 batch gap 을 지우고 §4 Admin 행 · 마지막 평가 실행 행을 맞춘다
phase: P7
status: DONE
commitMode: direct
coversReq: [REQ-037, REQ-040, REQ-041, REQ-042]
estimatedDiff: 16
estimatedFiles: 1
created: 2026-12-29
independentStream: frontend-contract-doc-sync
dependsOn: [T-2108]
touchesFiles: [docs/architecture/frontend-api-contract.md]
plannerNote: P7 · T-2108 Follow-up 2 건 + T-2099 Follow-up — 재평가 batch 미구현 서술 · §4 Admin 행 · lastEvaluationRun 소비 행
---

# T-2109 — frontend-api-contract.md 의 낡은 재평가 batch gap 을 지우고 §4 Admin 행 · 마지막 평가 실행 행을 맞춘다

## Why

T-2108 이 `frontend-api-contract.md` 의 스케줄 행을 바로잡으면서 Follow-ups 에 두 건을 남겼다. 하나는 §3.3 "재평가 batch" 행과 §5 2 번이 아직 "미구현" 이라고 적혀 있다는 것이고, 다른 하나는 §4 RBAC 표 Admin 행에 스케줄 · 1 년치 평가가 빠져 있다는 것이다. T-2099 Follow-up 은 `lastEvaluationRun` 의 화면 소비처 행이 이 문서에 없다고 적었다. 세 건 모두 같은 파일의 같은 doc-sync stream 이라 한 task 로 묶는다. 쪼개면 task 1 건당 고정비만 늘어난다 (PLAN.md `182 행` 오너 지시).

issue-still-relevant 확인 (main `327a1fec`):

- `docs/architecture/frontend-api-contract.md` `81 행` 은 `DELETE /api/assessments` · `POST /api/assessments/reeval` · `…/reset` 을 "**미구현 — P5 (UC-06 batch)**" 로 적는다. `110 행` (§5 2 번) 도 `POST /api/assessments/run` 을 포함한 네 path 를 "미구현 deferred" 로 적는다. 그런데 정본인 `docs/architecture/api.md` `106~109 행` 은 네 path 모두 "shipped 아님 (never-built)" 으로 적고, 각 기능이 다른 route 로 옮겨 구현됐다고 적는다. 옮겨 간 route 는 `POST /api/assessment-collection/collect` · `POST /api/schedules/recent-deletion/:personId` · `POST /api/assessment-evaluation/unevaluated-fill-run` · `POST /api/assessment-evaluation/period` 의 `reevaluate` 다.
- `unevaluated-fill-run` 은 `src/assessment-evaluation/assessment-evaluation.controller.ts` `744 행` 에 있다. 하지만 `web/src` 에서 `unevaluated` 를 grep 하면 0 건이라 화면 소비처가 없다. 나머지 세 route 는 §3.3 표에 이미 소비 행이 있다.
- §4 `100 행` 의 Admin 행은 `(인원/그룹/LLM/수집·평가 trigger/export·import/instance grant)` 까지만 적는다. 스케줄 · 최근 N 일 재수집 · 1 년치 평가 · 마지막 평가 실행이 빠져 있다.
- `lastEvaluationRun` 은 이 문서에서 0 건이다. 소비처는 `web/src/views/LastEvaluationRunSection.tsx` (T-2099) 이고, `web/src/views/AdminView.tsx` `1306 행` 에 mount 돼 있다. 이 컴포넌트는 `GET /api/run-status` (`src/run-status/run-status.controller.ts` `53 행`, `@Roles("User")`) 응답의 `lastEvaluationRun` (ADR-0060 `§6`) 을 읽는다.

구현과 무관한 문서 drift 정정이라 기존 architecture 문서의 비-결정 수정 (CLAUDE.md §3.1 `direct`) 에 해당한다. 그래서 REQ 재판정 task 로 보지 않는다.

## Required Reading

- `docs/architecture/frontend-api-contract.md` `16 행` (§1 의 "현재 §5 의 3 항목"), `63~81 행` (§3.3 표), `83~92 행` (§3.4 표 — 마지막 행 `90 행`), `94~103 행` (§4 표), `105~111 행` (§5 머리말과 목록).
- `docs/architecture/api.md` `106~109 행` — never-built path 네 개와 옮겨 간 route 의 정본.
- `docs/decisions/ADR-0060-evaluation-run-status-endpoint.md` `184~190 행` (`§6`) — `lastEvaluationRun` 의 의미. 확인만 한다.
- `web/src/views/LastEvaluationRunSection.tsx` `1~20 행` — 소비 방식 (`RUN_STATUS_PATH` 를 `useApiResource` 로 조회하고, 조회 실패를 화면에 드러낸다). 확인만 한다.

## Acceptance Criteria

- [ ] §3.3 표 `81 행` 의 "재평가 batch" 행에서 "미구현 — P5" 를 지운다. 대신 네 path 가 never-built 이고 기능이 다른 route 로 옮겨 구현됐다고 적고 `api.md` `106~109 행` 을 가리킨다. 옮겨 간 route 중 `POST /api/assessment-evaluation/unevaluated-fill-run` 은 화면 소비처가 아직 없다는 점을 같은 비고에 한 구절로 적는다. 표는 4 열을 유지한다.
- [ ] §5 목록에서 2 번 "평가 batch" 항목을 지우고 남은 두 항목을 `1~2` 로 다시 번호 붙인다. §5 머리말의 재번호 문장에 이번 제거 (never-built path, 기능은 다른 route 로 옮겨 구현, T-2109) 를 한 구절로 더한다.
- [ ] §1 `16 행` 의 "현재 §5 의 3 항목" 을 "2 항목" 으로 고치고, 같은 괄호에 평가 batch 도 다른 route 로 구현돼 빠졌다는 점을 적는다.
- [ ] §4 표 Admin 행에 스케줄 · 최근 N 일 재수집 · 1 년치 평가 · 마지막 평가 실행을 더한다. 각 항목은 §3.3 표의 행 이름과 같은 말로 적는다.
- [ ] §3.4 표에 `lastEvaluationRun` 소비 행 1 개를 더한다. endpoint 는 `GET /api/run-status` (응답의 `lastEvaluationRun`, ADR-0060 `§6`) 이고, 소비처는 `web/src/views/LastEvaluationRunSection.tsx` (T-2099, 관리 화면에 mount) 다. 상태 열은 기존 행과 같은 형식으로 shipped 를 적는다. 이 값은 서버 메모리에만 있어 재시작하면 사라진다는 점을 한 구절로 적는다. 표의 열 수 (3 열) 는 그대로다.
- [ ] 위에 적은 행 · 절 밖의 내용은 바뀌지 않는다. `git diff --stat` 에 이 파일 1 개만 나온다.
- [ ] 새로 쓰는 행 범위 표기는 CLAUDE.md §12 규칙 (`~` 구분자, 단일 행은 `N 행`, `L` prefix 금지) 을 따른다.

## Out of Scope

- `docs/architecture/api.md` · `docs/use-cases/UC-06-evaluation-delete-reeval.md` 등 다른 문서와 `docs/requirements.md` 재판정.
- `unevaluated-fill-run` 화면 소비처 신설 (`web/`) — 필요하면 Follow-ups 에 적는다.
- §2 · §3.1 · §3.2 · §6 · §7 서술과 §5 의 남은 두 gap 항목의 내용.
- 코드 (`src/` · `web/`) 변경 전부.

## Suggested Sub-agents

`implementer` (doc-only `direct` 라 tester 는 면제된다, CLAUDE.md §3.2 R-110)

## Follow-ups

- `POST /api/assessment-evaluation/unevaluated-fill-run` 을 화면에서 부르는 곳이 없다 — `web/` 소비처 배선 slice 후보 (pr).
