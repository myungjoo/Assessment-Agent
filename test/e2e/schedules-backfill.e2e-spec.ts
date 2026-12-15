// schedules-backfill.e2e-spec.ts — POST /api/schedules/backfill/:personId 의 HTTP 계약 · RBAC · 실제
// 평가 경로 배선 e2e (T-1958 · T-2100, REQ-027). 실 network 0 — 식별자 있는 인원은 LLM 설정 없이
// 불러 수집 전에 끝나고, 나머지는 실행 전에 끝난다. 실 DB(ADR-0004), CI 의 pnpm test:e2e 에서 실행.
import type { INestApplication } from "@nestjs/common";
import request from "supertest";

import { PrismaService } from "../../src/persistence/prisma.service";
import {
  buildAuthCookie,
  createAuthenticatedE2EApp,
  type AuthenticatedE2EContext,
} from "../helpers/auth-e2e-helper";
import { truncateAll } from "../helpers/db-truncate";

// runner 의 계획 범위 — 끝난 최근 52 주(1년치).
const EXPECTED_WINDOWS = 52;

const backfillUrl = (personId: string): string =>
  `/api/schedules/backfill/${personId}`;

describe("E2E: POST /api/schedules/backfill/:personId (T-1958, REQ-027)", () => {
  let ctx: AuthenticatedE2EContext;
  let app: INestApplication;
  let prisma: PrismaService;
  // RBAC actor token — User(403 tier 미달 검증) / Admin(202 · skip · 404 검증).
  let userCookie: string;
  let adminCookie: string;

  beforeAll(async () => {
    ctx = await createAuthenticatedE2EApp([
      { role: "User", email: "backfill-user-actor@e2e.test" },
      { role: "Admin", email: "backfill-admin-actor@e2e.test" },
    ]);
    app = ctx.app;
    prisma = ctx.prisma;
    userCookie = buildAuthCookie(ctx.tokens["backfill-user-actor@e2e.test"]);
    adminCookie = buildAuthCookie(ctx.tokens["backfill-admin-actor@e2e.test"]);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  // 백그라운드 평가 실행이 끝날 때까지(최대 10 초) GET /api/run-status 를 본다.
  async function waitIdle(): Promise<void> {
    for (let i = 0; i < 200; i += 1) {
      const response = await request(app.getHttpServer())
        .get("/api/run-status")
        .set("Cookie", userCookie);
      if (response.body.evaluation.active === false) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("backfill 실행이 10 초 안에 끝나지 않았다");
  }

  afterEach(async () => {
    await waitIdle();
    await truncateAll(prisma);
  });

  // "Person" TRUNCATE ... CASCADE 가 Assessment · ServiceIdentity 까지 함께 비운다.
  async function seedPerson(withIdentity = false): Promise<{ id: string }> {
    return prisma.person.create({
      data: {
        fullName: "백필대상",
        email: `backfill-${Date.now()}-${Math.random()}@example.test`,
        ...(withIdentity && {
          serviceIdentities: {
            create: [{ service: "github", externalId: "backfill-kim" }],
          },
        }),
      },
    });
  }

  // T-2100 regression: 옛 구현은 LLM 평가 없이 점수 0 · 빈 평가문 row 52 건을 만들었다.

  it("Admin 쿠키 + 식별자 있는 인원 시 202 + 52/52 시작, LLM 설정이 없으면 Assessment 0 건 (happy + regression)", async () => {
    await prisma.llmDefaultProvider.deleteMany();
    await prisma.llmProviderConfig.deleteMany();
    const person = await seedPerson(true);

    const response = await request(app.getHttpServer())
      .post(backfillUrl(person.id))
      .set("Cookie", adminCookie)
      .send();

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      personId: person.id,
      totalWindows: EXPECTED_WINDOWS,
      triggeredCount: EXPECTED_WINDOWS,
      skipped: false,
    });

    await waitIdle();
    expect(await prisma.assessment.count()).toBe(0);
  });

  it("식별자 없는 인원 시 202 + skipped true(0/0) + Assessment 0 건 (branch)", async () => {
    const person = await seedPerson();

    const response = await request(app.getHttpServer())
      .post(backfillUrl(person.id))
      .set("Cookie", adminCookie)
      .send();

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      personId: person.id,
      totalWindows: 0,
      triggeredCount: 0,
      skipped: true,
    });
    expect(await prisma.assessment.count()).toBe(0);
  });

  // -- 401 (인증 부재) negative --

  it("cookie 부재 시 401 + Assessment 미생성 (negative — JwtAuthGuard)", async () => {
    const person = await seedPerson();

    const response = await request(app.getHttpServer())
      .post(backfillUrl(person.id))
      .send();

    expect(response.status).toBe(401);
    expect(await prisma.assessment.count()).toBe(0);
  });

  // -- 403 (tier 미달) negative --

  it("User role 쿠키 시 403 + Assessment 미생성 (negative — Admin+ tier 미달, RolesGuard)", async () => {
    const person = await seedPerson();

    const response = await request(app.getHttpServer())
      .post(backfillUrl(person.id))
      .set("Cookie", userCookie)
      .send();

    expect(response.status).toBe(403);
    expect(await prisma.assessment.count()).toBe(0);
  });

  // -- 404 (Person 부재) negative — runner fail-fast 전파 --

  it("존재하지 않는 personId 시 404 + envelope + Assessment 미생성 (negative — findByIdWithIdentities NotFoundException raw forward)", async () => {
    const response = await request(app.getHttpServer())
      .post(backfillUrl("nonexistent-person-id"))
      .set("Cookie", adminCookie)
      .send();

    expect(response.status).toBe(404);
    // 응답 body 를 삼키지 않고 그대로 전파하는지 확인.
    expect(response.body.statusCode).toBe(404);
    expect(response.body.error).toBe("Not Found");
    expect(await prisma.assessment.count()).toBe(0);
  });
});
