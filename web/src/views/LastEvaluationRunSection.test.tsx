import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvaluationRunSummaryView } from '../api/runStatus';

// R-112 — 마지막 평가 실행 영역(T-2099). jsdom 미사용(ADR-0040 §5) — 조회 hook 을 mock 하고
// 정적 markup 을 단언한다. 클릭은 element 트리에서 button 의 onClick 을 꺼내 직접 부른다.
const useApiResourceMock = vi.fn();
vi.mock('../api/useApiResource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/useApiResource')>()),
  useApiResource: (...args: unknown[]) => useApiResourceMock(...args),
}));

import AdminView from './AdminView';
import LastEvaluationRunSection, { LastEvaluationRunView } from './LastEvaluationRunSection';

const HEADING = '마지막 평가 실행';
const EMPTY = '서버가 시작된 뒤 끝난 평가 실행이 없습니다.';
const PATH = '/api/run-status';

const CLEAN_RUN: EvaluationRunSummaryView = {
  source: 'tick',
  finishedAt: '2026-12-11T20:05:00.000Z',
  evaluatedCount: 12,
  skippedCount: 7,
  failedCount: 0,
  incompleteCount: 0,
  incompletePersonCount: 0,
  incompleteCoordinates: [],
};
const INCOMPLETE_RUN: EvaluationRunSummaryView = {
  ...CLEAN_RUN,
  incompleteCount: 5,
  incompletePersonCount: 3,
  incompleteCoordinates: [
    { period: 'day', scope: 'aggregate', periodStart: '2026-12-10T15:00:00.000Z' },
    { period: 'month', scope: 'aggregate', periodStart: '2026-11-30T15:00:00.000Z' },
  ],
};

type ViewProps = Parameters<typeof LastEvaluationRunView>[0];
function render(props: Partial<ViewProps>): string {
  return renderToStaticMarkup(
    <LastEvaluationRunView loading={false} onReload={() => {}} {...props} />,
  );
}

function findButtonClick(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    return node.map(findButtonClick).find(Boolean);
  }
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(node)) {
    return undefined;
  }
  return node.type === 'button' ? node.props.onClick : findButtonClick(node.props.children);
}

describe('LastEvaluationRunView', () => {
  it('불완전 좌표가 있는 실행의 종류 · 시각 · 건수 · 좌표 목록을 보인다 (happy-path)', () => {
    const html = render({ run: INCOMPLETE_RUN });
    expect(html).toContain('예약 실행 또는 수동 실행');
    // UTC 12-11 20:05 는 KST 12-12 05:05 다.
    expect(html).toMatch(/2026년 12월 12일.*5:05/);
    expect(html).toContain('평가 12건 · 건너뜀 7건 · 실패 0건');
    expect(html).toContain('좌표 5개 (인원 3명)');
    expect(html).toContain('건너뜀 건수에 포함');
    expect(html).toContain('최대 50개');
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('월간 · aggregate · 2026년 12월 1일 시작');
    // KST 날짜 — UTC 문자열 앞 10 자(12-10)가 아니다.
    expect(html).toContain('일간 · aggregate · 2026년 12월 11일 시작');
    expect(html).not.toContain('12월 10일');
  });

  it('조회 중이면 조회 문구만 보이고 버튼이 비활성이다 (branch — loading)', () => {
    const html = render({ run: INCOMPLETE_RUN, loading: true });
    expect(html).toContain('조회하는 중');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('평가 12건');
  });

  it('조회 실패면 오류와 활성 버튼이 보이고 건수는 없다 (error path)', () => {
    const html = render({ run: INCOMPLETE_RUN, error: 'HTTP 500: boom' });
    expect(html).toContain('role="alert"');
    expect(html).toContain('HTTP 500: boom');
    expect(html).toContain('다시 조회');
    expect(html).not.toContain('disabled');
    expect(html).not.toContain('건너뜀');
  });

  it.each([null, undefined])('값이 %s 이면 값 없음 문구만 보인다 (branch — 값 없음)', (run) => {
    const html = render({ run });
    expect(html).toContain(EMPTY);
    expect(html).not.toMatch(/<ul>|role=/);
  });

  it('fill-run 은 미평가 일괄 평가로 보인다 (branch — source)', () => {
    const html = render({ run: { ...CLEAN_RUN, source: 'fill-run' } });
    expect(html).toContain('미평가 일괄 평가');
    expect(html).not.toContain('예약 실행');
  });

  it('incompleteCount 0 이면 좌표 안내와 목록이 없다 (branch)', () => {
    const html = render({ run: CLEAN_RUN });
    expect(html).not.toContain('저장하지 않은 좌표');
    expect(html).not.toContain('<ul>');
  });

  it('failedCount 가 1 이상일 때만 추가 누락 가능성을 알린다 (branch)', () => {
    const notice = '저장되지 않은 좌표가 더 있을 수 있습니다';
    expect(render({ run: { ...CLEAN_RUN, failedCount: 1 } })).toContain(notice);
    expect(render({ run: CLEAN_RUN })).not.toContain(notice);
  });

  it('파싱할 수 없는 시각과 모르는 period 는 원문을 보인다 (negative)', () => {
    const coordinate = { period: 'year', scope: 'aggregate', periodStart: 'bad-start' };
    const html = render({
      run: { ...INCOMPLETE_RUN, finishedAt: 'bad-end', incompleteCoordinates: [coordinate] },
    });
    expect(html).toContain('bad-end');
    expect(html).toContain('year · aggregate · bad-start');
  });

  it('모두 0 건인 실행은 값 없음이 아니라 0 건으로 보인다 (negative)', () => {
    const html = render({ run: { ...CLEAN_RUN, evaluatedCount: 0, skippedCount: 0 } });
    expect(html).toContain('평가 0건 · 건너뜀 0건 · 실패 0건');
    expect(html).not.toContain(EMPTY);
  });
});

describe('LastEvaluationRunSection', () => {
  beforeEach(() => useApiResourceMock.mockReset());

  it('/api/run-status 의 lastEvaluationRun 을 표시하고 버튼이 reload 를 부르며 실패도 전달한다', () => {
    const reload = vi.fn();
    const data = { lastEvaluationRun: INCOMPLETE_RUN };
    useApiResourceMock.mockReturnValue({ data, loading: false, reload });
    expect(renderToStaticMarkup(<LastEvaluationRunSection />)).toContain('평가 12건');
    expect(useApiResourceMock).toHaveBeenCalledWith(PATH);

    const view = LastEvaluationRunSection();
    findButtonClick(LastEvaluationRunView(view.props))?.();
    expect(reload).toHaveBeenCalledTimes(1);
    useApiResourceMock.mockReturnValue({ loading: false, error: 'HTTP 401: 만료', reload });
    expect(renderToStaticMarkup(<LastEvaluationRunSection />)).toContain('HTTP 401: 만료');
  });

  it.each([[[]], [{}], [undefined]])('응답이 %j 여도 값 없음으로 보인다 (negative)', (data) => {
    useApiResourceMock.mockReturnValue({ data, loading: false, reload: vi.fn() });
    expect(renderToStaticMarkup(<LastEvaluationRunSection />)).toContain(EMPTY);
  });

  it.each([
    ['Admin', true],
    ['User', false],
  ])('AdminView 는 %s 등급에서 표시 · 조회 여부가 %s 다 (배선)', (role, shown) => {
    useApiResourceMock.mockImplementation((path: string | null) => ({
      data: path === '/api/auth/me' ? { role } : [],
      loading: false,
      reload: vi.fn(),
    }));
    const html = renderToStaticMarkup(<AdminView />);
    expect(html.includes(HEADING)).toBe(shown);
    expect(useApiResourceMock.mock.calls.some(([path]) => path === PATH)).toBe(shown);
  });
});
