// 마지막 평가 실행 결과 영역 (T-2099, ADR-0060 §Decision 6) — 자동 평가와 미평가 일괄 평가가
// 수집 불완전으로 저장하지 않은 좌표를 운영자가 로그 없이 알 수 있게 한다.
//
// 표시(`LastEvaluationRunView`)는 fetch 를 모르고, 컨테이너가 조회해 props 로 넘긴다
// (ADR-0041 Decision 1). `fetchRunStatus()` 는 조회 실패를 `false` 로 흡수하므로 쓰지 않는다 —
// 이 화면은 실패를 보여야 한다.

import { EVALUATION_PERIOD_OPTIONS } from '../api/evaluationPeriod';
import { RUN_STATUS_PATH } from '../api/runStatus';
import type { EvaluationRunSummaryView, RunStatusSnapshotView } from '../api/runStatus';
import { useApiResource } from '../api/useApiResource';

const HEADING = '마지막 평가 실행';
const LOADING_TEXT = '마지막 평가 실행을 조회하는 중입니다.';
// 값은 서버 메모리에만 있어 재시작하면 사라진다 — "평가한 적 없음" 으로 쓰지 않는다.
const EMPTY_TEXT = '서버가 시작된 뒤 끝난 평가 실행이 없습니다.';

const SOURCE_LABELS: Record<EvaluationRunSummaryView['source'], string> = {
  tick: '예약 실행 또는 수동 실행',
  'fill-run': '미평가 일괄 평가',
};

// 평가 기간의 경계가 KST 라 브라우저 시간대와 무관하게 KST 로 고정한다. `periodStart` 는
// UTC 로 전날 15:00 이므로 문자열 앞 10 자를 자르면 하루 어긋난다.
// 파싱할 수 없으면 원문을 그대로 돌려준다 (`format` 은 Invalid Date 에 throw 한다).
function formatKst(iso: string, timeStyle?: 'short'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const options = { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle } as const;
  return new Intl.DateTimeFormat('ko-KR', options).format(date);
}

function periodLabel(period: string): string {
  return EVALUATION_PERIOD_OPTIONS.find((option) => option.value === period)?.label ?? period;
}

function RunSummary({ run }: { run: EvaluationRunSummaryView }) {
  return (
    <>
      <p>실행 종류: {SOURCE_LABELS[run.source] ?? run.source}</p>
      <p>끝난 시각: {formatKst(run.finishedAt, 'short')} (KST)</p>
      <p>{`평가 ${run.evaluatedCount}건 · 건너뜀 ${run.skippedCount}건 · 실패 ${run.failedCount}건`}</p>
      {run.incompleteCount > 0 ? (
        <>
          <p>
            {`수집이 불완전해 저장하지 않은 좌표 ${run.incompleteCount}개 (인원 ${run.incompletePersonCount}명). 건너뜀 건수에 포함된 값입니다.`}
          </p>
          {/* 목록은 인원을 합친 것이라 길이가 incompleteCount 와 다른 것이 정상이다. */}
          <p>저장하지 않은 좌표 목록 (인원 구분 없이 중복 제거, 최대 50개)</p>
          <ul>
            {run.incompleteCoordinates.map(({ period, scope, periodStart }) => (
              <li key={`${period}|${scope}|${periodStart}`}>
                {`${periodLabel(period)} · ${scope} · ${formatKst(periodStart)} 시작`}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {run.failedCount > 0 ? <p>실패가 있어 저장되지 않은 좌표가 더 있을 수 있습니다.</p> : null}
    </>
  );
}

interface LastEvaluationRunViewProps {
  // 값 없음은 `null` · `undefined` 를 같게 다룬다.
  run?: EvaluationRunSummaryView | null;
  loading: boolean;
  error?: string;
  onReload: () => void;
}

function renderBody({ run, loading, error }: LastEvaluationRunViewProps) {
  if (loading) {
    return <p role="status">{LOADING_TEXT}</p>;
  }
  if (error) {
    return <p role="alert">마지막 평가 실행을 조회하지 못했습니다. {error}</p>;
  }
  return run ? <RunSummary run={run} /> : <p>{EMPTY_TEXT}</p>;
}

export function LastEvaluationRunView(props: LastEvaluationRunViewProps) {
  return (
    <section aria-label={HEADING}>
      <h2>{HEADING}</h2>
      {renderBody(props)}
      <button type="button" disabled={props.loading} onClick={() => props.onReload()}>
        다시 조회
      </button>
    </section>
  );
}

function LastEvaluationRunSection() {
  const { data, loading, error, reload } = useApiResource<RunStatusSnapshotView>(RUN_STATUS_PATH);
  const run = data?.lastEvaluationRun;
  return <LastEvaluationRunView run={run} loading={loading} error={error} onReload={reload} />;
}

export default LastEvaluationRunSection;
