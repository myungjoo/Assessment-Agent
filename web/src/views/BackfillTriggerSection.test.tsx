import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// R-112 — 1 년치 평가 시작 영역 (T-2107). jsdom 미사용 (ADR-0040 §5). harness 가 켜져 있을 때만
// useState · useRef 를 작은 대체 구현으로 바꿔 컨테이너 함수를 직접 부르고, 돌려받은 표시 element
// 의 props (state · 콜백) 를 본다. 꺼져 있으면 원본 hook 을 쓴다 (AdminView 렌더).
const { hk, requestMock } = vi.hoisted(() => ({
  hk: { on: false, slots: [] as unknown[], i: 0, dirty: false },
  requestMock: vi.fn(),
}));
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal<typeof import('react')>();
  const slot = <T,>(init: () => T): T => (hk.slots[hk.i] ??= init(), hk.slots[hk.i++] as T);
  const cell = (value: unknown) => {
    const box = { value, set: (next: unknown) => void ((hk.dirty = true), (box.value = typeof next === 'function' ? next(box.value) : next)) };
    return box;
  };
  return {
    ...real,
    useState: (v: unknown) => (hk.on ? ((c) => [c.value, c.set])(slot(() => cell(v))) : real.useState(v)),
    useRef: (v: unknown) => (hk.on ? slot(() => ({ current: v })) : real.useRef(v)),
  };
});
vi.mock('../api/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/apiClient')>()),
  request: (...args: unknown[]) => requestMock(...args),
}));
vi.mock('../api/useApiResource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/useApiResource')>()),
  useApiResource: (path: string | null) => ({ data: path === '/api/auth/me' ? { role: 'Admin' } : [], loading: false }),
}));

import { ApiError } from '../api/apiClient';
import AdminView from './AdminView';
import BackfillTriggerSection, { BackfillTriggerView } from './BackfillTriggerSection';

type ViewProps = Parameters<typeof BackfillTriggerView>[0];
const STARTED = '최근 52주 중 평가하지 않은 30주의 평가를 시작했습니다. 다시 누르면 아직 평가하지 않은 주만 이어서 채웁니다.';
const FAILURE = '1 년치 평가를 시작하지 못했습니다';
const RESULT = { personId: 'p1', totalWindows: 52, triggeredCount: 30, skipped: false };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const deferred = () => {
  let [resolve, reject]: Array<(value: unknown) => void> = [];
  return { promise: new Promise((a, b) => ([resolve, reject] = [a, b])), resolve: (v: unknown) => resolve(v), reject: (e: unknown) => reject(e) };
};

// 컨테이너를 harness hook 으로 그린다. 렌더 중 setState 가 있으면 React 처럼 바로 다시 그린다.
function mount(personId: string, personName?: string) {
  hk.slots = [];
  const render = (): ReactElement<ViewProps> => {
    for (;;) {
      Object.assign(hk, { on: true, i: 0, dirty: false });
      const element = BackfillTriggerSection({ personId, personName }) as ReactElement<ViewProps>;
      hk.on = false;
      if (!hk.dirty) return element;
    }
  };
  const html = () => renderToStaticMarkup(render());
  // run — 시작 → 확인 → 응답까지 진행한 뒤의 markup.
  const run = async () => (render().props.onStart(), render().props.onConfirm(), await flush(), html());
  return { view: () => render().props, html, run, select: (next: string) => void (personId = next) };
}

describe('BackfillTriggerView', () => {
  it('확인 단계 · 진행 중 · 미선택 · 오류를 보인다 (happy-path · branch)', () => {
    const render = (props: Partial<ViewProps>) => renderToStaticMarkup(
      <BackfillTriggerView disabled={false} state={{ phase: 'idle' }} onStart={vi.fn()} onConfirm={vi.fn()} onCancel={vi.fn()} {...props} />,
    );
    expect(render({})).not.toMatch(/disabled|role=/);
    expect(render({ personName: '김철수', state: { phase: 'confirm' } })).toMatch(/김철수의 최근 52주 평가를 시작할까요\?.*>시작<\/button>.*>취소<\/button>/);
    expect(render({ state: { phase: 'confirm' } })).toContain('선택한 인원의 최근 52주');
    expect(render({ state: { phase: 'submitting' } })).toMatch(/disabled="".*시작하는 중입니다/);
    expect(render({ disabled: true })).toContain('disabled=""');
    expect(render({ state: { phase: 'idle', error: '실패' } })).toContain('<p role="alert">실패</p>');
  });
});

describe('BackfillTriggerSection', () => {
  beforeEach(() => requestMock.mockReset());
  it('확인 후 POST 를 한 번 보내고 시작 안내를 보인다 (happy-path)', async () => {
    requestMock.mockResolvedValueOnce(RESULT);
    const s = mount('p1', '김철수');
    s.view().onStart();
    expect([s.html().includes('김철수의 최근 52주 평가를 시작할까요?'), requestMock.mock.calls.length]).toEqual([true, 0]);
    s.view().onConfirm();
    expect(s.html()).toContain('시작하는 중입니다');
    await flush();
    expect(requestMock.mock.calls).toEqual([['/api/schedules/backfill/p1', { method: 'POST' }]]);
    expect(s.html()).toContain(STARTED);
  });

  it.each([
    ['skipped:true (branch)', { ...RESULT, skipped: true }, '연결된 서비스 계정이 없거나 이미 모든 주가 평가되어'],
    ['409 서버 문구 (error)', new ApiError(409, '{"message":"실행 중입니다.","statusCode":409}'), '실행 중입니다.'],
    ['409 JSON 아님 (negative)', new ApiError(409, 'HTTP 409'), 'HTTP 409'],
    ['409 message 없음 (negative)', new ApiError(409, '{"error":"Conflict"}'), 'Conflict'],
    ['404 (error)', new ApiError(404, 'Person not found'), '인원을 찾을 수 없습니다'],
    ['500 (error)', new ApiError(500, 'boom'), FAILURE],
    ['network (error)', new ApiError(0, 'Failed to fetch'), FAILURE],
    ['비-ApiError (error)', new TypeError('x'), FAILURE],
  ])('%s 응답을 throw 없이 안내한다', async (_, outcome, text) => {
    requestMock.mockImplementationOnce(async () => (outcome instanceof Error ? Promise.reject(outcome) : outcome));
    const html = await mount('p1').run();
    expect(html).toContain(text);
    expect(html).not.toMatch(/statusCode|Person not found|boom|주의 평가를 시작했습니다/);
  });

  it('취소하면 POST 가 없고, 미선택이면 비활성이며 확인도 POST 를 만들지 않는다 (branch)', async () => {
    const s = mount('p1');
    s.view().onStart();
    s.view().onCancel();
    expect(s.view().state.phase).toBe('idle');
    expect(mount('').html()).toContain('disabled=""');
    mount('').view().onConfirm();
    await flush();
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('진행 중 재클릭은 두 번째 POST 를 만들지 않고, personId 의 / 는 encode 된다 (negative)', async () => {
    const pending = deferred();
    requestMock.mockReturnValueOnce(pending.promise);
    const s = mount('a/b c');
    s.view().onStart();
    const { onConfirm } = s.view();
    onConfirm();
    onConfirm();
    s.view().onStart();
    s.view().onConfirm();
    expect(s.view().state.phase).toBe('submitting');
    expect(requestMock.mock.calls).toEqual([['/api/schedules/backfill/a%2Fb%20c', { method: 'POST' }]]);
    pending.resolve(RESULT);
    await flush();
    expect(s.html()).toContain(STARTED);
  });

  it('응답 전에 인원이 바뀌면 (A→B→A 포함) 늦은 성공 · 실패가 표시되지 않는다 (negative)', async () => {
    const [first, second] = [deferred(), deferred()];
    requestMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValueOnce(RESULT);
    const s = mount('p1');
    void s.run();
    s.select('p2');
    expect(s.view().state.phase).toBe('idle');
    void s.run();
    s.select('p1');
    expect(s.html()).not.toContain('disabled');
    first.resolve(RESULT);
    second.reject(new ApiError(500, 'late'));
    await flush();
    expect(s.html()).not.toMatch(/role=/);
    expect(await s.run()).toContain(STARTED);
  });

  it('인원이 바뀌면 이전 결과 · 오류 · 확인 단계가 지워진다 (negative)', async () => {
    requestMock.mockResolvedValueOnce(RESULT).mockRejectedValueOnce(new ApiError(500, 'x'));
    const s = mount('p1');
    expect(await s.run()).toContain(STARTED);
    s.select('p2');
    expect(await s.run()).toContain(FAILURE);
    s.view().onStart();
    s.select('p3');
    expect(s.html()).not.toMatch(/role=|주의 평가를 시작했습니다|시작할까요/);
  });

  it('AdminView 는 재평가 패널 뒤에 비활성 상태로 이 영역을 둔다 (배선)', () => {
    const html = renderToStaticMarkup(<AdminView />);
    expect(html.indexOf('재수집 시작')).toBeGreaterThan(-1);
    expect(html.indexOf('aria-label="1 년치 평가 시작"')).toBeGreaterThan(html.indexOf('재수집 시작'));
    expect(html).toContain('<button type="button" disabled="">1 년치 평가 시작</button>');
  });
});
