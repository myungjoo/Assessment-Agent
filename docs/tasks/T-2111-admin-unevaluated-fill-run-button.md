---
id: T-2111
title: 관리 화면에서 찾은 평가 안 된 구간을 확인 뒤 평가 시작한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-037]
estimatedDiff: 230
estimatedFiles: 2
created: 2027-01-02
independentStream: admin-unevaluated-fill-web
dependsOn: [T-2110]
touchesFiles: [web/src/views/UnevaluatedFillSection.tsx, web/src/views/UnevaluatedFillSection.test.tsx]
plannerNote: P7 · T-2110 Follow-up 2/2 — 미평가 구간 section 에 확인 뒤 unevaluated-fill-run 평가 시작 버튼 배선
---

# T-2111 — 관리 화면에서 찾은 평가 안 된 구간을 확인 뒤 평가 시작한다

## Why

README `64 행` 은 "평가 결과가 없는 부분은 일괄적으로 평가" 하라고 한다 (REQ-037). T-2110 (PR #1664, main `ce64681c`) 이 관리 화면에 "평가 안 된 구간 찾기" section 을 붙여 plan 단계 (`POST /api/assessment-evaluation/unevaluated-fill-plan`) 는 쓸 수 있게 됐다. 하지만 찾은 구간을 실제로 평가하는 run 단계 (`POST /api/assessment-evaluation/unevaluated-fill-run`) 는 여전히 화면에서 부를 수 없다. T-2110 `## Follow-ups` 가 이 slice 를 예고했다 (2/2).

issue-still-relevant 확인 (main `c01330a2`):

- `git grep -n "fill-run" origin/main -- web/src` 결과는 `web/src/api/runStatus.ts` `48 행` 의 type literal, `web/src/views/LastEvaluationRunSection.tsx` `20 행` 의 라벨, 그 test 뿐이다. 모두 마지막 실행 기록을 표시하는 용도이고 run POST 를 부르는 코드는 0 건이다.
- run route 는 `src/assessment-evaluation/assessment-evaluation.controller.ts` `744~822 행` 의 `@Post("unevaluated-fill-run")` (`@Roles("Admin")`, `@HttpCode(200)`, handler `runUnevaluatedFill`) 다. LLM provider 설정을 해석하지 못하면 `ServiceUnavailableException` (503) 을 던진다 (`785~795 행` 근처, `788 행`).

**크기 근거.** 변경은 T-2110 이 만든 section 파일과 그 colocated test 두 개뿐이다. AdminView mount 는 T-2110 이 이미 했으므로 손대지 않는다. section 약 +65 줄, test 약 +150 줄로 R-112 4-카테고리 cover 기준 (× 1.5 반영) 약 230 줄이라 cap 안이다.

## Required Reading

- `web/src/views/UnevaluatedFillSection.tsx` 전체 (112 줄) — 고칠 파일. `FillPlanView` · `FillState` 타입, `describePlanError`, generation · `inFlight` 패턴, `UnevaluatedFillView` props.
- `web/src/views/UnevaluatedFillSection.test.tsx` `1~60 행` — harness (hook 대체 · `requestMock` · `mount` · `deferred`). 같은 harness 에 test 를 더한다.
- `web/src/views/BackfillTriggerSection.tsx` `1~120 행` — 첫 클릭은 확인 단계 (`phase: 'confirm'`) 만 열고 "시작" 버튼에서 POST 하는 패턴 (T-2107). 이 모양을 따른다.
- `src/assessment-evaluation/dto/unevaluated-fill-run-request.dto.ts` — 요청 body `{ rawBridges: PeriodBridgeDto[], modelId?, useInputDifficultyRouting? }`.
- `src/assessment-evaluation/dto/period-bridge.dto.ts` — `rawBridges` 원소 필드 (`personId` · `period` · `scope` · `periodStart` ISO-8601 문자열).
- `src/assessment-evaluation/dto/unevaluated-fill-plan-response.mapper.ts` `22~48 행` — plan 응답의 `periods[]` 원소가 이미 `{ personId, period, scope, periodStart }` 라서 그대로 `rawBridges` 가 된다.
- `src/assessment-evaluation/dto/unevaluated-fill-run-result.ts` `91~103 행` — 응답 `UnevaluatedFillRunResult` (`totalCount` · `evaluatedCount` · `skippedCount` · `failedCount` · `totalEvaluatedRecords` · `outcomes[]`).

## Acceptance Criteria

기능
- [ ] `FillPlanView` 의 period 원소 타입을 `{ personId, period, scope, periodStart }` 로 넓힌다 (서버 `UnevaluatedFillPeriodResponse` 와 같은 모양). 기존 찾기 동작 · 문구는 바뀌지 않는다.
- [ ] 찾기 결과가 `totalGapCount > 0` 일 때만 "찾은 구간 평가 시작" 버튼을 보여 준다. 첫 클릭은 확인 단계만 연다. 확인 단계에는 "구간 {totalGapCount}개를 평가합니다. LLM 호출이 많을 수 있습니다." 류 안내와 "시작" · "취소" 버튼이 있다. "취소" 는 확인 단계를 닫고 POST 를 보내지 않는다 (T-2107 패턴).
- [ ] "시작" 을 누르면 `request('/api/assessment-evaluation/unevaluated-fill-run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(...) })` 를 한 번 보낸다. JSON body 는 정확히 `{ rawBridges }` 이고, `rawBridges` 는 찾기 결과의 `batches[].periods[]` 전부 (화면에 접혀 안 보이는 것 포함) 를 순서대로 `{ personId, period, scope, periodStart }` 로 옮긴 배열이다. `modelId` · `useInputDifficultyRouting` 은 보내지 않는다 (server-side default, ADR-0048).
- [ ] 성공 표시: "평가 {evaluatedCount}개 · 이미 있음 {skippedCount}개 · 실패 {failedCount}개 (만든 평가 {totalEvaluatedRecords}건)" 류 요약을 `role="status"` 로 보여 준다. `failedCount > 0` 이면 일부 구간이 실패했다는 안내 한 줄을 더한다. 성공 뒤에는 같은 찾기 결과로 run 버튼을 다시 보이지 않는다 (다시 하려면 다시 찾기).
- [ ] 실패 표시 (run 전용 문구 함수, plan 문구 함수와 분리하거나 인자로 구분): 400 은 서버 `message` 가 있으면 그것을, 없으면 입력 확인 문구를, 403 은 "Admin 권한이 필요합니다" 류를, 503 은 "LLM provider 설정이 필요합니다" 류 (서버 `message` 가 있으면 그것) 를, 그 밖 (500 · network reject) 은 일반 실패 문구를 `role="alert"` 로 보여 준다. throw 로 화면이 깨지지 않는다.
- [ ] 진행 중에는 찾기 · 시작 버튼이 모두 비활성이고, 진행 중 재클릭으로 두 번째 run POST 가 나가지 않는다 (`inFlight` 패턴).
- [ ] 인원 선택이나 입력 (기간 종류 · 날짜) 이 바뀌면 찾기 결과 · 확인 단계 · run 결과 · 오류가 모두 지워진다. run 응답 전에 인원이 바뀌거나 입력이 바뀌면 늦게 온 응답이 화면을 덮지 않는다 (generation 패턴).
- [ ] 파일 맨 위 주석의 "run 버튼은 후속 slice." 를 현재 동작에 맞게 고친다.

테스트 (R-112, colocated `web/src/views/UnevaluatedFillSection.test.tsx`)
- [ ] happy-path: 찾기 → 시작 버튼 → 확인 단계 → "시작" 순서로 run POST 가 정확한 path · method · body 로 한 번 나가고 요약이 보인다. 새로 export 하거나 props 가 늘어난 표시 symbol 과 컨테이너 각각 1+.
- [ ] error path: run 의 400 (서버 message 있음 / 없음) · 403 · 503 · 그 밖의 실패 (500 · network reject) 를 각각 1+ test 로 확인한다.
- [ ] 분기: `failedCount > 0` 안내 표시 / 미표시, 10 개 초과 찾기 결과에서 접힌 구간까지 `rawBridges` 에 모두 들어가는 것, 성공 뒤 run 버튼이 다시 안 보이는 것을 각각 1+ test 로 확인한다.
- [ ] negative: `totalGapCount === 0` 일 때 run 버튼 없음, 찾기 전 run 버튼 없음, "취소" 시 POST 0 회, 진행 중 재클릭 시 두 번째 POST 없음, run 응답 전 `personId` 변경 시 이전 응답 미표시, run 응답 전 입력 변경 시 이전 응답 미표시. 예외 분기마다 1+.
- [ ] 기존 T-2110 test 가 모두 그대로 통과한다 (찾기 동작 회귀 없음).
- [ ] `pnpm --filter web test` · `pnpm --filter web build` 와 `pnpm lint && pnpm build && pnpm test` 가 통과한다.
- [ ] `pnpm test:cov` 가 통과한다 (line ≥ 80% / function ≥ 80%).

## Out of Scope

- 서버 변경 (`src/`) 전부. run 의 `outcomes[]` 좌표별 상세 목록 표시 (요약 카운트만 보인다).
- `modelId` 선택 UI · `useInputDifficultyRouting` 토글.
- 여러 인원 · 그룹 단위 run. 본 slice 는 찾기 결과 (선택한 1 명) 만 보낸다.
- `web/src/views/AdminView.tsx` 변경 (mount 는 T-2110 에서 끝났다), `web/src/api/` 아래 새 client 모듈 신설.
- run 뒤 `LastEvaluationRunSection` 자동 새로고침 연동.
- `docs/` 갱신 (`docs/architecture/frontend-api-contract.md` 의 unevaluated-fill plan · run 소비 행) — 본 slice 머지 후 별도 `direct` task.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- (planner 예정) 본 slice 머지 후 `docs/architecture/frontend-api-contract.md` 에 unevaluated-fill plan · run 의 web 소비처 (`web/src/views/UnevaluatedFillSection.tsx`) 를 반영하는 `direct` task.
