import { ConflictException, Logger, NotFoundException } from "@nestjs/common";

import {
  createCronTickHandler,
  EvaluationTickRunnerService,
} from "./evaluation-tick-runner.service";

const utc = (monthDay: string) => new Date(`2026-${monthDay}T15:00:00.000Z`);
const NOW = new Date("2026-10-30T03:00:00Z"); // KST 2026-10-30(금) 12:00
const [DAY, WEEK, MONTH] = [utc("10-22"), utc("10-18"), utc("08-31")];
const gap = (periodStart: Date, period = "day", personId = "p1") => ({
  personId,
  period,
  scope: "aggregate",
  periodStart,
});

function setup() {
  const deps = {
    resolver: {
      resolveDefaultConfigId: jest.fn().mockResolvedValue("cfg"),
    },
    persons: {
      findActive: jest.fn().mockResolvedValue([{ id: "p1" }, { id: "p2" }]),
      findByIdWithIdentities: jest
        .fn()
        .mockResolvedValue({ id: "person", serviceIdentities: [{}] }),
    },
    planner: {
      planUnevaluatedFill: jest.fn().mockResolvedValue({ batches: [] }),
    },
    persist: { generateAndPersistIfCollected: jest.fn().mockResolvedValue({}) },
    status: {
      begin: jest.fn(),
      end: jest.fn(),
      recordEvaluationRun: jest.fn(),
      snapshot: jest.fn(() => ({ evaluation: { active: false } })),
    },
  };
  const runner = new EvaluationTickRunnerService(
    deps.resolver as never,
    deps.persons as never,
    deps.planner as never,
    deps.persist as never,
    deps.status as never,
  );
  const planOnce = (personId: string, ...periods: unknown[]): void => {
    deps.planner.planUnevaluatedFill.mockResolvedValueOnce({
      batches: [{ personId, periods }],
    });
  };
  return { runner, planOnce, ...deps };
}

describe("EvaluationTickRunnerService", () => {
  let log: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;
  const summary = (e: number, f: number, s = 0): void =>
    expect(log).toHaveBeenCalledWith(
      `평가 실행 완료: evaluated=${e} skipped=${s} failed=${f}`,
    );

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate"] });
    log = jest.spyOn(Logger.prototype, "log").mockImplementation();
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation();
    error = jest.spyOn(Logger.prototype, "error").mockImplementation();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("축별 gap 을 합쳐 각자 경계의 since · until 로 fill 평가한다", async () => {
    const { runner, planOnce, persist, status } = setup();
    const coordinates = [gap(DAY), gap(WEEK, "week"), gap(MONTH, "month")];
    coordinates.forEach((coordinate) => planOnce("p1", coordinate));
    await runner.run();
    const calls = persist.generateAndPersistIfCollected.mock.calls;
    expect(calls.map(([, period]) => period)).toEqual([
      { since: DAY.toJSON(), until: utc("10-23").toJSON() },
      { since: WEEK.toJSON(), until: utc("10-25").toJSON() },
      { since: MONTH.toJSON(), until: utc("09-30").toJSON() },
    ]);
    expect(calls.map(([, , , context]) => context)).toEqual(coordinates);
    expect(calls[0].slice(2)).toEqual([{ modelId: "cfg" }, coordinates[0]]);
    expect(status.begin).toHaveBeenCalledWith("evaluation");
    expect(status.end).toHaveBeenCalledWith("evaluation");
    summary(3, 0);
  });

  it.each([
    ["평일 낮", NOW, "10-22 10-29 10-18 10-25 08-31 09-30"],
    ["주 전환", utc("11-01"), "10-25 11-01 10-25 11-01 09-30 10-31"],
    ["월 · 연 전환", utc("12-31"), "12-24 12-31 12-20 12-27 11-30 12-31"],
  ])("%s 에는 닫힌 기간만 계획한다", async (_label, now, expected) => {
    jest.setSystemTime(now);
    const { runner, planner } = setup();
    await runner.run();
    const inputs = planner.planUnevaluatedFill.mock.calls.map(([i]) => i);
    expect(inputs.map((i) => i.period)).toEqual(["day", "week", "month"]);
    expect(inputs.every((i) => i.scope === "aggregate")).toBe(true);
    expect(inputs[0].personIds).toEqual(["p1", "p2"]);
    expect(
      inputs.flatMap((i) => [i.rangeStart.toJSON(), i.rangeEnd.toJSON()]),
    ).toEqual(expected.split(" ").map((d) => utc(d).toJSON()));
  });

  it("실행 중 재호출은 두 번째 실행을 만들지 않고, 끝난 뒤에는 다시 실행된다_n", async () => {
    const { runner, persons } = setup();
    await Promise.all([runner.run(), runner.run()]);
    expect(persons.findActive).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    await runner.run();
    expect(persons.findActive).toHaveBeenCalledTimes(2);
  });

  // T-2091 regression: gateway 는 options.modelId 를 config id 로 조회한다.
  // resolveDefaultModelId 는 T-2093 에서 지워져, 그 메서드를 부르는 코드는 compile
  // 단계에서 막힌다 (not-called 단언 불필요).
  it("평가에는 modelId 가 아니라 기본 provider 의 config id 를 넘긴다_n", async () => {
    const { runner, planOnce, persist } = setup();
    planOnce("p1", gap(DAY));
    await runner.run();
    expect(persist.generateAndPersistIfCollected).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { modelId: "cfg" },
      gap(DAY),
    );
  });

  it("config id 해석 실패 시 작업 없이 멈추고 reject 하지 않는다_n", async () => {
    const { runner, resolver, persons, status } = setup();
    resolver.resolveDefaultConfigId.mockRejectedValue(new Error("row 0"));
    await expect(runner.run()).resolves.toBeUndefined();
    expect(persons.findActive).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("평가 실행 중단: row 0");
    expect(status.end).toHaveBeenCalledTimes(1);
  });

  it("활성 인원이 없으면 계획하지 않는다_n", async () => {
    const { runner, persons, planner } = setup();
    persons.findActive.mockResolvedValue([]);
    await runner.run();
    expect(planner.planUnevaluatedFill).not.toHaveBeenCalled();
  });

  it("좌표 실패는 나머지 좌표를 막지 않고 집계된다_n", async () => {
    const { runner, planOnce, persist } = setup();
    planOnce("p1", gap(DAY), gap(utc("10-23")));
    persist.generateAndPersistIfCollected.mockRejectedValueOnce("llm down");
    await runner.run();
    expect(persist.generateAndPersistIfCollected).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("llm down"));
    summary(1, 1);
  });

  it("한 인원 조회 실패 · 한 축 계획 실패는 나머지를 막지 않는다_n", async () => {
    const { runner, planner, persons, persist } = setup();
    planner.planUnevaluatedFill
      .mockRejectedValueOnce(new Error("db"))
      .mockResolvedValueOnce({
        batches: [
          { personId: "p1", periods: [gap(WEEK, "week"), gap(MONTH, "month")] },
          { personId: "p2", periods: [gap(WEEK, "week", "p2")] },
        ],
      });
    persons.findByIdWithIdentities.mockRejectedValueOnce(new Error("gone"));
    await expect(runner.run()).resolves.toBeUndefined();
    expect(persist.generateAndPersistIfCollected).toHaveBeenCalledTimes(1);
    summary(1, 3);
  });

  it("service identity 가 없는 인원은 수집 없이 건너뛴다_n", async () => {
    const { runner, planOnce, persons, persist } = setup();
    planOnce("p1", gap(DAY));
    persons.findByIdWithIdentities.mockResolvedValue({ serviceIdentities: [] });
    await runner.run();
    expect(persist.generateAndPersistIfCollected).not.toHaveBeenCalled();
    summary(0, 0, 1);
  });

  it("수집 불가(null) 좌표는 건너뜀으로 집계하고 run status 에 좌표를 남긴다_n", async () => {
    const { runner, planOnce, persist, status } = setup();
    planOnce("p1", gap(DAY), gap(utc("10-23")));
    persist.generateAndPersistIfCollected.mockResolvedValueOnce(null);
    await runner.run();
    summary(1, 0, 1);
    expect(status.recordEvaluationRun).toHaveBeenCalledTimes(1);
    expect(status.recordEvaluationRun).toHaveBeenCalledWith({
      source: "tick",
      evaluatedCount: 1,
      skippedCount: 1,
      failedCount: 0,
      incomplete: [
        {
          personId: "p1",
          period: "day",
          scope: "aggregate",
          periodStart: DAY.toISOString(),
        },
      ],
    });
  });

  it("식별자 0 인원의 skip 은 불완전 좌표로 남기지 않는다_n", async () => {
    const { runner, planOnce, persons, status } = setup();
    planOnce("p1", gap(DAY));
    persons.findByIdWithIdentities.mockResolvedValue({ serviceIdentities: [] });
    await runner.run();
    expect(status.recordEvaluationRun).toHaveBeenCalledWith(
      expect.objectContaining({ skippedCount: 1, incomplete: [] }),
    );
  });

  it("활성 인원이 없는 실행도 0 건으로 기록한다", async () => {
    const { runner, persons, status } = setup();
    persons.findActive.mockResolvedValue([]);
    await runner.run();
    expect(status.recordEvaluationRun).toHaveBeenCalledWith(
      expect.objectContaining({ evaluatedCount: 0, failedCount: 0 }),
    );
  });

  it("다음 실행은 직전 불완전 좌표를 이어받지 않는다_n", async () => {
    const { runner, planOnce, persist, status } = setup();
    planOnce("p1", gap(DAY));
    persist.generateAndPersistIfCollected.mockResolvedValueOnce(null);
    await runner.run();
    await runner.run();
    expect(status.recordEvaluationRun).toHaveBeenCalledTimes(2);
    expect(status.recordEvaluationRun.mock.calls[1][0].incomplete).toEqual([]);
  });

  it("진행 중 재호출은 기록을 이중으로 남기지 않는다_n", async () => {
    const { runner, status } = setup();
    await Promise.all([runner.run(), runner.run()]);
    expect(status.recordEvaluationRun).toHaveBeenCalledTimes(1);
  });

  it("기록이 실패해도 reject 하지 않고 실행 상태 카운터는 풀린다_n", async () => {
    const { runner, status } = setup();
    status.recordEvaluationRun.mockImplementationOnce(() => {
      throw new Error("record");
    });
    await expect(runner.run()).resolves.toBeUndefined();
    expect(status.end).toHaveBeenCalledWith("evaluation");
    expect(error).toHaveBeenCalledWith(expect.stringContaining("record"));
  });

  it("종료로 멈춘 실행도 그때까지의 건수를 기록한다_n", async () => {
    const { runner, planOnce, persist, status } = setup();
    planOnce("p1", gap(DAY), gap(utc("10-23")));
    persist.generateAndPersistIfCollected.mockImplementationOnce(async () => {
      void runner.onModuleDestroy();
      return {};
    });
    await runner.run();
    expect(persist.generateAndPersistIfCollected).toHaveBeenCalledTimes(1);
    expect(status.recordEvaluationRun).toHaveBeenCalledWith(
      expect.objectContaining({ evaluatedCount: 1 }),
    );
  });

  it("시작 직후 중단되면 직전 실행 건수가 아니라 실패 1 건으로 기록한다_n", async () => {
    const { runner, planOnce, resolver, status } = setup();
    planOnce("p1", gap(DAY));
    await runner.run();
    resolver.resolveDefaultConfigId.mockRejectedValueOnce(new Error("no llm"));
    await runner.run();
    expect(status.recordEvaluationRun).toHaveBeenLastCalledWith({
      source: "tick",
      evaluatedCount: 0,
      skippedCount: 0,
      failedCount: 1,
      incomplete: [],
    });
  });

  it("종료 hook 은 진행 중 좌표를 기다리고 남은 좌표에 진입하지 않는다", async () => {
    const { runner, planOnce, persist } = setup();
    planOnce("p1", gap(DAY), gap(utc("10-23")));
    let release: (value: unknown) => void = () => undefined;
    persist.generateAndPersistIfCollected.mockReturnValueOnce(
      new Promise((resolve) => (release = resolve)),
    );
    const running = runner.run();
    await new Promise((resolve) => setImmediate(resolve));
    let destroyedDone = false;
    const destroyed = runner.onModuleDestroy().then(() => {
      destroyedDone = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(destroyedDone).toBe(false);
    release({});
    await Promise.all([running, destroyed]);
    expect(persist.generateAndPersistIfCollected).toHaveBeenCalledTimes(1);
  });

  it("종료 중에는 새 tick 과 남은 인원을 시작하지 않는다_n", async () => {
    const { runner, planner, persons, persist } = setup();
    planner.planUnevaluatedFill.mockResolvedValueOnce({
      batches: [
        { personId: "p1", periods: [gap(DAY)] },
        { personId: "p2", periods: [gap(DAY, "day", "p2")] },
      ],
    });
    persist.generateAndPersistIfCollected.mockImplementationOnce(() => {
      void runner.onModuleDestroy();
      return Promise.resolve({});
    });
    await runner.run();
    await runner.run();
    expect(persons.findByIdWithIdentities).toHaveBeenCalledTimes(1);
    expect(persons.findActive).toHaveBeenCalledTimes(1);
  });

  it("tick handler 는 실행을 기다리지 않고 undefined 를 반환한다", () => {
    const run = jest.fn(() => new Promise<void>(() => undefined));
    expect(createCronTickHandler({ run })()).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);
  });

  describe("runBackfill", () => {
    type Deps = ReturnType<typeof setup>;
    const settle = (): Promise<void> =>
      new Promise((resolve) => setImmediate(resolve));
    const WEEKS = [gap(utc("10-11"), "week"), gap(WEEK, "week")];
    const SKIPPED = { totalWindows: 0, triggeredCount: 0, skipped: true };
    const ACTIVE = { evaluation: { active: true } };
    const STARTED = { totalWindows: 52, triggeredCount: 2, skipped: false };
    // 끝난 52 주 중 2 주가 비어 있는 인원.
    const ready = (): Deps => {
      const deps = setup();
      deps.planner.planUnevaluatedFill.mockResolvedValue({
        batches: [{ personId: "p1", periods: WEEKS }],
      });
      return deps;
    };

    it("응답을 먼저 돌려주고 끝난 52 주 중 비어 있는 주만 각자 경계와 config id 로 평가한다", async () => {
      const { runner, planner, resolver, persist, status } = ready();
      let release: (value: string) => void = () => undefined;
      resolver.resolveDefaultConfigId.mockReturnValueOnce(
        new Promise((resolve) => (release = resolve)),
      );
      await expect(runner.runBackfill("p1")).resolves.toEqual({
        personId: "p1",
        ...STARTED,
      });
      expect(persist.generateAndPersistIfCollected).not.toHaveBeenCalled();
      release("cfg");
      await settle();
      const until = [WEEK, utc("10-25")];
      expect(persist.generateAndPersistIfCollected.mock.calls).toEqual(
        WEEKS.map((context, i) => [
          expect.anything(),
          { since: context.periodStart.toJSON(), until: until[i].toJSON() },
          { modelId: "cfg" },
          context,
        ]),
      );
      expect(status.end).toHaveBeenCalledTimes(1);
      expect(status.recordEvaluationRun).not.toHaveBeenCalled();
      expect(planner.planUnevaluatedFill).toHaveBeenCalledWith({
        personIds: ["p1"],
        period: "week",
        scope: "aggregate",
        rangeStart: new Date(utc("10-25").getTime() - 364 * 86_400_000),
        rangeEnd: utc("10-25"),
      });
    });

    it("인원 부재 · 계획 실패는 그대로 전파하고 실행을 시작하지 않는다_n", async () => {
      const { runner, persons, planner, status } = setup();
      const missing = new NotFoundException("ghost");
      persons.findByIdWithIdentities.mockRejectedValueOnce(missing);
      await expect(runner.runBackfill("p1")).rejects.toBe(missing);
      planner.planUnevaluatedFill.mockRejectedValueOnce(new Error("db"));
      await expect(runner.runBackfill("p1")).rejects.toThrow("db");
      expect(status.begin).not.toHaveBeenCalled();
    });

    it("식별자 0 개 · 미평가 주 0 개는 각각 skipped 이고 평가를 시작하지 않는다_n", async () => {
      const { runner, persons, planner, status } = ready();
      persons.findByIdWithIdentities.mockResolvedValueOnce({
        serviceIdentities: [],
      });
      await expect(runner.runBackfill("p1")).resolves.toMatchObject(SKIPPED);
      planner.planUnevaluatedFill.mockResolvedValueOnce({ batches: [] });
      await expect(runner.runBackfill("p1")).resolves.toMatchObject(SKIPPED);
      expect(status.begin).not.toHaveBeenCalled();
    });

    it.each([
      ["tick 실행 중", ({ runner }: Deps) => void runner.run()],
      [
        "다른 평가 활성",
        ({ status }: Deps) => status.snapshot.mockReturnValue(ACTIVE),
      ],
      ["종료 중", ({ runner }: Deps) => void runner.onModuleDestroy()],
    ])("%s 이면 409 다_n", async (_label, arrange) => {
      const deps = ready();
      arrange(deps);
      await expect(deps.runner.runBackfill("p1")).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it("동시 backfill 은 하나만 시작하고 backfill 중 tick 은 실행을 만들지 않는다_n", async () => {
      const { runner, persons, status } = ready();
      const results = await Promise.allSettled([
        runner.runBackfill("p1"),
        runner.runBackfill("p1"),
      ]);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
      await runner.run();
      expect(persons.findActive).not.toHaveBeenCalled();
      expect(status.begin).toHaveBeenCalledTimes(1);
    });

    it.each(["config", "persist"])(
      "%s 실패는 reject 를 남기지 않고 상태를 풀어 새 실행을 허용한다_n",
      async (where) => {
        const { runner, resolver, persist, status } = ready();
        const failing =
          where === "config"
            ? resolver.resolveDefaultConfigId
            : persist.generateAndPersistIfCollected;
        failing.mockRejectedValueOnce(new Error("down"));
        await runner.runBackfill("p1");
        await settle();
        expect(status.end).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalledWith(expect.stringContaining("down"));
        expect(status.recordEvaluationRun).not.toHaveBeenCalled();
        await expect(runner.runBackfill("p1")).resolves.toMatchObject(STARTED);
      },
    );
  });
});
