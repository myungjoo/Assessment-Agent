---
id: T-2099
title: 관리 화면에 마지막 평가 실행 결과와 저장되지 않은 좌표를 표시한다
phase: P7
status: PENDING
commitMode: pr
coversReq: [REQ-008, REQ-040]
estimatedDiff: 285
estimatedFiles: 4
created: 2026-12-12
independentStream: last-evaluation-run-web
dependsOn: []
touchesFiles: [web/src/views/LastEvaluationRunSection.tsx, web/src/views/LastEvaluationRunSection.test.tsx, web/src/api/runStatus.ts, web/src/views/AdminView.tsx]
plannerNote: P7 · T-2053 Follow-up (불완전 좌표 web 표시) — 서버가 이미 주는 lastEvaluationRun 의 화면 소비처가 0 이다
---

# T-2099 — 관리 화면에 마지막 평가 실행 결과와 저장되지 않은 좌표를 표시한다

## Why

자동 평가와 미평가 fill-run 은 수집이 불완전한 좌표를 저장하지 않는다 (T-2052 · T-2055). 운영자가 로그 없이 이를 알 수 있도록 `GET /api/run-status` 가 `lastEvaluationRun` 을 돌려준다 (ADR-0060 §Decision 6, T-2054 · T-2057). 그런데 화면에서 이 값을 쓰는 곳이 없다. Admin 이 수동 trigger (README `73 행`) 를 눌러도 시작 안내만 보이고, 권한 부족 같은 수집 실패 (README `20 행`) 로 평가가 빠졌는지는 API 를 직접 호출해야 안다. T-2053 §Follow-ups 가 이 화면 표시를 담당 미정으로 남겼다.

issue-still-relevant 확인: main `d1c853cd` 에서 `web/src` 의 `lastEvaluationRun` 사용이 0 건이고, `web/src/api/runStatus.ts` 의 `RunStatusSnapshotView` 에도 필드가 없다. 서버 쪽은 `src/run-status/run-status.service.ts` 에 모두 있다. 오너 PR #1642 (Dashboard 통계) 의 변경 파일과 겹치지 않는다.

조회 · 표시 · 배선이 한 PR 에 들어가므로 소비처 동반 의무 (CLAUDE.md §3) 를 충족한다. 추정은 base 190 × 1.5 = 285 LOC, 4 파일로 cap 안이다.

## 설계 (implementer 가 따른다)

- `web/src/api/runStatus.ts`: 서버 `IncompleteCoordinate` · `EvaluationRunSummary` 와 1:1 인 view 타입을 추가하고 `RunStatusSnapshotView` 에 `lastEvaluationRun: EvaluationRunSummaryView | null` 을 더한다. 타입만 바꾼다. `fetchRunStatus` · `isRunActive` 동작은 그대로다.
- `web/src/views/LastEvaluationRunSection.tsx` (신설) 에 둘을 둔다.
  - 순수 표시 컴포넌트 `LastEvaluationRunView` — props 는 `run` · `loading` · `error` · `onReload`. fetch 를 모른다 (ADR-0041 Decision 1).
  - default export 컨테이너 `LastEvaluationRunSection` — `useApiResource<RunStatusSnapshotView>(RUN_STATUS_PATH)` 로 조회해 위 컴포넌트에 넘긴다. `fetchRunStatus()` 는 실패를 `false` 로 흡수하므로 쓰지 않는다 (이 화면은 실패를 보여야 한다).
- 표시 규칙:
  - loading 이면 조회 중 문구, error 면 오류 문구. 값이 없으면 "서버가 시작된 뒤 끝난 평가 실행이 없습니다" 류 문구를 쓴다. 값은 서버를 재시작하면 사라지므로 "평가한 적 없음" 으로 쓰지 않는다.
  - 값이 있으면 실행 종류, 끝난 시각, 평가 · 건너뜀 · 실패 건수를 보인다. `tick` 은 예약 실행과 수동 실행을 모두 뜻하고, `fill-run` 은 미평가 일괄 평가다.
  - `incompleteCount > 0` 이면 저장하지 않은 좌표 수와 인원 수, 좌표 목록 (`period` · `scope` · 시작일) 을 보인다. 이 건수는 건너뜀에 포함된 값이라고 밝힌다. 목록은 인원을 합쳐 중복 제거한 것이고 최대 50 개라 목록 길이가 `incompleteCount` 와 다른 것이 정상이다. 둘을 빼서 "외 N 개" 를 만들지 않고, 목록 제목에 "최대 50 개" 를 적는다.
  - `failedCount > 0` 이면 저장되지 않은 좌표가 더 있을 수 있다고 알린다 (ADR-0060 §Decision 6 건수 정의).
- 시각은 `Asia/Seoul` 로 고정해 표시한다. 일 · 주 · 월 경계가 KST 라 `periodStart` 는 UTC 로 전날 15:00 이다. 문자열 앞 10 자를 자르면 하루 어긋난다. `Intl.DateTimeFormat` 에 `timeZone: 'Asia/Seoul'` 을 주고 새 dependency 는 쓰지 않는다. 파싱할 수 없는 값은 받은 문자열을 그대로 보이고 throw 하지 않는다.
- `다시 조회` 버튼은 `useApiResource` 의 `reload` 를 부른다. 조회 중에는 비활성이다. 자동 polling 은 넣지 않는다.
- `web/src/views/AdminView.tsx`: import 와 `<SchedulePanel … />` 바로 뒤 `<LastEvaluationRunSection />` 만 더한다. 그 자리는 이미 `isAdmin` 분기 안이다. 지금 1,989 행이므로 PLAN 의 목표선 2,000 행을 넘기지 않는다.
- 기존 `AdminView*.test.tsx` 는 `useApiResource` 를 mock 하면서 모르는 path 에 `data: []` 를 주고 `reload` 를 빼놓는다. `lastEvaluationRun` 이 `undefined` 여도 값 없음으로 처리하면 안전하다. 전체 HTML 의 `<ul>` 개수를 세는 기존 test 가 있으므로 값 없음 상태에서는 `<ul>` · `role="status"` · `role="alert"` 를 렌더하지 않는다. 기존 test 를 고쳐서 맞추지 않는다.

## Required Reading

- `docs/decisions/ADR-0060-evaluation-run-status-endpoint.md` §Decision 6
- `src/run-status/run-status.service.ts` `23 ~ 70 행` (응답 타입 정본)
- `web/src/api/runStatus.ts`
- `web/src/api/useApiResource.ts` (`ApiResourceHandle` · `reload`)
- `web/src/views/AdminView.tsx` `1074 행` 부근 (`isAdmin` 분기) · `1287 ~ 1303 행` (SchedulePanel 배선)
- `web/src/views/AdminView.test.tsx` `155 ~ 235 행` (path 별 응답 mock 방식)
- `web/src/components/SchedulePanel.tsx` (패널 표시 관례)

## Acceptance Criteria

새 test 는 모두 colocated spec `web/src/views/LastEvaluationRunSection.test.tsx` 에 둔다. 기존 관례대로 `renderToStaticMarkup` 을 쓰고 새 test dependency 는 도입하지 않는다.

- [ ] happy-path (표시): 불완전 좌표가 있는 실행을 넘기면 실행 종류 · 끝난 시각 · 세 건수 · 불완전 좌표 수 · 인원 수 · 좌표 목록이 보인다.
- [ ] happy-path (컨테이너): `useApiResource` 를 `/api/run-status` 로 호출해 응답의 `lastEvaluationRun` 을 표시하고, `다시 조회` 버튼의 `onClick` 을 부르면 `reload` 가 1 회 호출된다.
- [ ] 배선: Admin 으로 `AdminView` 를 렌더하면 이 영역이 보이고 `/api/run-status` 를 조회한다. User 등급이면 둘 다 없다.
- [ ] error path: 조회 실패면 오류 문구와 `다시 조회` 버튼이 보이고 건수는 보이지 않는다.
- [ ] branch: loading (버튼 비활성) · 값 `null` · `source` 두 값 · `incompleteCount` 0 과 1 이상 · `failedCount` 0 과 1 이상을 각각 확인한다.
- [ ] KST: `periodStart` `2026-12-10T15:00:00.000Z` 가 12 월 11 일로 보인다 (표기 형식은 자유).
- [ ] negative: 응답이 배열 `[]` 이거나 `lastEvaluationRun` 이 `undefined` 여도 throw 없이 값 없음 문구를 보인다. 파싱할 수 없는 시각은 원문을 그대로 보인다. 모두 0 건인 실행 (활성 인원 0) 은 값 없음이 아니라 0 건으로 보인다.
- [ ] 기존 `web` test 는 수정 없이 통과한다. `pnpm --filter web test` · `pnpm --filter web build` 통과.
- [ ] 루트 `pnpm lint && pnpm build && pnpm test` 와 `pnpm test:cov` 통과 (line ≥ 80% / function ≥ 80%).
- [ ] 변경은 `touchesFiles` 4 개와 300 LOC 이내이고 `AdminView.tsx` 는 2,000 행 이하다.

## Out of Scope

- 서버 변경 (`src/` 전체). 응답 필드 · RBAC · 기록 시점은 그대로 쓴다.
- 인원 이름 · id 표시. ADR-0060 §Decision 6 이 응답에서 뺐다.
- 자동 polling, 수동 trigger 완료 감지, 이 영역에서 바로 재평가를 실행하는 버튼.
- `AppShell` 배너와 `fetchRunStatus` 동작 변경. Dashboard 화면 (오너 PR #1642 진행 중).
- `useAdminSchedule` 반환 표면 변경, CSS 추가.
- `docs/architecture/frontend-api-contract.md` 갱신 (docs 라 `direct` 로 따로 간다), REQ 재판정.

## Suggested Sub-agents

`implementer → tester`

## Follow-ups

- (planner) 머지 후 `direct` task 후보: `docs/architecture/frontend-api-contract.md` `87 행` 부근에 `lastEvaluationRun` 의 화면 소비처 한 행을 더한다.
