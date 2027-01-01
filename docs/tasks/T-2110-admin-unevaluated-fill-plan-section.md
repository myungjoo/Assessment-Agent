---
id: T-2110
title: 관리 화면에서 선택한 인원의 평가 안 된 구간을 찾아 보여 준다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-037]
estimatedDiff: 275
estimatedFiles: 3
created: 2027-01-01
independentStream: admin-unevaluated-fill-web
dependsOn: []
touchesFiles: [web/src/views/UnevaluatedFillSection.tsx, web/src/views/UnevaluatedFillSection.test.tsx, web/src/views/AdminView.tsx]
plannerNote: P7 · T-2109 Follow-up — unevaluated-fill plan·run 화면 소비처 0, 1/2 slice = 미평가 구간 찾기 (run 은 T-2111 예정)
---

# T-2110 — 관리 화면에서 선택한 인원의 평가 안 된 구간을 찾아 보여 준다

## Why

README `64 행` 은 "평가 결과가 없는 부분은 일괄적으로 평가" 하라고 한다 (REQ-037). 서버에는 두 단계 경로가 이미 있다. `POST /api/assessment-evaluation/unevaluated-fill-plan` 이 평가 안 된 구간을 찾고, `POST /api/assessment-evaluation/unevaluated-fill-run` 이 그 구간을 평가한다. 그런데 화면에서 둘 중 어느 쪽도 부르지 않아 Admin 이 이 기능을 쓸 수 없다. T-2109 Follow-ups 가 이 빈자리를 적었다.

issue-still-relevant 확인 (main `2cf965bc`):

- `git grep -i "unevaluated" origin/main -- web/src` 결과는 0 건이다. `fill-run` 은 `web/src/api/runStatus.ts` `48 행` 의 type literal 과 `web/src/views/LastEvaluationRunSection.tsx` `20 행` 의 라벨에만 나온다. 두 곳 모두 마지막 실행 기록을 표시할 뿐이고 plan · run 을 부르지 않는다.
- plan route 는 `src/assessment-evaluation/assessment-evaluation.controller.ts` 의 `@Post("unevaluated-fill-plan")` (Admin+, handler `planUnevaluatedFill`) 에 있다. 요청 DTO 는 `src/assessment-evaluation/dto/unevaluated-fill-plan-request.dto.ts` (`personIds` · `period` · `scope` · `rangeStart` · `rangeEnd`) 이고, 응답은 `src/assessment-evaluation/dto/unevaluated-fill-plan-response.mapper.ts` 의 `UnevaluatedFillPlanResponse` (`batches[].periods[]` · `totalGapCount` · `personCount`) 다.

**분할 근거 (CLAUDE.md §3 소비처 동반 의무의 수치 예외).** plan 과 run 을 한 section 에 한 번에 넣으면 section ~170 줄 + test ~220 줄 + AdminView mount ~5 줄로 약 395 줄이 되어 300 줄 cap 을 넘는다. 비교 기준은 같은 모양의 T-2107 로, 요청 1 개 section 인데 실측 123 + 171 줄 (약 300 줄) 이었다. 그래서 기능 단위로 나눈다. 본 task 는 찾기 (plan) 만 붙이고 화면에 mount 까지 한다. 소비처가 있는 완결된 slice 다. 찾은 구간을 평가하는 run 버튼은 같은 section 에 붙이는 후속 slice 로 한다 (Follow-ups).

## Required Reading

- `web/src/views/BackfillTriggerSection.tsx` — 같은 "선택한 인원" 입력 · generation 으로 늦은 응답 무시 · `ApiError` 분기 패턴 (T-2107). 이 모양을 따른다.
- `web/src/views/BackfillTriggerSection.test.tsx` — colocated test harness (hook 대체 · `request` mock · AdminView 렌더 확인). 같은 방식으로 쓴다.
- `web/src/api/evaluationPeriod.ts` — `EVALUATION_PERIOD_OPTIONS` (day/week/month 라벨) · `DEFAULT_EVALUATION_SCOPE` (`'aggregate'`) · `normalizePeriodStartInput` (`<input type="date">` 값 정규화, offset 산술 금지). 새 상수 · 정규화 함수를 만들지 말고 이것을 import 한다.
- `src/assessment-evaluation/dto/unevaluated-fill-plan-request.dto.ts` · `src/assessment-evaluation/dto/unevaluated-fill-plan-response.mapper.ts` — 요청 · 응답 모양.
- `src/assessment-evaluation/domain/evaluation-intended-period-coordinates.ts` `30~45 행` — 범위는 반열림 `[rangeStart, rangeEnd)` 다 (끝 날짜는 포함하지 않는다).
- `web/src/views/AdminView.tsx` `1340~1350 행` 근처 — `BackfillTriggerSection` mount 위치와 `selectedPersonId` · `personOptions`.

## Acceptance Criteria

기능
- [ ] `web/src/views/UnevaluatedFillSection.tsx` 를 새로 만든다. default export 컨테이너는 `personId: string` (빈 문자열이면 미선택) 과 선택 `personName?: string` 만 props 로 받는다. 표시 컴포넌트 (`UnevaluatedFillView` 류) 는 fetch 를 모르고 컨테이너가 요청 · 상태를 가진다 (ADR-0041 Decision 1).
- [ ] 입력은 세 개다. 기간 종류 `<select>` (`EVALUATION_PERIOD_OPTIONS`, 기본 `week`), 시작 날짜 · 끝 날짜 `<input type="date">` 두 개. 끝 날짜는 포함하지 않는다는 점 (`[시작, 끝)`) 을 안내 문구 한 줄로 적는다.
- [ ] "평가 안 된 구간 찾기" 버튼을 누르면 `request<UnevaluatedFillPlanResponse 모양>('/api/assessment-evaluation/unevaluated-fill-plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(...) })` 를 한 번 보낸다 (`web/src/views/adminScheduleRunners.ts` `330~333 행` 의 관례). JSON body 는 정확히 `{ personIds: [personId], period, scope: DEFAULT_EVALUATION_SCOPE, rangeStart, rangeEnd }` 이고, 두 날짜는 `normalizePeriodStartInput` 을 거친 문자열을 그대로 쓴다.
- [ ] 결과 표시: `totalGapCount > 0` 이면 "평가 안 된 구간 {totalGapCount}개" 안내와 구간 시작 시각 목록 (`batches[].periods[].periodStart`) 을 보여 준다. 목록이 길면 앞 10 개만 보이고 "외 N 개" 를 붙인다. `totalGapCount === 0` 이면 "이 기간에는 평가 안 된 구간이 없습니다" 류 안내를 보여 준다.
- [ ] 실패 표시: `ApiError` 의 `status` 가 400 이면 입력을 확인하라는 문구를 (서버 `message` 가 있으면 그것을), 403 이면 "Admin 권한이 필요합니다" 류를, 그 밖의 실패 (500 · network reject) 는 일반 실패 문구를 보여 준다. throw 로 화면이 깨지지 않는다.
- [ ] 버튼 비활성 조건: `personId === ''`, 두 날짜 중 하나라도 `normalizePeriodStartInput` 이 `null`, 시작 날짜 ≥ 끝 날짜, 요청 진행 중. 진행 중 재클릭으로 두 번째 POST 가 나가지 않는다.
- [ ] 인원 선택이나 입력 (기간 종류 · 날짜) 이 바뀌면 이전 결과 · 오류가 지워진다. 응답 전에 인원이 바뀌거나 unmount 되면 늦게 온 응답이 화면을 덮지 않는다 (T-2107 의 generation 패턴).
- [ ] `web/src/views/AdminView.tsx` 에서 `BackfillTriggerSection` 바로 뒤에 `<UnevaluatedFillSection personId={selectedPersonId} personName={...} />` 를 mount 한다. 같은 "재평가 인원 선택" `<select>` 를 같이 쓴다는 점을 mount 주석 한 줄로 적는다.

테스트 (R-112, colocated `web/src/views/UnevaluatedFillSection.test.tsx`)
- [ ] happy-path: 버튼을 누르면 POST 가 정확한 path · method · body 로 한 번 나가고 `totalGapCount > 0` 안내와 구간 목록이 보인다. 컨테이너 symbol 과 export 한 표시 symbol 마다 1+.
- [ ] error path: 400 (서버 message 있음 / 없음) · 403 · 그 밖의 실패 (500 · network reject) 를 각각 1+ test 로 확인한다.
- [ ] 분기: `totalGapCount === 0` 안내, 10 개 초과 목록의 "외 N 개" 접기, 기간 종류 선택값이 body `period` 로 나가는 것을 각각 1+ test 로 확인한다.
- [ ] negative: 인원 미선택 · 잘못된 날짜 (예: `2026-02-30`, 빈 값) · 시작 ≥ 끝 일 때 버튼 비활성과 POST 0 회, 진행 중 재클릭 시 두 번째 POST 없음, 응답 전 `personId` 변경 시 이전 응답 미표시, 입력 변경 시 이전 결과 지워짐. 예외 분기마다 1+.
- [ ] AdminView 렌더 결과에 본 section 제목이 들어 있음을 1+ test 로 확인한다.
- [ ] `pnpm --filter web test` · `pnpm --filter web build` 와 `pnpm lint && pnpm build && pnpm test` 가 통과한다.
- [ ] `pnpm test:cov` 가 통과한다 (line ≥ 80% / function ≥ 80%).

## Out of Scope

- 찾은 구간을 평가하는 run 버튼 (`POST /api/assessment-evaluation/unevaluated-fill-run`) — 후속 slice (Follow-ups).
- 서버 변경 (`src/`) 전부. plan 응답에 아직 끝나지 않은 오늘 · 이번 주 구간이 섞이는지 (README `61 행`) 는 서버 planner 의 책임이다. 확인이 필요하면 Follow-ups 에 적는다.
- 여러 인원 · 그룹 단위 찾기 (`personIds` 에 2 명 이상). 본 slice 는 선택한 1 명만 보낸다.
- `scope` 선택 UI (`commit` / `document`). 기본 `aggregate` 고정이다.
- `web/src/api/` 아래 새 client 모듈 · 새 정규화 helper 신설, `evaluationPeriod.ts` 수정.
- `docs/` 갱신 (`frontend-api-contract.md` §3.3 행 등) — run slice 머지 후 별도 `direct` task.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- (planner 예정) 같은 section 에 "찾은 구간 평가 시작" 버튼을 붙이는 slice — 확인 단계 뒤 `POST /api/assessment-evaluation/unevaluated-fill-run` 에 `{ rawBridges: batches[].periods[] 의 { personId, period, scope, periodStart } }` 를 보내고, 응답 `UnevaluatedFillRunResult` (`evaluatedCount` · `skippedCount` · `failedCount` · `totalEvaluatedRecords`) 를 표시한다. 503 (LLM provider 미설정) 분기를 포함한다. 파일은 `web/src/views/UnevaluatedFillSection.tsx` · `web/src/views/UnevaluatedFillSection.test.tsx`.
