---
id: T-2097
title: 재수집 패널에 결과 다시 확인 버튼을 선택 prop 으로 추가한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-041]
estimatedDiff: 110
estimatedFiles: 2
created: 2026-12-07
independentStream: recent-refresh
dependsOn: [T-2095]
touchesFiles: [web/src/components/ReEvaluationTriggerPanel.tsx, web/src/components/ReEvaluationTriggerPanel.test.tsx]
plannerNote: P7 · T-2079 Follow-up 2 (Round 2 MINOR) 결과 재조회 경로 slice 1/2 — 패널 표시 prop 먼저, 배선은 T-2098
---

# T-2097 — 재수집 패널에 결과 다시 확인 버튼을 선택 prop 으로 추가한다

## Why

T-2079 §Follow-ups 두 번째 항목 (Round 2 MINOR) 이 "조회 포기 뒤 화면에서 결과를 다시 받을 수 없다" 고 남겼다. 지금 main 에서 `pollRefreshResult` 가 연속 실패 5 회로 포기하면 `REFRESH_POLL_LOST_TEXT` ("잠시 뒤 평가 결과를 확인해 주세요") 만 보이고, 화면에서 그 결과를 다시 받을 방법이 없다. 같은 인원으로 재수집을 다시 시작하는 것밖에 없는데, 이것은 이전 결과를 또 교체하는 파괴적 동작이다. T-2095 Out of Scope 가 이 경로를 "화면 문구와 버튼이 새로 필요해 별도 task" 로 넘겼다.

전체 경로는 패널 버튼 · 러너 (`GET` 한 번 + 실행 중이면 조회 재개) · hook 핸들러 · AdminView 배선으로 7 파일이라 cap (≤ 5 파일) 을 넘는다. 그래서 둘로 나눈다. 이 task 는 패널의 표시 계층만 바꾼다. prop 이 선택이라 소비처가 넘기지 않으면 지금과 똑같이 렌더된다. 배선은 Follow-ups 의 T-2098 이 맡는다 (CLAUDE.md §3 소비처 동반 의무의 cap 초과 예외 — 합치면 7 파일).

issue-still-relevant 확인: origin/main `87a1979e` 의 `web/src/components/ReEvaluationTriggerPanel.tsx` 와 `web/src/views/` 어디에도 결과 재조회 prop · 버튼 · 핸들러가 없다 (`git grep "onCheckResult\|다시 확인"` 0 건). REQ-041 은 T-2089 에서 이미 재판정했으므로 이 arc 뒤에 다시 판정하지 않는다 (CLAUDE.md §3.1).

## 설계 (implementer 가 따른다)

- `ReEvaluationTriggerPanelProps` 에 **선택** prop `onCheckResult?: () => void` 를 추가한다. 주석으로 "서버에서 이 인원의 마지막 재수집 상태를 다시 받는다 (이전 결과를 교체하지 않는다)" 를 남긴다.
- 버튼 라벨 상수 `CHECK_RESULT_LABEL = '재수집 결과 다시 확인'` 을 둔다.
- `onCheckResult` 가 있을 때만 `<button type="button">` 을 렌더한다. 위치는 `notices` 바로 뒤다. 그래야 windows 가 빈 배열인 분기에서도 보인다 (결과 확인은 기간 선택과 무관하다).
- 비활성 조건은 `triggerDisabled === true` 하나다 (인원 미선택). 기간 선택 여부 (`hasSelection`) 와는 무관하다.
- `submitting === true` 분기는 지금처럼 진행 문구만 렌더하고 이 버튼도 렌더하지 않는다 (조회 중 재확인 이중 발사 방지).
- 기존 트리거 버튼 · 경고 문구 · 결과 표시 markup 은 바꾸지 않는다.

## Required Reading

- `docs/tasks/T-2079-recent-refresh-web-polling.md` §Follow-ups (두 번째 항목)
- `docs/tasks/T-2095-recent-refresh-poll-cancel.md` §Out of Scope (첫 항목)
- `web/src/components/ReEvaluationTriggerPanel.tsx` (전체 147 행 — props 정의 · submitting 분기 · notices · windows 빈 분기)
- `web/src/components/ReEvaluationTriggerPanel.test.tsx` `1 ~ 40 행` (static render 방식과 토큰 상수 — colocated spec, 새 test 도 이 파일에 둔다)

## Acceptance Criteria

- [ ] `ReEvaluationTriggerPanelProps` 에 선택 prop `onCheckResult?: () => void` 가 있고, 위 §설계 대로 렌더한다 (`ReEvaluationTriggerPanel.tsx`).
- [ ] happy-path: `onCheckResult` 를 넘기고 windows · selectedDays 가 정상이면 `재수집 결과 다시 확인` 버튼이 렌더되고 비활성이 아니다. 기존 `재수집 시작` 버튼도 그대로 있다.
- [ ] branch — windows 가 빈 배열이어도 `onCheckResult` 가 있으면 버튼이 렌더된다 (빈 상태 문구와 함께).
- [ ] branch — `submitting` 이 true 면 `onCheckResult` 가 있어도 버튼을 렌더하지 않고 진행 문구만 보인다.
- [ ] branch — `error` 나 `result` 가 있을 때도 버튼이 함께 렌더된다 (조회 포기 문구 아래에서 다시 확인하는 경로).
- [ ] negative — `onCheckResult` 를 넘기지 않으면 버튼을 렌더하지 않는다. 기존 test 는 수정 없이 전부 통과한다 (기존 소비처 무영향의 회귀 확인).
- [ ] negative — `triggerDisabled` 가 true 면 버튼이 `disabled` 로 렌더된다. selectedDays 가 windows 에 없어 `재수집 시작` 이 비활성인 경우에도 이 버튼은 비활성이 아니다 (기간 선택과 무관함).
- [ ] 콜백 호출은 static render 로 확인할 수 없다 (기존 파일 상단 주석과 같은 제약). 클릭 → `onCheckResult` 발사는 T-2098 의 hook · AdminView 쪽 test 가 확인한다는 사실을 test 파일에 주석 한 줄로 남긴다.
- [ ] `pnpm --filter web test` (vitest) 와 루트 `pnpm lint && pnpm build && pnpm test` 가 통과한다. `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경 파일은 `touchesFiles` 2 개뿐이다 (`git diff --stat`).

## Out of Scope

- 러너 (`adminScheduleRunners.ts`) 의 상태 재조회 함수, hook (`useAdminSchedule.ts`) 핸들러 · 반환 표면, `AdminView.tsx` 의 prop 전달 — 모두 T-2098.
- 페이지 새로고침 · 인원 재선택 시 자동으로 상태를 조회하는 동작. 이번 arc 는 명시적인 버튼 경로만 만든다.
- `runReEvaluate` 의 진행 해제 두 곳을 `try/finally` 하나로 합치는 정리 (T-2079 Round 2 NIT) — 러너를 건드리는 T-2098 에서 자연스럽게 합쳐지면 허용.
- 서버 쪽 `GET /api/schedules/recent-deletion/:personId` 계약 변경.
- `docs/requirements.md` REQ-041 재판정.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- T-2098 (소비처 slice, 5 파일, `commitMode: pr`, `dependsOn: [T-2097]`) — 아래 배선을 한 PR 로 한다.
  - `web/src/views/adminScheduleRunners.ts`: `runCheckRefreshResult(personId, deps)` — `GET` 한 번으로 상태를 받아 `running: true` 면 기존 `pollRefreshResult` 로 조회를 재개하고, 끝났으면 `setResult`, 결과가 `null` 이고 실행 중이 아니면 "확인할 결과가 없습니다" 류 안내. `isCancelled` · `submitting` 가드는 `runReEvaluate` 와 같다.
  - `web/src/views/adminScheduleRunners.test.ts`: 위 함수의 happy · 분기 · negative test.
  - `web/src/views/useAdminSchedule.ts`: `handleReevalCheck` — 세대 캡처로 `isCancelled` 주입, 반환 표면 16 → 17 심볼.
  - `web/src/views/useAdminSchedule.test.ts`: `handleReevalCheck` 가 러너에 넘기는 deps 확인.
  - `web/src/views/AdminView.tsx`: `<ReEvaluationTriggerPanel onCheckResult={handleReevalCheck} />` 전달 + "16 심볼" 주석 갱신.
