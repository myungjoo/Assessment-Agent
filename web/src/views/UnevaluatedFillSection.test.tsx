import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// R-112 — 평가 안 된 구간 찾기 영역 (T-2110). jsdom 미사용 (ADR-0040 §5). T-2107 harness 와 같다 — 켜져 있을 때만 useState ·
// useRef 를 작은 대체 구현으로 바꿔 컨테이너를 직접 부르고 표시 element 의 props 를 본다. 꺼져 있으면 원본 hook (AdminView 렌더).
const { hk, requestMock } = vi.hoisted(() => ({ hk: { on: false, slots: [] as unknown[], i: 0, dirty: false }, requestMock: vi.fn() }));
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal<typeof import('react')>();
  const slot = <T,>(init: () => T): T => (hk.slots[hk.i] ??= init(), hk.slots[hk.i++] as T);
  const cell = (value: unknown) => {
    const box = { value, set: (next: unknown) => void ((hk.dirty = true), (box.value = typeof next === 'function' ? next(box.value) : next)) };
    return box;
  };
  return { ...real, useState: (v: unknown) => (hk.on ? ((c) => [c.value, c.set])(slot(() => cell(v))) : real.useState(v)),
    useRef: (v: unknown) => (hk.on ? slot(() => ({ current: v })) : real.useRef(v)) };
});
vi.mock('../api/apiClient', async (original) => ({ ...(await original<object>()), request: (...args: unknown[]) => requestMock(...args) }));
vi.mock('../api/useApiResource', async (original) => ({
  ...(await original<object>()), useApiResource: (path: string | null) => ({ data: path === '/api/auth/me' ? { role: 'Admin' } : [], loading: false }),
}));

import { ApiError } from '../api/apiClient';
import AdminView from './AdminView';
import UnevaluatedFillSection, { UnevaluatedFillView } from './UnevaluatedFillSection';

type ViewProps = Parameters<typeof UnevaluatedFillView>[0];
const FAILURE = '평가 안 된 구간을 찾지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
const EMPTY = '이 기간에는 평가 안 된 구간이 없습니다.';
const start = (i: number) => `2026-06-${String(i + 1).padStart(2, '0')}T00:00:00+09:00`;
const plan = (n: number) => ({ batches: [{ personId: 'p1', periods: Array.from({ length: n }, (_, i) => ({ periodStart: start(i) })) }], totalGapCount: n, personCount: 1 });
const bodyOf = (i: number) => JSON.parse((requestMock.mock.calls[i][1] as { body: string }).body) as Record<string, unknown>;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const deferred = () => ((s: Array<(v: unknown) => void>) =>
  ({ promise: new Promise((a, b) => void (s.push(a, b))), resolve: (v: unknown) => s[0](v), reject: (e: unknown) => s[1](e) }))([]);

// 컨테이너를 harness hook 으로 그린다. 렌더 중 setState 가 있으면 React 처럼 바로 다시 그린다.
// range 를 주면 그 날짜 두 개를 입력한 상태에서 시작한다.
function mount(personId: string, range: [string, string] | null = ['2026-06-01', '2026-07-01'], personName?: string) {
  hk.slots = [];
  const render = (): ReactElement<ViewProps> => {
    for (;;) {
      Object.assign(hk, { on: true, i: 0, dirty: false });
      const element = UnevaluatedFillSection({ personId, personName }) as ReactElement<ViewProps>;
      hk.on = false;
      if (!hk.dirty) return element;
    }
  };
  const html = () => renderToStaticMarkup(render());
  const input = (next: Partial<ViewProps['inputs']>) => render().props.onInputChange(next);
  if (range) input({ rangeStart: range[0], rangeEnd: range[1] });
  // run — 찾기 버튼을 누르고 응답까지 진행한 뒤의 markup.
  const run = async () => (render().props.onFind(), await flush(), html());
  return { view: () => render().props, html, input, run, select: (next: string) => void (personId = next) };
}

describe('UnevaluatedFillView', () => {
  const base = { inputs: { period: 'week', rangeStart: '', rangeEnd: '' }, disabled: false, state: { phase: 'idle' } } as const;
  const props = (over: Partial<ViewProps>): ViewProps => ({ ...base, onInputChange: vi.fn(), onFind: vi.fn(), ...over });
  const render = (over: Partial<ViewProps>) => renderToStaticMarkup(<UnevaluatedFillView {...props(over)} />);

  it('입력 세 개 · 반열림 안내 · 결과 · 진행 중 · 오류를 보이고 10 개 넘는 목록은 접는다 (happy-path · branch)', () => {
    const idle = render({});
    expect(idle).toMatch(/<option value="day">일간<\/option><option value="week" selected="">주간<\/option><option value="month">월간/);
    expect(idle).toMatch(/끝 날짜는 포함하지 않습니다.*type="date" aria-label="시작 날짜".*type="date" aria-label="끝 날짜"/);
    expect(idle).not.toMatch(/disabled|role=/);
    expect(render({ personName: '김철수', state: { phase: 'idle', result: plan(2) } })).toMatch(/김철수의 평가 안 된 구간 2개.*<li>2026-06-01T00:00:00\+09:00<\/li><li>2026-06-02T/);
    expect(render({ state: { phase: 'idle', result: plan(10) } })).toMatch(/^(?!.*외 ).*선택한 인원의 평가 안 된 구간 10개/);
    const long = render({ state: { phase: 'idle', result: plan(13) } });
    expect([long.match(/<li>/g)?.length, long.includes(start(9)), long.includes(start(10)), long.includes('외 3개')]).toEqual([10, true, false, true]);
    expect(render({ state: { phase: 'submitting' } })).toMatch(/disabled="".*찾는 중입니다/);
    expect(render({ disabled: true })).toContain('disabled=""');
    expect(render({ state: { phase: 'idle', error: '실패' } })).toContain('<p role="alert">실패</p>');
  });

  it('입력 onChange 는 바뀐 값만 넘기고, 허용 밖 기간 종류는 무시한다 (branch · negative)', () => {
    const onInputChange = vi.fn();
    const children = UnevaluatedFillView(props({ onInputChange })).props.children as ReactElement<{ onChange?: (e: unknown) => void }>[];
    const [select, from, to] = children.filter((c) => c?.props?.onChange).map((c) => (value: string) => c.props.onChange?.({ target: { value } }));
    [select('month'), select('year'), from('2026-06-01'), to('2026-07-01')];
    expect(onInputChange.mock.calls).toEqual([[{ period: 'month' }], [{ rangeStart: '2026-06-01' }], [{ rangeEnd: '2026-07-01' }]]);
  });
});

describe('UnevaluatedFillSection', () => {
  beforeEach(() => requestMock.mockReset());

  it('찾기를 누르면 POST 를 정확히 한 번 보내고 (진행 중 재클릭 무시 — negative) 구간 목록을 보인다 (happy-path)', async () => {
    requestMock.mockResolvedValueOnce(plan(2));
    const s = mount('p1', undefined, '김철수');
    const { onFind } = s.view();
    [onFind(), onFind(), s.view().onFind()];
    expect([s.view().state.phase, s.html().includes('찾는 중입니다')]).toEqual(['submitting', true]);
    await flush();
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: expect.any(String) };
    expect(requestMock.mock.calls).toEqual([['/api/assessment-evaluation/unevaluated-fill-plan', init]]);
    expect(bodyOf(0)).toEqual({ personIds: ['p1'], period: 'week', scope: 'aggregate', rangeStart: '2026-06-01', rangeEnd: '2026-07-01' });
    expect(s.html()).toMatch(/김철수의 평가 안 된 구간 2개.*2026-06-02T00:00:00\+09:00/);
  });

  it('선택한 기간 종류가 body period 로 나가고, 날짜 공백은 정규화되며, 0 건이면 없음 안내를 보인다 (branch)', async () => {
    requestMock.mockResolvedValueOnce(plan(0));
    const s = mount('p1', [' 2026-01-01 ', '2026-04-01']);
    s.input({ period: 'month' });
    const html = await s.run();
    expect(bodyOf(0)).toMatchObject({ period: 'month', rangeStart: '2026-01-01', rangeEnd: '2026-04-01' });
    expect([html.includes(EMPTY), html.includes('<li>')]).toEqual([true, false]);
  });

  it.each([
    ['400 서버 message 문자열 (error)', new ApiError(400, '{"message":"범위가 잘못되었습니다.","statusCode":400}'), '범위가 잘못되었습니다.'],
    ['400 서버 message 배열 (error)', new ApiError(400, '{"message":["rangeStart must be ISO","rangeEnd must be ISO"]}'), 'rangeStart must be ISO rangeEnd must be ISO'],
    ['400 message 없음 (negative)', new ApiError(400, '{"error":"Bad Request"}'), '입력한 기간을 확인해 주세요.'],
    ['400 JSON 아님 (negative)', new ApiError(400, 'HTTP 400'), '입력한 기간을 확인해 주세요.'],
    ['403 (error)', new ApiError(403, 'Forbidden'), 'Admin 권한이 필요합니다.'],
    ['500 (error)', new ApiError(500, 'boom'), FAILURE],
    ['network (error)', new ApiError(0, 'Failed to fetch'), FAILURE],
    ['비-ApiError (error)', new TypeError('x'), FAILURE],
  ])('%s 실패를 throw 없이 안내한다', async (_, error, text) => {
    requestMock.mockRejectedValueOnce(error);
    const html = await mount('p1').run();
    expect(html).toContain(`<p role="alert">${text}</p>`);
    expect(html).not.toMatch(/statusCode|Forbidden|boom|Failed to fetch|구간 \d+개/);
  });

  it.each([
    ['인원 미선택', '', '2026-06-01', '2026-07-01'],
    ['달력상 불가능한 날짜', 'p1', '2026-02-30', '2026-07-01'],
    ['빈 시작 날짜', 'p1', '', '2026-07-01'],
    ['빈 끝 날짜', 'p1', '2026-06-01', ''],
    ['시작 = 끝', 'p1', '2026-06-01', '2026-06-01'],
    ['시작 > 끝', 'p1', '2026-07-01', '2026-06-01'],
  ])('%s 이면 버튼이 비활성이고 POST 가 없다 (negative)', async (_, personId, from, to) => {
    const s = mount(personId, [from, to]);
    expect([s.view().disabled, s.html().includes('disabled=""')]).toEqual([true, true]);
    await s.run();
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('응답 전에 인원 (A→B→A 포함) 이나 입력이 바뀌면 늦은 성공 · 실패가 표시되지 않는다 (negative)', async () => {
    const [first, second, third] = [deferred(), deferred(), deferred()];
    requestMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise).mockResolvedValueOnce(plan(0));
    const s = mount('p1');
    void s.run();
    s.select('p2');
    expect(s.view().state.phase).toBe('idle');
    void s.run();
    s.select('p1');
    void s.run();
    s.input({ period: 'day' });
    expect(s.view().disabled).toBe(false);
    [first.resolve(plan(3)), second.reject(new ApiError(500, 'late')), third.resolve(plan(2))];
    await flush();
    expect(s.html()).not.toMatch(/role=/);
    expect(bodyOf(1).personIds).toEqual(['p2']);
    expect(await s.run()).toContain(EMPTY);
  });

  it('인원 · 기간 종류 · 날짜가 바뀌면 이전 결과 · 오류가 지워지고 입력값은 남는다 (negative)', async () => {
    requestMock.mockResolvedValueOnce(plan(1)).mockRejectedValueOnce(new ApiError(403, 'x')).mockResolvedValueOnce(plan(1)).mockResolvedValueOnce(plan(0));
    const s = mount('p1');
    const cleared = () => expect(s.html()).not.toMatch(/role=/);
    expect(await s.run()).toContain('구간 1개');
    [s.select('p2'), cleared()];
    expect(await s.run()).toContain('Admin 권한이 필요합니다.');
    [s.input({ period: 'month' }), cleared()];
    expect(await s.run()).toContain('구간 1개');
    [s.input({ rangeStart: '2026-05-01' }), cleared()];
    expect(await s.run()).toContain(EMPTY);
    [s.input({ rangeEnd: '2026-08-01' }), cleared()];
    expect(s.view().inputs).toMatchObject({ period: 'month', rangeStart: '2026-05-01', rangeEnd: '2026-08-01' });
  });

  it('AdminView 는 1 년치 평가 영역 뒤에 비활성 상태로 이 영역을 둔다 (배선)', () => {
    const html = renderToStaticMarkup(<AdminView />);
    expect(html).toMatch(/aria-label="1 년치 평가 시작".*aria-label="평가 안 된 구간 찾기"/);
    expect(html).toContain('<button type="button" disabled="">평가 안 된 구간 찾기</button>');
  });
});
