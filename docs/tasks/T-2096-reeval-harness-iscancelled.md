---
id: T-2096
title: AdminView 재평가 harness 두 곳에 isCancelled 를 미리 넣는다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-041]
estimatedDiff: 2
estimatedFiles: 2
created: 2026-12-05
independentStream: recent-refresh
dependsOn: []
blocks: [T-2095]
touchesFiles: [web/src/views/AdminView.test.tsx, web/src/views/AdminView.recent-deletion-contract.test.ts]
plannerNote: P7 · T-2095 split pre-slice — 필수 isCancelled 추가 전 deps cast harness 2 곳에 미리 박제 (5 파일 cap)
---

# T-2096 — AdminView 재평가 harness 두 곳에 isCancelled 를 미리 넣는다

## Why

T-2095 가 `ReEvaluationDeps` 에 필수 필드 `isCancelled: () => boolean` 을 추가한다. 그러면 deps 를 cast 해서 만드는 harness 두 곳 (`AdminView.test.tsx`, `AdminView.recent-deletion-contract.test.ts`) 도 `isCancelled` 를 넘겨야 런타임에 `deps.isCancelled is not a function` 으로 깨지지 않는다. 이 두 파일까지 넣으면 T-2095 가 6 파일이 되어 cap (5 파일) 을 넘는다 (executor 가 task-too-large 로 멈춤). 그래서 harness 두 곳만 먼저 바꾸는 pre-slice 로 나눈다.

두 harness 는 객체를 cast 하므로 필드가 아직 타입에 없어도 컴파일된다. 지금은 쓰이지 않는 필드라 동작 변화는 없다.

## Required Reading

- `docs/progress/details/T-2095-wip.patch` 1 ~ 24 행 (이 task 가 적용할 두 hunk 그대로)
- `web/src/views/AdminView.recent-deletion-contract.test.ts` `160 ~ 180 행` (`fireReEvaluate` 의 deps 객체)
- `web/src/views/AdminView.test.tsx` `4720 ~ 4745 행` (T-0886 runReEvaluate describe 의 deps 객체)

## Acceptance Criteria

- [ ] `web/src/views/AdminView.recent-deletion-contract.test.ts` 의 `fireReEvaluate` deps 객체에 `isCancelled: () => false,` 한 줄이 `setResult` 뒤에 있다.
- [ ] `web/src/views/AdminView.test.tsx` 의 T-0886 describe deps 객체에 `isCancelled: () => false,` 한 줄이 `setResult` 뒤에 있다.
- [ ] production 코드 (`web/src/` 의 비-test 파일) 변경 0 — 동작 변화 없음. 새 public symbol 이 없으므로 R-112 의 happy-path / error path / 분기 / negative test 항목은 해당 없음 (분기 없음 — 이 항목 생략).
- [ ] 기존 test 가 그대로 통과한다: `pnpm --filter web test` (vitest), 루트 `pnpm lint && pnpm build && pnpm test`. `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경 파일은 `touchesFiles` 2 개뿐이다 (`git diff --stat`).

## Out of Scope

- `ReEvaluationDeps` 타입 변경, `runReEvaluate` 취소 확인, `useAdminSchedule` 세대 ref — 모두 T-2095.
- 두 harness 의 다른 필드 정리.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups
