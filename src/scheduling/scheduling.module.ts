// SchedulingModule — P7 동적 cron 스케줄링의 NestJS 배선 module(T-0413/T-0414, ADR-0042
// §Decision 2, P7 ③ slice 1·2, REQ-039). CronScheduleService 를 provider/export 로
// 등록하고(T-0413), slice 2(T-0414) 에서 CronScheduleController 와 CRON_TICK_HANDLER
// provider 를 추가해 Admin 런타임 cron 지정 REST 진입점을 배선한다.
//
// ScheduleModule.forRoot() 는 AppModule(전역)에 이미 있으므로(T-0412, app.module.ts)
// 본 module 에서 재import 하지 않는다 — 전역 provider SchedulerRegistry 를 그대로
// 주입받는다(중복 forRoot 는 registry 중복 인스턴스 risk). 본 module 의 AppModule
// import 배선(런타임 활성화)은 5 파일 cap 보호 위해 별도 micro-task 로 분리한다
// (T-0414 §Out of Scope — AppModule import).
import { Module } from "@nestjs/common";

import { AssessmentCollectionModule } from "../assessment-collection/assessment-collection.module";
import { AssessmentEvaluationModule } from "../assessment-evaluation/assessment-evaluation.module";
import { LlmModule } from "../llm/llm.module";
import { RunStatusModule } from "../run-status/run-status.module";
import { UserModule } from "../user/user.module";

import { BackfillController } from "./backfill.controller";
import {
  CRON_TICK_HANDLER,
  CronScheduleController,
} from "./cron-schedule.controller";
import { CronScheduleService } from "./cron-schedule.service";
import {
  createCronTickHandler,
  EvaluationTickRunnerService,
} from "./evaluation-tick-runner.service";
import { RecentDeletionRunnerService } from "./recent-deletion-runner.service";
import { RecentDeletionController } from "./recent-deletion.controller";

// cron tick · manual trigger 공용 handler (기다리지 않음 — createCronTickHandler 참조).
const cronTickHandlerProvider = {
  provide: CRON_TICK_HANDLER,
  useFactory: createCronTickHandler,
  inject: [EvaluationTickRunnerService],
};

@Module({
  // AssessmentCollectionModule import — T-0419 에서 옛 backfill runner 의 의존으로 들어왔다.
  // 그 runner 는 T-2101 에서 등록 해제됐고, 이 import 가 아직 필요한지는 후속 slice 에서 본다.
  // Evaluation · User · Llm · RunStatus 는 EvaluationTickRunnerService 의 의존이다.
  // 모두 scheduling 을 참조하지 않는 단방향이라 forwardRef 불요.
  // ScheduleModule.forRoot()(전역, app.module.ts)는 그대로 재import 하지 않는다.
  imports: [
    AssessmentCollectionModule,
    AssessmentEvaluationModule,
    UserModule,
    LlmModule,
    RunStatusModule,
  ],
  // BackfillController(T-0421, P7 ⑤ slice 2 후속 b) — manual backfill REST 진입점.
  // T-2100 부터 providers 에 있는 EvaluationTickRunnerService 를 inject 받아 runBackfill 을
  // 호출한다(새 provider 0 — controller 등록만). cron endpoint 와 별도 controller 로
  // 분리해 단일 책임 유지(같은 prefix `api/schedules`, 클래스만 분리).
  // RecentDeletionController(T-0428, P7 ⑤ slice 2 후속 b) — 최근 N일 재수집 REST 진입점.
  // 이미 providers/exports 에 있는 RecentDeletionRunnerService 를 inject 받아 POST 는
  // startRefresh 로 재수집을 시작하고(202), GET 은 refreshStatus 로 진행 상태를 돌려준다
  // (새 provider 0 — controller 등록만).
  // BackfillController 와 같은 prefix `api/schedules`, 클래스만 분리해 단일 책임 유지.
  controllers: [
    CronScheduleController,
    BackfillController,
    RecentDeletionController,
  ],
  // EvaluationTickRunnerService — cron tick 평가와 신규 인원 1년치 backfill(runBackfill,
  // T-2100) 을 함께 맡는다. 옛 BackfillRunnerService 와 그 판정자는 T-2101 에서 등록 해제.
  providers: [
    CronScheduleService,
    EvaluationTickRunnerService,
    cronTickHandlerProvider,
    // RecentDeletionRunnerService(T-0427, 재설계 T-2069) — 최근 N일 재수집 runner. 어제까지의
    // 닫힌 days 일에서 대상 row 를 좌표(인원 · 기간)로 찾아 다시 수집 · 평가한 뒤 좌표별로
    // 교체한다. 저장본을 먼저 지우지 않으므로 수집 실패 좌표의 이전 row 는 남는다.
    RecentDeletionRunnerService,
  ],
  // CronScheduleService 외에 RecentDeletionRunnerService 도 export 한다.
  // 현재 module 밖 소비처는 없고, 같은 module 의 RecentDeletionController 가 inject 한다.
  exports: [CronScheduleService, RecentDeletionRunnerService],
})
export class SchedulingModule {}
