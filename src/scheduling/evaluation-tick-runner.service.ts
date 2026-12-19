// EvaluationTickRunnerService — cron tick · manual trigger · 1 년치 backfill 이 공유하는 실행
// (ADR-0042 §Decision 2, README 50 · 64 · 72~74 행). 활성 인원의 닫힌 기간 미평가 좌표를
// 기존 경로(planner → generateAndPersistIfCollected)로 순차 평가한다.
import {
  ConflictException,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";

import type { EvaluationPersistContext } from "../assessment-evaluation/domain/evaluation-result.persist.mapper";
import { EvaluationUnevaluatedFillPlanner } from "../assessment-evaluation/evaluation-unevaluated-fill-planner.service";
import { PeriodBridgeAdminPersistService } from "../assessment-evaluation/period-bridge-admin-persist.service";
import { getKstPeriodRangeByPeriod } from "../common/period-boundary";
import { LlmProviderConfigResolver } from "../llm/llm-provider-config-resolver.service";
import { RunStatusService } from "../run-status/run-status.service";
import type { PersonWithIdentities } from "../user/person.repository";
import { PersonService } from "../user/person.service";

// BackfillRunResult — runBackfill 의 반환 요약 (POST /api/schedules/backfill/:personId 202 본문).
// 평가는 백그라운드로 진행되므로 시작 시점의 요약만 담는다.
export interface BackfillRunResult {
  personId: string;
  // 대상 기간 길이(끝난 최근 52 주). skipped 면 0.
  totalWindows: number;
  // 이번에 평가를 시작한 미평가 주 수. skipped 면 0.
  triggeredCount: number;
  // 식별자가 없거나 미평가 주가 없어 실행하지 않았으면 true.
  skipped: boolean;
}

// README 61~62 행: 진행 중인 기간은 평가하지 않는다. 일은 최근 7 일, 주 · 월은 직전 1 개.
const CLOSED_WINDOWS = [
  { period: "day", count: 7 },
  { period: "week", count: 1 },
  { period: "month", count: 1 },
];
// README 50 행: 새 인원의 1 년치 활동 — 끝난 최근 52 주.
const BACKFILL_WEEKS = 52;
const BACKFILL_WINDOW = { period: "week", count: BACKFILL_WEEKS };

const emptyTally = () => ({
  evaluated: 0,
  skipped: 0,
  failed: 0,
  incomplete: [] as IncompleteRecord[],
});
type IncompleteRecord = Parameters<
  RunStatusService["recordEvaluationRun"]
>[0]["incomplete"][number];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// cron · manual 공용 tick handler. POST 는 즉시 202 여야 하므로 실행을 기다리지 않는다.
export function createCronTickHandler(
  runner: Pick<EvaluationTickRunnerService, "run">,
): () => void {
  return () => {
    void runner.run();
  };
}

@Injectable()
export class EvaluationTickRunnerService implements OnModuleDestroy {
  private readonly logger = new Logger(EvaluationTickRunnerService.name);
  private current: Promise<void> | null = null;
  private stopping = false;
  private tally = emptyTally();

  constructor(
    private readonly resolver: LlmProviderConfigResolver,
    private readonly persons: PersonService,
    private readonly planner: EvaluationUnevaluatedFillPlanner,
    private readonly persist: PeriodBridgeAdminPersistService,
    private readonly runStatus: RunStatusService,
  ) {}

  /**
   * tick 1 회 실행. 절대 reject 하지 않는다 — cron callback 의 reject 는 unhandled 가 된다.
   * 인원 수에 비례해 오래 걸리므로 호출자는 기다리지 않는다. 실행 중 재호출은 무시한다.
   */
  run(): Promise<void> {
    if (this.stopping) {
      return Promise.resolve();
    }
    if (this.current !== null) {
      this.logger.warn("이전 평가 실행이 진행 중이라 이번 tick 을 건너뛴다");
      return this.current;
    }
    this.current = this.execute().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  /**
   * 한 인원의 끝난 최근 52 주 중 미평가 주만 평가하는 실행을 시작하고 바로 돌아온다
   * (다시 부르면 빠진 주만 이어서 채운다). 인원 부재 404, 실행 중 · 종료 중 409.
   */
  async runBackfill(personId: string): Promise<BackfillRunResult> {
    const person = await this.persons.findByIdWithIdentities(personId);
    const [batch] = await this.planWindow([personId], BACKFILL_WINDOW);
    const coordinates = batch?.periods ?? [];
    if (person.serviceIdentities.length === 0 || coordinates.length === 0) {
      return { personId, totalWindows: 0, triggeredCount: 0, skipped: true };
    }
    // 이 검사와 current 대입 사이에 await 를 두지 않는다 (동시 요청 중 하나만 시작).
    if (
      this.stopping ||
      this.current !== null ||
      this.runStatus.snapshot().evaluation.active
    ) {
      throw new ConflictException(
        "다른 평가 실행이 진행 중이거나 서버가 종료 중입니다. 잠시 뒤 다시 시도해 주세요.",
      );
    }
    this.current = this.executeBackfill(personId, coordinates).finally(() => {
      this.current = null;
    });
    const [totalWindows, triggeredCount] = [BACKFILL_WEEKS, coordinates.length];
    return { personId, totalWindows, triggeredCount, skipped: false };
  }

  // app 종료 시 새 좌표 진입을 막고 진행 중 좌표까지만 기다린다.
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.current;
  }

  private async execute(): Promise<void> {
    this.runStatus.begin("evaluation");
    this.tally = emptyTally();
    try {
      // gateway 는 difficulty 가 없으면 options.modelId 를 config id 로 조회한다 (T-2091).
      const configId = await this.resolver.resolveDefaultConfigId();
      const persons = await this.persons.findActive();
      if (persons.length === 0) {
        this.logger.log("평가 실행 완료: 활성 인원 없음");
        return;
      }
      const gaps = await this.planGaps(persons.map((person) => person.id));
      for (const [personId, coordinates] of gaps) {
        if (this.stopping) {
          this.logger.warn("app 종료로 평가 실행을 중단한다");
          return;
        }
        await this.fillPerson(personId, coordinates, configId);
      }
      this.logger.log(
        `평가 실행 완료: evaluated=${this.tally.evaluated} skipped=${this.tally.skipped} failed=${this.tally.failed}`,
      );
    } catch (error) {
      this.tally.failed += 1;
      this.logger.error(`평가 실행 중단: ${errorMessage(error)}`);
    } finally {
      this.runStatus.end("evaluation");
      this.recordRun();
    }
  }

  // 절대 reject 하지 않는다. ADR-0060 §Decision 6 의 기록 대상이 아니라 기록하지 않는다.
  private async executeBackfill(
    personId: string,
    coordinates: EvaluationPersistContext[],
  ): Promise<void> {
    this.runStatus.begin("evaluation");
    this.tally = emptyTally();
    try {
      const configId = await this.resolver.resolveDefaultConfigId();
      await this.fillPerson(personId, coordinates, configId);
      this.logger.log(
        `backfill 완료: personId=${personId} evaluated=${this.tally.evaluated} skipped=${this.tally.skipped} failed=${this.tally.failed}`,
      );
    } catch (error) {
      this.logger.error(`backfill 중단: ${errorMessage(error)}`);
    } finally {
      this.runStatus.end("evaluation");
    }
  }

  // 관측 기록 실패가 run() 의 절대 reject 안 함 계약을 깨지 않게 한다.
  private recordRun(): void {
    try {
      this.runStatus.recordEvaluationRun({
        source: "tick",
        evaluatedCount: this.tally.evaluated,
        skippedCount: this.tally.skipped,
        failedCount: this.tally.failed,
        incomplete: this.tally.incomplete,
      });
    } catch (error) {
      this.logger.error(`평가 실행 기록 실패: ${errorMessage(error)}`);
    }
  }

  // person 별 미평가 좌표. 한 기간 축의 계획 실패는 그 축만 포기한다.
  private async planGaps(
    personIds: string[],
  ): Promise<Map<string, EvaluationPersistContext[]>> {
    const now = new Date();
    const gaps = new Map<string, EvaluationPersistContext[]>();
    for (const window of CLOSED_WINDOWS) {
      try {
        for (const { personId, periods } of await this.planWindow(
          personIds,
          window,
          now,
        )) {
          gaps.set(personId, [...(gaps.get(personId) ?? []), ...periods]);
        }
      } catch (error) {
        this.tally.failed += 1;
        this.logger.error(
          `미평가 계획 실패: period=${window.period} — ${errorMessage(error)}`,
        );
      }
    }
    return gaps;
  }

  // 진행 중 기간을 뺀 직전 count 개 기간의 미평가 좌표. 계획 실패는 그대로 던진다.
  private async planWindow(
    personIds: string[],
    { period, count }: { period: string; count: number },
    now = new Date(),
  ) {
    const rangeEnd = getKstPeriodRangeByPeriod(period, now).start;
    let rangeStart = rangeEnd;
    for (let i = 0; i < count; i += 1) {
      const lastMs = new Date(rangeStart.getTime() - 1);
      rangeStart = getKstPeriodRangeByPeriod(period, lastMs).start;
    }
    const plan = await this.planner.planUnevaluatedFill({
      personIds,
      period,
      scope: "aggregate",
      rangeStart,
      rangeEnd,
    });
    return plan.batches;
  }

  private async fillPerson(
    personId: string,
    coordinates: EvaluationPersistContext[],
    configId: string,
  ): Promise<void> {
    let person: PersonWithIdentities;
    try {
      person = await this.persons.findByIdWithIdentities(personId);
    } catch (error) {
      this.tally.failed += coordinates.length;
      this.logger.error(
        `인원 평가 준비 실패: personId=${personId} — ${errorMessage(error)}`,
      );
      return;
    }

    // 빈 평가 row 는 first-write-wins 때문에 식별자가 추가된 뒤의 평가를 영구히 막는다.
    if (person.serviceIdentities.length === 0) {
      this.tally.skipped += coordinates.length;
      return;
    }

    for (const context of coordinates) {
      if (this.stopping) {
        return;
      }
      try {
        const { start, end } = getKstPeriodRangeByPeriod(
          context.period,
          context.periodStart,
        );
        const persisted = await this.persist.generateAndPersistIfCollected(
          person,
          { since: start.toISOString(), until: end.toISOString() },
          { modelId: configId },
          context,
        );
        this.tally[persisted === null ? "skipped" : "evaluated"] += 1;
        if (persisted === null) {
          this.tally.incomplete.push({
            personId,
            period: context.period,
            scope: context.scope,
            periodStart: new Date(context.periodStart).toISOString(),
          });
        }
      } catch (error) {
        this.tally.failed += 1;
        this.logger.error(
          `좌표 평가 실패: personId=${personId} period=${context.period} periodStart=${String(context.periodStart)} — ${errorMessage(error)}`,
        );
      }
    }
  }
}
