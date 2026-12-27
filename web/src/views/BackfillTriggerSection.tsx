// 1 년치 평가 시작 영역 (T-2107, REQ-027 · README 50 행) — Admin 이 선택한 인원의 끝난 최근 52 주 중
// 평가하지 않은 주의 평가를 POST /api/schedules/backfill/:personId 로 시작한다. 표시는 fetch 를 모르고
// 컨테이너가 요청 · 상태를 가진다 (ADR-0041 Decision 1). LLM 호출이 많아 첫 클릭은 확인 단계만 연다.

import { useRef, useState } from 'react';
import { ApiError, request } from '../api/apiClient';

const HEADING = '1 년치 평가 시작';

// 서버 BackfillRunResult (src/scheduling/evaluation-tick-runner.service.ts) 의 화면 쪽 모양.
type BackfillRunResultView = { personId: string; totalWindows: number; triggeredCount: number; skipped: boolean };
type BackfillState = { phase: 'idle' | 'confirm' | 'submitting'; result?: BackfillRunResultView; error?: string };

// 409 는 서버 문구 (다른 평가 실행 중 · 종료 중), 404 는 인원 부재, 그 밖은 일반 실패 문구다.
// Nest 예외 본문은 `{"message": ...}` JSON 이라 message 를 꺼내고, 없으면 원문을 쓴다.
function describeBackfillError(e: unknown): string {
  if (!(e instanceof ApiError) || (e.status !== 409 && e.status !== 404)) {
    return '1 년치 평가를 시작하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  }
  if (e.status === 404) {
    return '인원을 찾을 수 없습니다. 인원 목록을 다시 확인해 주세요.';
  }
  try {
    const message = (JSON.parse(e.message) as { message?: unknown } | null)?.message;
    return typeof message === 'string' && message !== '' ? message : e.message;
  } catch {
    return e.message;
  }
}

interface BackfillTriggerViewProps {
  personName?: string;
  disabled: boolean; // 인원 미선택
  state: BackfillState;
  onStart: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function BackfillTriggerView(props: BackfillTriggerViewProps) {
  const { phase, result, error } = props.state;
  return (
    <section aria-label={HEADING}>
      <h2>{HEADING}</h2>
      <p>선택한 인원의 끝난 최근 52주 중 평가하지 않은 주를 평가합니다.</p>
      {phase === 'confirm' ? (
        <>
          <p>
            {`${props.personName || '선택한 인원'}의 최근 52주 평가를 시작할까요? 평가하지 않은 주마다 LLM 을 호출하므로 시간과 비용이 듭니다.`}
          </p>
          <button type="button" onClick={() => props.onConfirm()}>시작</button>
          <button type="button" onClick={() => props.onCancel()}>취소</button>
        </>
      ) : (
        <button
          type="button"
          disabled={props.disabled || phase === 'submitting'}
          onClick={() => props.onStart()}
        >
          {HEADING}
        </button>
      )}
      {phase === 'submitting' ? <p role="status">1 년치 평가를 시작하는 중입니다.</p> : null}
      {result ? (
        <p role="status">
          {result.skipped
            ? '연결된 서비스 계정이 없거나 이미 모든 주가 평가되어 평가를 시작하지 않았습니다.'
            : `최근 ${result.totalWindows}주 중 평가하지 않은 ${result.triggeredCount}주의 평가를 시작했습니다. 다시 누르면 아직 평가하지 않은 주만 이어서 채웁니다.`}
        </p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}

// personId 가 빈 문자열이면 미선택이다.
function BackfillTriggerSection({ personId, personName }: { personId: string; personName?: string }) {
  // 상태가 어느 인원 · 몇 번째 선택의 것인지 함께 둔다. 선택이 바뀔 때마다 generation 이 올라가
  // 늦게 온 응답은 버려진다 (A→B→A 도 같다). unmount 뒤의 setState 는 React 가 무시한다.
  const initial: BackfillState & { personId: string; generation: number } = { personId, generation: 0, phase: 'idle' };
  const [view, setView] = useState(initial);
  // 진행 중 요청의 generation — 다시 그리기 전에 들어온 두 번째 클릭도 막는다.
  const inFlight = useRef<number | null>(null);
  const { generation } = view;

  // 인원 선택이 바뀌면 이전 인원의 결과 · 오류 · 확인 단계를 지운다 (렌더 중 갱신).
  if (view.personId !== personId) {
    setView({ personId, generation: generation + 1, phase: 'idle' });
  }

  const update = (next: BackfillState) =>
    setView((prev) => (prev.generation === generation ? { ...prev, ...next } : prev));

  const confirm = async () => {
    if (personId === '' || inFlight.current === generation) {
      return;
    }
    inFlight.current = generation;
    update({ phase: 'submitting', result: undefined, error: undefined });
    let next: BackfillState;
    try {
      const path = `/api/schedules/backfill/${encodeURIComponent(personId)}`;
      next = { phase: 'idle', result: await request<BackfillRunResultView>(path, { method: 'POST' }) };
    } catch (e) {
      next = { phase: 'idle', error: describeBackfillError(e) };
    }
    if (inFlight.current === generation) inFlight.current = null;
    update(next);
  };

  return (
    <BackfillTriggerView
      personName={personName}
      disabled={personId === ''}
      state={view}
      onStart={() => inFlight.current !== generation && update({ phase: 'confirm', result: undefined, error: undefined })}
      onConfirm={() => void confirm()}
      onCancel={() => update({ phase: 'idle' })}
    />
  );
}

export default BackfillTriggerSection;
