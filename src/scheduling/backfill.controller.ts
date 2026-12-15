// BackfillController — 새 인원의 1 년치 평가 REST 진입점 (T-0421 · T-2100, R-50 / REQ-027).
//
// endpoint:
//   - POST /api/schedules/backfill/:personId → EvaluationTickRunnerService.runBackfill(personId).
//     끝난 최근 52 주 중 미평가 주의 LLM 평가 실행을 백그라운드로 시작하고, 기다리지 않은 채
//     BackfillRunResult({ personId, totalWindows, triggeredCount, skipped }) 를 202 로 돌려준다.
//     식별자가 없거나 미평가 주가 없으면 실행 없이 skipped:true 다. 이미 평가된 주는 건너뛰므로
//     다시 부르면 빠진 주만 이어서 채운다. 요청 본문 없음.
//
// cron · 수동 실행과 같은 평가 경로를 쓴다 (ADR-0042 43~44 행). controller 는 위임만 하고
// runner 의 예외를 변환하지 않는다 — 인원 부재 404, 다른 평가 실행 중 · 종료 중 409.
//
// RBAC — Admin+ tier (CronScheduleController 와 같다). `@UseGuards(JwtAuthGuard, RolesGuard)`
// + `@Roles("Admin")`: Admin / SuperAdmin 통과, User 403, 인증 부재 401.
import { Controller, HttpCode, Param, Post, UseGuards } from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";

import type { BackfillRunResult } from "./backfill-runner.service";
import { EvaluationTickRunnerService } from "./evaluation-tick-runner.service";

@Controller("api/schedules")
export class BackfillController {
  constructor(private readonly runner: EvaluationTickRunnerService) {}

  // POST /api/schedules/backfill/:personId — Admin 이 한 인원의 1 년치 평가를 시작한다.
  // :personId 형식 검증은 하지 않는다 — 부재 인원은 runner 가 404 로 거부한다.
  @Post("backfill/:personId")
  @HttpCode(202)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("Admin")
  async backfill(
    @Param("personId") personId: string,
  ): Promise<BackfillRunResult> {
    return this.runner.runBackfill(personId);
  }
}
