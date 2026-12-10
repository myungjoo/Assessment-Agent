---
id: T-2098
title: 재수집 결과 다시 확인 경로를 러너 · hook · AdminView 에 배선한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-041]
estimatedDiff: 255
estimatedFiles: 5
created: 2026-12-10
independentStream: recent-refresh
dependsOn: [T-2097]
touchesFiles: [web/src/views/adminScheduleRunners.ts, web/src/views/adminScheduleRunners.test.ts, web/src/views/useAdminSchedule.ts, web/src/views/useAdminSchedule.test.ts, web/src/views/AdminView.tsx]
plannerNote: P7 · T-2097 Follow-up 소비처 slice 2/2 — 결과 다시 확인 러너 · hook 핸들러 · AdminView prop 배선
---

# T-2098 — 재수집 결과 다시 확인 경로를 러너 · hook · AdminView 에 배선한다

## Why

T-2097 이 `ReEvaluationTriggerPanel` 에 선택 prop `onCheckResult` 와 `재수집 결과 다시 확인` 버튼을 만들었지만, 아직 넘겨 주는 곳이 없어 화면에는 버튼이 보이지 않는다. 이 task 는 T-2097 §Follow-ups 가 적어 둔 소비처 slice 다 (CLAUDE.md §3 소비처 동반 의무 — T-2097 이 합치면 7 파일이라 cap 초과로 나눴다). 이것이 끝나면 조회 포기 (`REFRESH_POLL_LOST_TEXT`) 뒤에도 재수집을 다시 돌리지 않고 결과를 다시 받을 수 있다 (T-2079 §Follow-ups 두 번째 항목, Round 2 MINOR).

issue-still-relevant 확인: origin/main `4143b97f` 에서 `git grep "runCheckRefreshResult\|handleReevalCheck" -- web/src` 는 0 건이다. `onCheckResult` 는 `ReEvaluationTriggerPanel.tsx` / `.test.tsx` 에만 있고 `web/src/views/` 에는 없다. REQ-041 은 T-2089 에서 이미 재판정했으므로 이 arc 뒤에 다시 판정하지 않는다 (CLAUDE.md §3.1).

estimate: R-112 backbone 카테고리 × 1.5 (base 약 170 LOC — 러너 40 · 러너 test 80 · hook 20 · hook test 25 · AdminView 5) = 255 LOC, 5 파일. cap 안이다.

## 설계 (implementer 가 따른다)

- `adminScheduleRunners.ts`
  - 새 상수 `REFRESH_CHECK_NONE_TEXT = '확인할 재수집 결과가 없습니다'` (export).
  - 새 함수 `export async function runCheckRefreshResult(personId: string, deps: CheckRefreshDeps): Promise<void>`. `CheckRefreshDeps` 는 `Omit<ReEvaluationDeps, 'post'>` 로 둔다 (POST 를 하지 않으므로 받을 이유가 없다).
  - 가드는 `runReEvaluate` 와 같다: `personId` 가 빈 문자열이면 발사하지 않는다. `deps.submitting` 이 true 면 발사하지 않는다.
  - 순서: `setSubmitting(true)` → `setError(undefined)` → `setResult(undefined)` → `get(buildRecentDeletionPath(personId))` 한 번 → `isCancelled()` 확인 → `parseRefreshStatus`.
    - 첫 `GET` 이 throw 하거나 형식이 잘못되면 `setError(describeError(e))` (조회를 재시도하지 않는다 — 버튼을 다시 누르면 된다).
    - `running: true` 면 기존 `pollRefreshResult` 로 조회를 재개한다. 그 뒤 처리 (취소 · `null` · 결과 · 포기 문구) 는 `runReEvaluate` 와 같다.
    - `running: false` + `result: null` 이면 `setError(REFRESH_CHECK_NONE_TEXT)`. `running: false` + 결과가 있으면 `setResult(result)`.
    - 취소됐으면 결과 · 오류를 올리지 않는다.
    - 어떤 경로든 마지막에 `setSubmitting(false)` 한 번 (`finally`).
  - 조회 재개 뒤의 처리를 `runReEvaluate` 와 공유하는 내부 helper 로 뽑아도 된다. 뽑는다면 `runReEvaluate` 의 기존 test 는 수정 없이 통과해야 한다. T-2097 §Out of Scope 가 넘긴 `runReEvaluate` 진행 해제 두 곳 정리 (`try/finally` 하나로) 도 이때 같이 해도 된다.
- `useAdminSchedule.ts`
  - `handleReevalCheck = useCallback(() => { ... }, [selectedPersonId, reevalSubmitting])`. `handleReevalTrigger` 처럼 `reevalGenerationRef.current` 를 캡처해 `isCancelled` 를 넘기고, `get` · `wait` · `describeError` · setter 도 같은 값을 넘긴다.
  - 반환 표면에 `handleReevalCheck` 를 더한다 (16 → 17 심볼). 파일 상단 · 반환부 주석의 "16 심볼" 을 "17 심볼" 로 고친다.
- `AdminView.tsx`
  - `<ReEvaluationTriggerPanel ... onCheckResult={handleReevalCheck} />` 를 넘기고, hook 구조 분해에 `handleReevalCheck` 를 더한다.
  - 139 행 · 867 행 근처의 "16 심볼" 주석을 "17 심볼" 로 고친다. 패널 위 JSX 주석에 결과 다시 확인 경로 한 문장을 더한다.

## Required Reading

- `docs/tasks/T-2097-reeval-panel-check-result-button.md` §Follow-ups (이 task 의 범위 정본)
- `web/src/views/adminScheduleRunners.ts` `188 ~ 334 행` (`buildRecentDeletionPath` · 상태 파싱 · `ReEvaluationDeps` · `pollRefreshResult` · `runReEvaluate`)
- `web/src/views/adminScheduleRunners.test.ts` (colocated spec — `runReEvaluate` describe 의 deps fake 와 wait/get stub 방식을 그대로 따른다. 새 test 도 이 파일에 둔다)
- `web/src/views/useAdminSchedule.ts` `160 ~ 250 행` (세대 ref · `handleReevalTrigger` · 반환 표면)
- `web/src/views/useAdminSchedule.test.ts` `95 ~ 110 행` (`RETURN_KEYS`) · `225 ~ 260 행` (반환 표면 test) — colocated spec, 새 test 도 이 파일에 둔다
- `web/src/views/AdminView.tsx` `135 ~ 145 행` · `860 ~ 875 행` · `1320 ~ 1340 행`
- `web/src/components/ReEvaluationTriggerPanel.tsx` 의 `onCheckResult` prop 정의 (읽기만)

## Acceptance Criteria

- [ ] `runCheckRefreshResult` · `REFRESH_CHECK_NONE_TEXT` 가 위 §설계 대로 `adminScheduleRunners.ts` 에 있다.
- [ ] happy-path (`adminScheduleRunners.test.ts`): 첫 `GET` 이 `{ running: false, result: <정상 결과> }` 면 `setResult` 로 그 결과를 올리고 `setError` 는 `undefined` 만 받는다. `setSubmitting` 은 true → false 순서다. `post` 를 받지 않는다 (타입상 없음).
- [ ] branch — 첫 `GET` 이 `running: true` 면 조회를 재개하고, 조회가 결과로 끝나면 `setResult` 한다. 조회가 `null` 로 끝나면 `REFRESH_RESULT_LOST_TEXT` 를 올린다.
- [ ] branch — `running: false` + `result: null` 이면 `REFRESH_CHECK_NONE_TEXT` 를 올리고 결과는 올리지 않는다.
- [ ] error path — 첫 `GET` 이 throw 하면 `describeError` 문구를 올리고 조회를 재개하지 않는다 (`wait` 호출 0 회). 형식이 잘못된 응답 (`running` 이 boolean 아님 · result 형식 불일치) 도 같은 경로로 오류가 된다.
- [ ] error path — 재개한 조회가 연속 실패로 포기하면 `REFRESH_POLL_LOST_TEXT` 접두 문구를 올린다.
- [ ] negative — `personId` 가 빈 문자열이면 `get` · setter 를 하나도 부르지 않는다. `submitting` 이 true 면 마찬가지로 아무것도 부르지 않는다 (이중 발사 가드).
- [ ] negative — 첫 `GET` 직후 `isCancelled()` 가 true 면 결과 · 오류를 올리지 않고 `setSubmitting(false)` 로 끝난다. 재개한 조회 도중 취소돼도 결과 · 오류를 올리지 않는다.
- [ ] 모든 경로에서 `setSubmitting(false)` 가 정확히 한 번 불린다 (가드로 미발사인 경우는 0 회).
- [ ] 공유 helper 로 뽑았다면 기존 `runReEvaluate` test 가 수정 없이 통과한다.
- [ ] `useAdminSchedule.test.ts`: `RETURN_KEYS` 에 `handleReevalCheck` 를 더하고 반환 표면 test 문구를 17 심볼로 고친다. `handleReevalCheck()` 가 선택된 personId 의 `recent-deletion` path 로 `GET` 을 보내 결과를 `reevalResult` 로 올리는 happy test 1+. 인원 미선택이면 `GET` 을 보내지 않는 negative test 1+. 호출 뒤 인원을 바꾸면 늦게 온 결과가 `reevalResult` 에 남지 않는 취소 test 1+ (`handleReevalTrigger` 의 T-2095 취소 test 와 같은 방식).
- [ ] `AdminView.tsx` 가 `onCheckResult={handleReevalCheck}` 를 넘긴다 (`git grep -n "onCheckResult" -- web/src/views/AdminView.tsx` 1 건). 주석의 "16 심볼" 이 남지 않는다 (`git grep -n "16 심볼" -- web/src/views` 0 건).
- [ ] `pnpm --filter web test` (vitest) 와 루트 `pnpm lint && pnpm build && pnpm test` 가 통과한다. `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경 파일은 `touchesFiles` 5 개뿐이다 (`git diff --stat`).

## Out of Scope

- `ReEvaluationTriggerPanel.tsx` / `.test.tsx` 변경 (T-2097 에서 끝났다).
- 페이지 새로고침 · 인원 재선택 시 자동으로 상태를 조회하는 동작. 이번 arc 는 명시적인 버튼 경로만 만든다.
- `AdminView.test.tsx` 의 새 integration test. 다른 파일이 필요하면 Follow-ups 에 적는다 (6 번째 파일이 되면 cap 초과).
- 서버 쪽 `GET /api/schedules/recent-deletion/:personId` 계약 변경.
- `docs/requirements.md` REQ-041 재판정.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

