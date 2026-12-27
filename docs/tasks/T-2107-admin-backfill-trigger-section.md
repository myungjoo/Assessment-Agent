---
id: T-2107
title: 관리 화면에서 선택한 인원의 1 년치 평가를 시작하는 버튼을 붙인다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-027]
estimatedDiff: 285
estimatedFiles: 3
created: 2026-12-27
independentStream: admin-backfill-trigger-web
dependsOn: []
touchesFiles: [web/src/views/BackfillTriggerSection.tsx, web/src/views/BackfillTriggerSection.test.tsx, web/src/views/AdminView.tsx]
plannerNote: P7 · T-2100 Follow-up 3 — POST /api/schedules/backfill/:personId 의 화면 소비처가 0 이라 Admin 이 1 년치 평가를 못 띄운다
---

# T-2107 — 관리 화면에서 선택한 인원의 1 년치 평가를 시작하는 버튼을 붙인다

## Why

README `50 행` 은 새로 추가된 인원을 한 번은 지난 1 년치로 평가하라고 한다 (REQ-027). 서버 쪽은 T-2100 이후 `POST /api/schedules/backfill/:personId` (`src/scheduling/backfill.controller.ts` `32~39 행`, `@Roles("Admin")`, 202) 가 `EvaluationTickRunnerService.runBackfill` 로 실제 평가를 저장한다. 그런데 화면에는 이 endpoint 를 부르는 곳이 없다. Admin 은 curl 로만 1 년치 평가를 시작할 수 있다. T-2100 §Follow-ups 세 번째 항목이 이 버튼을 남겼다.

issue-still-relevant 확인 (main `49b021fd`): `web/src` 에서 `backfill` 이 나오는 곳은 controller 소스를 읽는 contract test 3 개 (`AdminView.schedule-apply-contract.test.ts` · `AdminView.schedule-trigger-contract.test.ts` · `AdminView.schedules-list-contract.test.ts`) 뿐이다. POST 를 보내는 코드는 0 건이다. 인원 추가 시 서버가 자동으로 부르는 경로도 없다 (`runBackfill` 호출처는 controller 1 곳). 인원은 서비스 계정 없이 만들어지므로 생성 시점에 자동으로 부르면 `skipped: true` 로 끝난다. 그래서 계정을 붙인 뒤 Admin 이 누르는 버튼이 ADR-0042 `43 행` 의 "service 가 직접 호출하는 one-shot 경로" 범위 안에서 가장 작은 해법이다.

조회 · 표시 · 배선을 한 PR 에 넣으므로 소비처 동반 의무 (CLAUDE.md §3) 를 충족한다. 추정은 T-2099 (`LastEvaluationRunSection`, 추정 285 · 실측 +298) 와 같은 모양이다. base 190 × 1.5 = 285 LOC, 3 파일로 cap 안이다. AdminView 는 mount 몇 줄만 늘린다 (god component 부채, PLAN `184 행`).

## Required Reading

- `src/scheduling/backfill.controller.ts` — 경로 · 202 · `@Roles("Admin")`.
- `src/scheduling/evaluation-tick-runner.service.ts` `20~30 행` (`BackfillRunResult` 모양) · `102~124 행` (`skipped: true` 조건, 409 문구, 404).
- `web/src/views/LastEvaluationRunSection.tsx` — 컨테이너 + 표시 분리 선례 (ADR-0041 Decision 1). 새 파일도 이 모양을 따른다.
- `web/src/views/LastEvaluationRunSection.test.tsx` — 같은 위치의 colocated spec 선례.
- `web/src/api/apiClient.ts` `23~30 행` (`ApiError.status`) · `110~117 행` (`request`).
- `web/src/views/AdminView.tsx` `1305~1343 행` — "재평가 인원 선택" `<select>` (`selectedPersonId`) 와 `ReEvaluationTriggerPanel` mount 위치. 새 영역은 이 바로 뒤에 둔다.
- Colocated spec 위치 (새로 만든다): `web/src/views/BackfillTriggerSection.test.tsx`.

## Acceptance Criteria

기능
- [ ] `web/src/views/BackfillTriggerSection.tsx` 를 새로 만든다. default export 컨테이너는 `personId: string` (빈 문자열이면 미선택) 과 선택 `personName?: string` 만 props 로 받는다. 버튼을 누르면 `request<BackfillRunResult 모양>('/api/schedules/backfill/' + encodeURIComponent(personId), { method: 'POST' })` 를 한 번 보낸다.
- [ ] 52 주 평가는 LLM 호출이 많으므로 한 번에 시작하지 않는다. 첫 클릭은 확인 문구와 "시작" · "취소" 버튼을 보여 주고, "시작" 을 눌러야 POST 를 보낸다.
- [ ] 결과 표시: `skipped: false` 면 `최근 {totalWindows}주 중 평가하지 않은 {triggeredCount}주의 평가를 시작했습니다` 류 안내를 보여 준다. 다시 누르면 빠진 주만 이어서 채운다는 점도 한 줄 적는다. `skipped: true` 면 "연결된 서비스 계정이 없거나 이미 모든 주가 평가되어 시작하지 않았습니다" 류 안내를 보여 준다.
- [ ] 실패 표시: `ApiError` 의 `status` 가 409 면 서버 문구 (`message`) 를, 404 면 "인원을 찾을 수 없습니다" 류를, 그 밖의 실패는 일반 실패 문구를 보여 준다. throw 로 화면이 깨지지 않는다.
- [ ] `personId === ''` 면 버튼이 비활성이다. POST 진행 중에는 버튼이 비활성이라 같은 요청이 두 번 나가지 않는다. 인원 선택이 바뀌면 이전 인원의 결과 · 오류 · 확인 단계가 지워진다. 응답 전에 인원이 바뀌거나 unmount 되면 늦게 온 응답이 화면을 덮지 않는다 (T-2095 의 결함과 같은 모양을 막는다).
- [ ] `web/src/views/AdminView.tsx` 에서 `ReEvaluationTriggerPanel` 바로 뒤에 `<BackfillTriggerSection personId={selectedPersonId} personName={...} />` 를 mount 한다. 기존 재평가 패널과 같은 Admin 영역 안에 둔다. 두 기능이 "재평가 인원 선택" `<select>` 를 같이 쓴다는 점을 mount 주석 한 줄로 적는다.

테스트 (R-112, colocated `web/src/views/BackfillTriggerSection.test.tsx`)
- [ ] happy-path: 확인 후 POST 가 정확한 path · method 로 한 번 나가고 `skipped: false` 안내가 보인다. 컨테이너 symbol 과 표시 symbol (export 했다면) 마다 1+.
- [ ] error path: 409 · 404 · 그 밖의 실패 (예: 500, network reject) 를 각각 1+ test 로 확인한다.
- [ ] 분기: `skipped: true` 안내, 확인 단계의 "취소" (POST 0 회), 미선택 비활성을 각각 1+ test 로 확인한다.
- [ ] negative: 진행 중 재클릭이 두 번째 POST 를 만들지 않는다. `personId` 에 `/` 가 섞여도 path 가 encode 된다. 응답 전에 `personId` 가 바뀌면 이전 응답이 표시되지 않는다. 인원 변경 시 이전 결과가 지워진다. 예외 분기마다 1+.
- [ ] `pnpm --filter web test` · `pnpm --filter web build` 와 `pnpm lint && pnpm build && pnpm test` 가 통과한다.
- [ ] `pnpm test:cov` 가 통과한다 (line ≥ 80% / function ≥ 80%).

## Out of Scope

- 서버 변경 (`src/`) 전부. 인원 생성 · 계정 추가 때 자동으로 backfill 을 시작하는 경로는 설계 결정이 필요하므로 만들지 않는다.
- backfill 진행 상황 · 끝난 결과 조회. ADR-0060 §Decision 6 의 기록 대상에 backfill 을 넣을지는 T-2100 §Follow-ups 네 번째 항목으로 따로 다룬다.
- `useAdminSchedule` · `adminScheduleRunners` 로의 이동이나 리팩터, `ReEvaluationTriggerPanel` 수정.
- web↔backend contract drift guard spec 신설 (필요하면 Follow-ups).
- `docs/` 갱신 (`frontend-api-contract.md` 행 추가 등) — 머지 후 별도 `direct` task.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups
