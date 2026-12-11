// AdminView 의 스케줄 apply 축 러너 · 안내 문구 파생 helper(T-0885)를 담는 모듈 — T-1869 순수
// 추출. AdminView.tsx 가 4,688 줄로 남아있는 god component 부채(PLAN 183 행)를 갚는 여덟째
// 실분할이며, 본 모듈의 심볼은 AdminView 에서 **본문 한 줄도 바꾸지 않고** 옮겨온 것이다
// (동작 · 계약 · spec 무변경 — 선언 앞 export 키워드만 붙였다). 각 선언 위의 주석 블록은 그 러너가
// 막는 결함의 가드 근거 정본이라 함께 옮겼다. 배치를 web/src/views/ 아래로 잡은 이유는 이동 블록이
// 발사 primitive(request)와 상태 setter 를 전부 deps 로 주입받아 외부 값 import 가 0 이고 타입
// import 하나(RequestOptions)만 남기 때문이다. JSX 가 없으므로 확장자는 .ts 다.
//
// 경계를 apply 축으로 좁힌 이유 — 스케줄 축 심볼은 AdminView **소스 텍스트를 읽어 단언하는**
// drift-guard spec 4 개(schedule-apply · schedule-trigger · schedules-list · recent-deletion)에
// 묶여 있어, 옮긴 심볼마다 그 spec 의 읽기 대상 파일이 따라 바뀐다. 7 심볼을 한 slice 로 옮기면
// 고칠 spec 이 4 개라 파일 7 개가 되어 파일 cap(≤ 5)을 넘긴다(cap 은 LOC 만 면제되고 파일 수는
// 예외가 없다 — .claude/agents/planner.md § Estimate model). apply 축만 옮기면 고칠 spec 이 2 개라
// 총 5 파일로 cap 안에 들어온다. 잔여 심볼(runTrigger · 재평가 축)은 후속 slice 로 넘긴다.
//
// AdminView 와의 방향: AdminView → 본 모듈(값 의존) 의 **단방향** import 만 만든다. 본 모듈은
// AdminView 를 import 하지 않는다(역방향이 필요해지면 이동 범위를 잘못 잡았다는 신호 — 범위를
// 넓히지 말고 Follow-ups 로 남긴다). AdminView 파일 끝 export 목록은 임포트한 값 2 개
// (runApply · deriveScheduleMessage)를 그대로 re-export 하고, deps 타입 ScheduleMutationDeps 도
// 이동 전부터 `export type {` 표면이었으므로 그대로 re-export 한다(공개 표면 무변경). 이동 전
// export 가 아니던 상수 6 개는 AdminView 에서 새로 export 하지 않는다. 덕분에 기존 spec
// (AdminView.test.tsx 의 deriveScheduleMessage describe 군 · AdminView.schedule-apply-contract
// .test.ts 의 runApply · ScheduleMutationDeps import)의 `from './AdminView'` 가 import 경로 수정
// 없이 그대로 산다.
//
// 이동 범위 보정 — 러너가 직접 참조하는 모듈 상수 6 개도 본문 무변경으로 함께 옮겼다
// (SCHEDULES_PATH · DEFAULT_SCHEDULE_NAME · APPLY_DONE_TEXT · SCHEDULE_LOADING_TEXT ·
// NO_SCHEDULE_TEXT · SCHEDULE_LIST_PREFIX). AdminView 에 남겨두면 본 모듈 → AdminView 역방향
// import 가 생겨 위 단방향 규약을 깨뜨리기 때문이다(GROUPS_PATH 를 옮긴 T-1854 · PERSONS_PATH 를
// 옮긴 T-1856 · LLM_PROVIDERS_PATH 를 옮긴 T-1857 선례 동형).
//
// 스케줄 축 마감(T-1870) — T-1869 이 후속 slice 로 넘겼던 잔여 심볼을 본 모듈로 마저 옮겼다:
// trigger 상수 2 개(SCHEDULE_TRIGGER_PATH · TRIGGER_DONE_TEXT) · runTrigger ·
// buildRecentDeletionPath · ReEvaluationDeps · runReEvaluate 6 선언이며, 역시 본문 한 줄도 바꾸지
// 않고 선언 앞 export 키워드만 붙였다(주석 블록도 가드 근거 정본이라 함께 이동). 이로써 스케줄 ·
// 재평가 축 정본이 전부 본 모듈 1 곳에 모여 AdminView 재선언은 0 이 된다. 소비처 handleTrigger ·
// handleReevalTrigger 는 같은 PR 에서 본 모듈 import 로 배선을 갈아끼웠고, AdminView 파일 끝
// export 배럴이 runTrigger · buildRecentDeletionPath · runReEvaluate 값과 ReEvaluationDeps 타입을
// 그대로 re-export 하므로 기존 spec(AdminView.test.tsx 의 `from './AdminView'` import)은 한 줄도
// 바뀌지 않는다(공개 표면 무변경).

import type { RequestOptions } from '../api/apiClient';
import type { RecentRefreshResult } from '../components/ReEvaluationTriggerPanel';

// 스케줄 조회/upsert path — 고정 endpoint(GET/PUT /api/schedules, ADR-0042 Admin+). GET 은
// 등록된 schedule name string[] 을 반환하고, PUT 은 `{ name, cronExpression }` body 로 이름
// 붙은 cron 주기를 등록/교체한다(T-0885). Admin+ 라 User 등급은 403 — 그 403 은 error props
// 로 안전 표시(throw 없음). personId 같은 필수 query 가 없어 무조건 조회한다.
export const SCHEDULES_PATH = '/api/schedules';

// PUT body 에 공급할 단일 default schedule name 상수(T-0885). SchedulePanel 은 cronExpression
// 만 노출하고 name 은 노출하지 않으므로, 본 컨테이너가 단일 default name 1 개를 upsert 대상으로
// 고정한다(다중-named schedule 관리 UI 는 Out of Scope / Follow-up).
export const DEFAULT_SCHEDULE_NAME = 'daily-evaluation';

// apply(PUT) 성공 시 SchedulePanel 의 message props 로 내려보낼 사람-친화 완료 안내.
export const APPLY_DONE_TEXT = '스케줄 주기를 적용했습니다';

// 스케줄 목록 조회(GET) 진행 중 표시할 안내 문구 — busy(적용/실행 in-flight)가 아닌 정상
// 상태에서 message props 로 내려보낸다(초기 loading 안전 표시 — crash 없이).
export const SCHEDULE_LOADING_TEXT = '스케줄 정보를 불러오는 중…';

// 등록된 스케줄이 0 건일 때 표시할 빈 상태 안내 문구(GET 이 빈 배열 반환 — seed 전 정상).
export const NO_SCHEDULE_TEXT = '등록된 스케줄이 없습니다';

// 등록 스케줄 목록을 message 로 요약할 때 붙일 접두 문구(예: "등록된 스케줄: daily-evaluation").
export const SCHEDULE_LIST_PREFIX = '등록된 스케줄: ';

// SchedulePanel 의 apply(PUT)·manual trigger(POST) mutation + state-전이 로직에 주입하는 deps
// (T-0885 — ④c runAssign / ④e runImport 의 *Deps 주입 convention 차용. jsdom/렌더러 없이
// mutation 본체를 직접 검증한다). apply·trigger 는 SchedulePanel 의 단일 busy 슬롯을 공유하므로
// (패널이 busy=true 면 두 컨트롤 모두 억제) 하나의 busy 플래그·error·message setter 를 공유한다.
export interface ScheduleMutationDeps {
  // mutation 발사 primitive — apiClient.request 를 주입한다(테스트는 mock 주입).
  request: (path: string, options: RequestOptions) => Promise<unknown>;
  // ApiError 등 throw 표면 → 사람-친화 문구 파생(toErrorMessage 주입).
  describeError: (e: unknown) => string;
  // 현재 apply/trigger in-flight 여부 — true 면 미발사(동시 재호출·이중 발사 가드).
  busy: boolean;
  setBusy: (next: boolean) => void;
  setError: (next: string | undefined) => void;
  setMessage: (next: string | undefined) => void;
}

// onApply 의 PUT /api/schedules + state-전이 로직을 캡슐화한 순수 async 러너(T-0885 — runImport
// 캡슐화 패턴 차용). 컨테이너의 handleApply 는 이 러너에 현재 cron 입력값과 in-flight 여부(busy)·
// 상태 setter 를 주입해 호출만 한다. 동작:
//  - 빈/falsy cronExpression → 미발사(빈 값으로 apply 시 잘못된 body·400 회피 — 발사 억제 택1).
//  - busy(이전 apply/trigger 미완) → 미발사(이중 PUT·state 경합 차단 — runImport importing 가드 동형).
//  - 발사 시 진행 on + 이전 error·message 비움 → PUT `{ name: <default 상수>, cronExpression }` →
//    성공(완료 message 설정) / 실패(error 문구 표면화 — throw 없이) → 진행 off(공통).
export async function runApply(
  cronExpression: string,
  deps: ScheduleMutationDeps,
): Promise<void> {
  // 비정상 호출 가드 — 빈/falsy cron 식은 PUT 미발사(잘못된 body 회피 — 발사 억제 구현 택1).
  if (!cronExpression) {
    return;
  }
  // 동시 재호출 가드 — 이전 apply/trigger 미완 중이면 미발사(이중 PUT·state 경합 차단).
  if (deps.busy) {
    return;
  }
  deps.setBusy(true);
  // 재발화 시작 시 직전 error·message 를 비운다(실패 후 재시도 시 직전 error 정리 + 직전 완료
  // 안내 정리 — 새 apply 의 진행 표시만 남도록, runImport 의 시작 정리 동형).
  deps.setError(undefined);
  deps.setMessage(undefined);
  try {
    // PUT /api/schedules — 단일 default schedule name + 현재 cron 입력값을 body 로 전송. name 은
    // SchedulePanel 이 노출하지 않으므로 컨테이너가 default 상수를 공급한다(다중-named 관리는 후속).
    await deps.request(SCHEDULES_PATH, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: DEFAULT_SCHEDULE_NAME,
        cronExpression,
      }),
    });
    // 성공 — 사람-친화 완료 안내를 message 로 표면화(SchedulePanel 의 정상 message 분기).
    deps.setMessage(APPLY_DONE_TEXT);
  } catch (e) {
    // 실패 — 사람-친화 문구를 error props 로 안전 표시(throw 없이). 403 Admin+ 미만 / 400 유효하지
    // 않은 cron 식·빈 name / 404 / 비-2xx / 네트워크 0 모두 ApiError.status → toErrorMessage 파생.
    deps.setError(deps.describeError(e));
  } finally {
    deps.setBusy(false);
  }
}

// 등록 schedule name 목록 → SchedulePanel 의 message props 로 내려보낼 안내 문구 파생(순수
// helper, T-0885). 사용자 조작 결과(mutationMessage: apply/trigger 완료 안내)가 있으면 그것을
// 우선하고(최신 피드백), 없으면 GET 상태를 파생한다: loading 중이면 로딩 안내, 등록 0 건이면
// 빈 상태 안내, 1+ 건이면 이름 목록 요약("등록된 스케줄: a, b"). 비배열/undefined 입력도 빈
// 배열로 간주해 throw 없이 빈 상태 안내를 낸다(안전 처리).
export function deriveScheduleMessage(
  names: string[] | undefined,
  loading: boolean,
  mutationMessage: string | undefined,
): string {
  if (mutationMessage) {
    return mutationMessage;
  }
  if (loading) {
    return SCHEDULE_LOADING_TEXT;
  }
  if (!Array.isArray(names) || names.length === 0) {
    return NO_SCHEDULE_TEXT;
  }
  return `${SCHEDULE_LIST_PREFIX}${names.join(', ')}`;
}

// manual trigger path — 고정 endpoint(POST /api/schedules/trigger, ADR-0042 Admin+, 202
// Accepted, body 없음). cron 주기와 무관하게 즉시 1회 평가를 발화하는 수동 trigger(R-73).
export const SCHEDULE_TRIGGER_PATH = '/api/schedules/trigger';
// manual trigger(POST) 성공 시 message props 로 내려보낼 사람-친화 완료 안내.
export const TRIGGER_DONE_TEXT = '수동 실행을 시작했습니다';

// onManualTrigger 의 POST /api/schedules/trigger + state-전이 로직을 캡슐화한 순수 async 러너
// (T-0885 — runApply 동형, body 없는 202 Accepted fire-and-forget). 컨테이너의 handleTrigger 는
// 이 러너에 in-flight 여부(busy)·상태 setter 를 주입해 호출만 한다. 동작:
//  - busy(이전 apply/trigger 미완) → 미발사(이중 POST·state 경합 차단).
//  - 발사 시 진행 on + 이전 error·message 비움 → POST(body 없음) → 성공(완료 message 설정) /
//    실패(error 문구 표면화 — throw 없이) → 진행 off(공통).
export async function runTrigger(deps: ScheduleMutationDeps): Promise<void> {
  // 동시 재호출 가드 — 이전 apply/trigger 미완 중이면 미발사(이중 POST·state 경합 차단).
  if (deps.busy) {
    return;
  }
  deps.setBusy(true);
  deps.setError(undefined);
  deps.setMessage(undefined);
  try {
    // POST /api/schedules/trigger — body 없는 fire-and-forget(202 Accepted). 응답 body 를
    // 소비하지 않으므로 성공 사실만 확인한다(수동 실행 시작 안내).
    await deps.request(SCHEDULE_TRIGGER_PATH, { method: 'POST' });
    // 성공 — 사람-친화 완료 안내를 message 로 표면화.
    deps.setMessage(TRIGGER_DONE_TEXT);
  } catch (e) {
    // 실패 — 사람-친화 문구를 error props 로 안전 표시(throw 없이). 403 / 404 / 비-2xx / 네트워크 0 모두.
    deps.setError(deps.describeError(e));
  } finally {
    deps.setBusy(false);
  }
}

// 최근 N일 재수집 시작 · 상태 조회 공용 path (POST · GET, Admin+). personId 를 안전 인코딩한다.
export function buildRecentDeletionPath(personId: string): string {
  return `${SCHEDULES_PATH}/recent-deletion/${encodeURIComponent(personId)}`;
}

export const REFRESH_POLL_INTERVAL_MS = 3000;
// 연속 실패가 이 횟수에 이르면 조회를 포기한다. 실행 자체는 서버에서 계속될 수 있다.
export const REFRESH_POLL_MAX_FAILURES = 5;
// 서버 재시작 등으로 실행 중이 아닌데 결과도 없을 때의 안내.
export const REFRESH_RESULT_LOST_TEXT =
  '재수집 결과를 확인할 수 없습니다. 서버가 재시작되었을 수 있습니다. 교체되지 않은 기간의 이전 결과는 그대로입니다.';

// 조회를 포기했을 때의 안내. POST 실패와 달리 실행은 계속될 수 있다.
export const REFRESH_POLL_LOST_TEXT =
  '재수집 진행 상태를 확인하지 못했습니다. 실행은 서버에서 계속될 수 있으니 잠시 뒤 평가 결과를 확인해 주세요';

interface RecentRefreshStatus {
  running: boolean;
  result: RecentRefreshResult | null;
}

function isRefreshResult(value: unknown): value is RecentRefreshResult {
  const r = value as Partial<RecentRefreshResult> | null;
  return (
    typeof r?.deletedCount === 'number' &&
    typeof r.refreshedCount === 'number' &&
    typeof r.notRefreshedCount === 'number' &&
    typeof r.aborted === 'boolean'
  );
}

// 형태가 다른 응답을 "끝남" 으로 오인하지 않게 조회 실패로 돌린다.
function parseRefreshStatus(raw: unknown): RecentRefreshStatus {
  const status = raw as { running?: unknown; result?: unknown } | null;
  if (typeof status?.running !== 'boolean') {
    throw new Error('재수집 상태 응답 형식이 올바르지 않습니다');
  }
  if (status.result === null || status.result === undefined) {
    return { running: status.running, result: null };
  }
  if (!isRefreshResult(status.result)) {
    throw new Error('재수집 결과 응답 형식이 올바르지 않습니다');
  }
  return { running: status.running, result: status.result };
}

export interface ReEvaluationDeps {
  post: (path: string, options: RequestOptions) => Promise<unknown>;
  get: (path: string) => Promise<unknown>;
  wait: (ms: number) => Promise<void>;
  describeError: (e: unknown) => string;
  // 현재 재수집 in-flight 여부 — true 면 미발사(이중 발사 가드).
  submitting: boolean;
  setSubmitting: (next: boolean) => void;
  setError: (next: string | undefined) => void;
  setResult: (next: RecentRefreshResult | undefined) => void;
  // 화면이 이 실행의 결과를 더 받지 않는지(인원 변경 · unmount). true 면 조회를 멈추고 결과 · 오류를
  // 올리지 않는다. 필수 — 소비처가 빠뜨리면 컴파일이 실패해야 다른 인원의 결과가 남는 결함이 재발하지 않는다.
  isCancelled: () => boolean;
}

// 결과 다시 확인(T-2098)은 POST 를 하지 않으므로 post 를 받지 않는다.
export type CheckRefreshDeps = Omit<ReEvaluationDeps, 'post'>;

// 다시 확인했는데 실행 중도 아니고 남은 결과도 없을 때의 안내.
export const REFRESH_CHECK_NONE_TEXT = '확인할 재수집 결과가 없습니다';

// 조회가 취소로 끝났음을 결과 없음(null)과 구분하는 표지.
const POLL_CANCELLED = Symbol('poll-cancelled');

// 실행이 끝날 때까지 상태를 조회한다. 실행 시간은 좌표 수에 비례해 상한을 두지 않고, 연속 조회 실패만 포기 조건이다.
// 매 대기 · 매 조회 직후 취소를 확인해 취소됐으면 더 조회하지 않는다(서버 실행은 계속된다).
async function pollRefreshResult(
  path: string,
  deps: CheckRefreshDeps,
): Promise<RecentRefreshResult | null | typeof POLL_CANCELLED> {
  let failures = 0;
  for (;;) {
    await deps.wait(REFRESH_POLL_INTERVAL_MS);
    if (deps.isCancelled()) {
      return POLL_CANCELLED;
    }
    try {
      const raw = await deps.get(path);
      if (deps.isCancelled()) {
        return POLL_CANCELLED;
      }
      const status = parseRefreshStatus(raw);
      failures = 0;
      if (!status.running) {
        return status.result;
      }
    } catch (e) {
      // 조회 실패 뒤 취소됐으면 실패를 누적하지 않고 멈춘다(포기 문구를 올리지 않는다).
      if (deps.isCancelled()) {
        return POLL_CANCELLED;
      }
      failures += 1;
      if (failures >= REFRESH_POLL_MAX_FAILURES) {
        throw e;
      }
    }
  }
}

// 조회를 재개해 끝난 결과를 올린다(두 러너 공용). 취소됐으면 아무것도 올리지 않는다. 진행 해제는 호출부가 맡는다.
async function resumeRefreshPoll(path: string, deps: CheckRefreshDeps): Promise<void> {
  try {
    const result = await pollRefreshResult(path, deps);
    if (result === POLL_CANCELLED) {
      return;
    }
    if (result === null) {
      deps.setError(REFRESH_RESULT_LOST_TEXT);
    } else {
      deps.setResult(result);
    }
  } catch (e) {
    deps.setError(`${REFRESH_POLL_LOST_TEXT} (${deps.describeError(e)})`);
  }
}

/**
 * 재수집을 시작하고 끝날 때까지 기다려 실제 결과를 표면화한다. 삭제 대상은 서버가 찾으므로 본문은 days 뿐이다.
 * 인원 미선택 · 진행 중이면 발사하지 않는다. 실패는 throw 없이 error 로 표면화한다.
 */
export async function runReEvaluate(
  personId: string,
  days: number,
  deps: ReEvaluationDeps,
): Promise<void> {
  if (!personId) {
    return;
  }
  if (deps.submitting) {
    return;
  }
  deps.setSubmitting(true);
  deps.setError(undefined);
  deps.setResult(undefined);
  const path = buildRecentDeletionPath(personId);
  try {
    await deps.post(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    });
  } catch (e) {
    deps.setError(deps.describeError(e));
    deps.setSubmitting(false);
    return;
  }
  try {
    if (deps.isCancelled()) {
      return;
    }
    await resumeRefreshPoll(path, deps);
  } finally {
    deps.setSubmitting(false);
  }
}

// 재수집을 다시 시작하지 않고 마지막 실행 상태를 조회해 결과를 다시 받는다(T-2098 — 조회 포기 뒤 경로). 실행 중이면
// 조회를 재개한다. 가드 · 취소 · 진행 해제는 runReEvaluate 와 같고, 첫 조회 실패는 재시도하지 않는다.
export async function runCheckRefreshResult(
  personId: string,
  deps: CheckRefreshDeps,
): Promise<void> {
  if (!personId) {
    return;
  }
  if (deps.submitting) {
    return;
  }
  deps.setSubmitting(true);
  deps.setError(undefined);
  deps.setResult(undefined);
  const path = buildRecentDeletionPath(personId);
  try {
    let status: RecentRefreshStatus;
    try {
      const raw = await deps.get(path);
      if (deps.isCancelled()) {
        return;
      }
      status = parseRefreshStatus(raw);
    } catch (e) {
      if (!deps.isCancelled()) {
        deps.setError(deps.describeError(e));
      }
      return;
    }
    if (status.running) {
      await resumeRefreshPoll(path, deps);
    } else if (status.result === null) {
      deps.setError(REFRESH_CHECK_NONE_TEXT);
    } else {
      deps.setResult(status.result);
    }
  } finally {
    deps.setSubmitting(false);
  }
}
