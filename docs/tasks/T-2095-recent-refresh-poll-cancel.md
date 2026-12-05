---
id: T-2095
title: 최근 N일 재수집 결과 조회를 인원 변경 · 화면 이탈 시 멈춰 다른 인원의 결과가 표시되지 않게 한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-041]
estimatedDiff: 225
estimatedFiles: 4
created: 2026-12-04
independentStream: recent-refresh
dependsOn: [T-2080, T-2096]
touchesFiles: [web/src/views/adminScheduleRunners.ts, web/src/views/adminScheduleRunners.test.ts, web/src/views/useAdminSchedule.ts, web/src/views/useAdminSchedule.test.ts]
plannerNote: P7 · T-2079 Follow-up (Round 1 MINOR) — 재수집 조회가 인원 변경 · unmount 뒤에도 돌아 이전 인원 결과를 덮어쓰는 결함 수정
---

# T-2095 — 최근 N일 재수집 결과 조회를 인원 변경 · 화면 이탈 시 멈춰 다른 인원의 결과가 표시되지 않게 한다

## Why

T-2079 (PR #1640, `91252e0c`) 가 재수집을 시작한 뒤 끝날 때까지 상태를 조회하는 `pollRefreshResult` 를 넣었다. 그런데 이 조회를 멈추는 경로가 없다. T-2079 §Follow-ups 첫 항목 (Round 1 MINOR) 이 "unmount 뒤에도 계속 돈다" 고 남겼고, 지금 main 에서 두 가지 결함으로 나타난다.

- **다른 인원의 결과가 표시된다.** 인원 A 로 재수집을 시작한 뒤 인원 B 로 바꾸면, T-2080 의 `handlePersonChange` 가 결과와 실패 문구를 비운다. 하지만 A 의 조회는 계속 돌고, 끝나면 `setResult` 로 A 의 결과를 올린다. 이 결과가 B 를 고른 화면에 B 의 결과처럼 보인다.
- **화면을 떠나도 조회가 남는다.** 상한 없이 3 초마다 `GET` 을 보내므로, Admin 화면을 벗어난 뒤에도 서버 실행이 끝날 때까지 요청이 이어진다.

issue-still-relevant 확인: origin/main `4777659e` 의 `web/src/views/adminScheduleRunners.ts` `246 행` ~ `310 행` (`pollRefreshResult` · `runReEvaluate`) 과 `web/src/views/useAdminSchedule.ts` `176 ~ 212 행` 어디에도 취소 경로 (`AbortSignal` · ref · cleanup) 가 없다. 이 두 파일을 바꾼 마지막 commit 은 T-2080 `afb2b671` 이다. REQ-041 은 T-2089 에서 이미 재판정했으므로 이 task 뒤에 다시 판정하지 않는다 (CLAUDE.md §3.1).

## 설계 (implementer 가 따른다)

- `ReEvaluationDeps` 에 **필수** 필드 `isCancelled: () => boolean` 을 추가한다. optional 로 두면 소비처가 넘기지 않아도 컴파일이 통과해 같은 결함이 다시 생긴다.
- `runReEvaluate` 는 POST 가 끝난 직후, 그리고 `pollRefreshResult` 의 매 `wait` 직후와 매 `get` 직후에 `isCancelled()` 를 확인한다. 취소됐으면 더 조회하지 않고 `setResult` · `setError` 를 **부르지 않는다**. `setSubmitting(false)` 는 기존 `finally` 그대로 부른다. 그래야 인원을 바꾼 뒤 트리거 버튼이 잠긴 채로 남지 않는다.
- 취소는 화면에서 조회만 멈춘다. 서버의 재수집 실행은 계속된다. 바뀐 인원으로 바로 다시 시작하면 서버가 409 를 줄 수 있고, 이것은 기존 오류 표시 경로로 보인다 (새 문구를 만들지 않는다).
- `useAdminSchedule` 은 `useRef` 로 실행 세대 번호를 둔다. `handleReevalTrigger` 는 호출 시점의 세대를 잡아 `isCancelled: () => ref.current !== captured` 를 넘긴다. `handlePersonChange` 는 인원이 실제로 바뀔 때 세대를 올린다 (같은 인원을 다시 고르면 올리지 않는다 — 기존 결과 유지 분기와 같은 조건). unmount 는 `useEffect` cleanup 에서 세대를 올린다.

## Split note (2026-12-05)

첫 실행에서 executor 가 task-too-large 로 멈췄다. 필수 `isCancelled` 때문에 deps 를 cast 하는 harness 두 곳 (`web/src/views/AdminView.test.tsx`, `web/src/views/AdminView.recent-deletion-contract.test.ts`) 에도 `isCancelled: () => false` 가 필요해 6 파일이 됐다. 이 두 harness 변경은 T-2096 (pre-slice) 으로 분리했다. 이 task 는 T-2096 머지 뒤 남은 4 파일만 바꾼다. 작동하는 전체 구현이 `docs/progress/details/T-2095-wip.patch` 에 있다 — 앞의 두 hunk (AdminView harness) 는 T-2096 이 이미 반영하므로 빼고 나머지 4 파일 hunk 만 적용한다.

## Required Reading

- `docs/progress/details/T-2095-wip.patch` 25 행 이후 (4 파일 hunk — 첫 실행의 작동 구현, 그대로 적용 가능)
- `docs/tasks/T-2079-recent-refresh-web-polling.md` §Follow-ups (첫 두 항목)
- `docs/tasks/T-2080-recent-refresh-person-options-wiring.md` §Acceptance Criteria (인원 변경 시 결과 비움)
- `web/src/views/adminScheduleRunners.ts` `187 ~ 310 행` (`ReEvaluationDeps` · `pollRefreshResult` · `runReEvaluate`)
- `web/src/views/adminScheduleRunners.test.ts` `170 ~ 215 행` (`reEvalHarness`) 과 `282 행` 이후 `runReEvaluate` describe (colocated spec — 새 test 도 이 파일에 둔다)
- `web/src/views/useAdminSchedule.ts` `140 ~ 236 행`
- `web/src/views/useAdminSchedule.test.ts` `1 ~ 60 행` (static render harness 방식 설명) 과 `537 행` 이후 T-2080 describe (colocated spec — 새 test 도 이 파일에 둔다)

## Acceptance Criteria

- [ ] `ReEvaluationDeps` 에 필수 `isCancelled: () => boolean` 이 있고, `runReEvaluate` 가 위 §설계 의 세 지점에서 확인한다.
- [ ] happy-path: `isCancelled` 가 계속 false 면 기존 동작과 같다 — 기존 `runReEvaluate` test 가 harness 에 `isCancelled: () => false` 만 더해 전부 통과한다 (`adminScheduleRunners.test.ts`).
- [ ] branch — POST 직후 취소: `get` 을 한 번도 부르지 않고 `setResult` · `setError` 를 부르지 않으며 `setSubmitting` 호출이 `[[true], [false]]` 이다.
- [ ] branch — 조회 중 취소 (n 번째 `get` 이 `running: true` 를 준 뒤 취소): 이후 `get` 을 더 부르지 않는다. `setResult` · `setError` 를 부르지 않는다.
- [ ] branch — 마지막 `get` 이 결과를 받은 직후 취소: 받은 결과를 `setResult` 로 올리지 않는다 (인원 A 결과가 B 화면에 남는 결함의 회귀 test).
- [ ] negative — 조회 실패가 누적되는 도중 취소되면 `REFRESH_POLL_LOST_TEXT` 를 올리지 않는다. 결과가 `null` (서버 재시작) 인 상태에서 취소되면 `REFRESH_RESULT_LOST_TEXT` 도 올리지 않는다. POST 실패 경로는 취소 여부와 무관하게 기존처럼 오류를 올린다 (POST 실패는 취소 확인 전에 일어난다).
- [ ] hook (`useAdminSchedule.test.ts`): `runReEvaluateMock` 이 받은 `deps.isCancelled` 가 (a) 발사 직후에는 false, (b) 다른 인원으로 바꾼 뒤에는 true, (c) 같은 인원을 다시 고른 뒤에는 false 임을 각 1 test 로 확인한다. 두 번째 발사가 받은 `isCancelled` 는 첫 발사가 취소된 뒤에도 false 다.
- [ ] unmount cleanup 은 static render harness 에서 effect 가 돌지 않아 test 로 확인할 수 없다. cleanup 본문은 세대 증가 한 줄로만 두고, 그 사실을 test 파일 주석 한 줄로 남긴다.
- [ ] `pnpm --filter web test` (vitest) 와 루트 `pnpm lint && pnpm build && pnpm test` 가 통과한다. `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경 파일은 `touchesFiles` 4 개뿐이다 (`git diff --stat`). AdminView harness 두 곳은 T-2096 이 이미 바꿨으므로 건드리지 않는다.

## Out of Scope

- 조회를 포기한 뒤 결과를 다시 받는 경로 (T-2079 §Follow-ups 두 번째 항목). 화면 문구와 버튼이 새로 필요해 별도 task 다.
- `runReEvaluate` 의 진행 해제 두 곳을 `try/finally` 하나로 합치는 정리 (T-2079 Round 2 NIT). 이번 diff 가 같은 함수를 건드리므로 자연스럽게 합쳐지면 허용하되, 그 자체를 목표로 삼지 않는다.
- 서버 쪽 재수집 실행의 취소 API. 서버 실행은 계속된다.
- `AdminView.tsx` 와 `ReEvaluationTriggerPanel` — hook 반환 표면 (16 심볼) 은 바꾸지 않는다.
- `docs/requirements.md` REQ-041 재판정.
- `web/src/views/AdminView.test.tsx` · `web/src/views/AdminView.recent-deletion-contract.test.ts` harness 의 `isCancelled` 추가 (T-2096).

## Suggested Sub-agents

`implementer → tester`

## Follow-ups
