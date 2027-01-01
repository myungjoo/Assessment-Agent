// 평가 안 된 구간 찾기 영역 (T-2110, REQ-037 · README 64 행) — Admin 이 선택한 인원의 기간 안에서
// 평가 결과가 없는 구간을 POST /api/assessment-evaluation/unevaluated-fill-plan 으로 찾아 보여 준다.
// 표시는 fetch 를 모르고 컨테이너가 요청 · 상태를 가진다 (ADR-0041 Decision 1). run 버튼은 후속 slice.

import { useRef, useState } from 'react';
import { ApiError, request } from '../api/apiClient';
import {
  DEFAULT_EVALUATION_SCOPE, EVALUATION_PERIOD_OPTIONS, type EvaluationPeriodGranularity, isEvaluationPeriodGranularity, normalizePeriodStartInput,
} from '../api/evaluationPeriod';

const HEADING = '평가 안 된 구간 찾기';
const VISIBLE_GAP_LIMIT = 10; // 목록은 앞 10 개만 보이고 나머지는 "외 N개" 로 접는다.

// 서버 UnevaluatedFillPlanResponse (src/assessment-evaluation/dto/unevaluated-fill-plan-response.mapper.ts) 중 화면이 쓰는 부분.
type FillPlanView = { batches: { periods: { periodStart: string }[] }[]; totalGapCount: number };
type FillInputs = { period: EvaluationPeriodGranularity; rangeStart: string; rangeEnd: string };
type FillState = { phase: 'idle' | 'submitting'; result?: FillPlanView; error?: string };

// 400 은 입력 확인 문구 (서버 message 가 있으면 그것), 403 은 권한 문구, 그 밖은 일반 실패 문구다.
// Nest 예외 본문은 `{"message": ...}` JSON 이고 ValidationPipe 는 message 를 배열로 준다.
function describePlanError(e: unknown): string {
  if (!(e instanceof ApiError) || (e.status !== 400 && e.status !== 403)) {
    return '평가 안 된 구간을 찾지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  }
  if (e.status === 403) return 'Admin 권한이 필요합니다.';
  const message = (() => {
    try { return (JSON.parse(e.message) as { message?: unknown } | null)?.message; } catch { return undefined; }
  })();
  const text = Array.isArray(message) ? message.filter((m) => typeof m === 'string').join(' ') : message;
  return typeof text === 'string' && text !== '' ? text : '입력한 기간을 확인해 주세요.';
}

// disabled — 인원 미선택 · 날짜 무효 · 시작 ≥ 끝.
type UnevaluatedFillViewProps = { personName?: string; inputs: FillInputs; disabled: boolean; state: FillState;
  onInputChange: (next: Partial<FillInputs>) => void; onFind: () => void };

export function UnevaluatedFillView({ personName, inputs, disabled, state, onInputChange, onFind }: UnevaluatedFillViewProps) {
  const { phase, result, error } = state;
  const starts = result ? result.batches.flatMap((batch) => batch.periods.map((p) => p.periodStart)) : [];
  const hidden = starts.length - VISIBLE_GAP_LIMIT;
  return (
    <section aria-label={HEADING}>
      <h2>{HEADING}</h2>
      <p>선택한 인원의 기간 안에서 평가 결과가 없는 구간을 찾습니다. 끝 날짜는 포함하지 않습니다 ([시작, 끝)).</p>
      <select aria-label="기간 종류" value={inputs.period}
        onChange={(e) => isEvaluationPeriodGranularity(e.target.value) && onInputChange({ period: e.target.value })}>
        {EVALUATION_PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <input type="date" aria-label="시작 날짜" value={inputs.rangeStart} onChange={(e) => onInputChange({ rangeStart: e.target.value })} />
      <input type="date" aria-label="끝 날짜" value={inputs.rangeEnd} onChange={(e) => onInputChange({ rangeEnd: e.target.value })} />
      <button type="button" disabled={disabled || phase === 'submitting'} onClick={() => onFind()}>{HEADING}</button>
      {phase === 'submitting' ? <p role="status">평가 안 된 구간을 찾는 중입니다.</p> : null}
      {result && result.totalGapCount > 0 ? (
        <>
          <p role="status">{`${personName || '선택한 인원'}의 평가 안 된 구간 ${result.totalGapCount}개`}</p>
          <ul>{starts.slice(0, VISIBLE_GAP_LIMIT).map((start, i) => <li key={`${i}-${start}`}>{start}</li>)}</ul>
          {hidden > 0 ? <p>{`외 ${hidden}개`}</p> : null}
        </>
      ) : null}
      {result && result.totalGapCount === 0 ? <p role="status">이 기간에는 평가 안 된 구간이 없습니다.</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}

// personId 가 빈 문자열이면 미선택이다.
function UnevaluatedFillSection({ personId, personName }: { personId: string; personName?: string }) {
  // 상태가 어느 인원 · 입력 · 몇 번째 변경의 것인지 함께 둔다. 인원이나 입력이 바뀔 때마다 generation 이
  // 올라가 늦게 온 응답은 버려진다 (T-2107 패턴). unmount 뒤의 setState 는 React 가 무시한다.
  const initial: FillState & FillInputs & { personId: string; generation: number } =
    { personId, generation: 0, phase: 'idle', period: 'week', rangeStart: '', rangeEnd: '' };
  const [view, setView] = useState(initial);
  // 진행 중 요청의 generation — 다시 그리기 전에 들어온 두 번째 클릭도 막는다.
  const inFlight = useRef<number | null>(null);
  const { generation } = view;
  // 인원 선택 · 입력이 바뀌면 이전 결과 · 오류를 지우고 generation 을 올린다. 입력값은 남긴다.
  const reset = (prev: typeof view, next: Partial<typeof view>) =>
    ({ ...prev, ...next, generation: prev.generation + 1, phase: 'idle' as const, result: undefined, error: undefined });

  if (view.personId !== personId) {
    setView(reset(view, { personId })); // 렌더 중 갱신
  }

  const update = (next: FillState) => setView((prev) => (prev.generation === generation ? { ...prev, ...next } : prev));
  const rangeStart = normalizePeriodStartInput(view.rangeStart);
  const rangeEnd = normalizePeriodStartInput(view.rangeEnd);
  // YYYY-MM-DD 는 사전순 비교가 날짜순 비교와 같다.
  const invalid = personId === '' || rangeStart === null || rangeEnd === null || rangeStart >= rangeEnd;

  const find = async () => {
    if (invalid || inFlight.current === generation) return;
    inFlight.current = generation;
    update({ phase: 'submitting', result: undefined, error: undefined });
    let next: FillState;
    try {
      const body = JSON.stringify({ personIds: [personId], period: view.period, scope: DEFAULT_EVALUATION_SCOPE, rangeStart, rangeEnd });
      const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };
      next = { phase: 'idle', result: await request<FillPlanView>('/api/assessment-evaluation/unevaluated-fill-plan', init) };
    } catch (e) {
      next = { phase: 'idle', error: describePlanError(e) };
    }
    if (inFlight.current === generation) inFlight.current = null;
    update(next);
  };

  return (
    <UnevaluatedFillView personName={personName} inputs={view} disabled={invalid} state={view}
      onInputChange={(next) => setView((prev) => reset(prev, next))} onFind={() => void find()} />
  );
}

export default UnevaluatedFillSection;
