import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { MigrationRunService } from "../migrationRun";
import "../migrations.api";
import { getAllMigrations } from "../registry";

const addJob = vi.fn();
vi.mock("~/modules/queues/helpers/getQueue", () => ({
  default: () => ({ add: addJob }),
}));

let server: Server | undefined;
let baseUrl: string;
let superAdmin: User;
let cookie: string;

async function request(
  method: string,
  path: string,
  as: string | null = cookie,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: as ? { cookie: as } : {},
  });
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  superAdmin = await UserService.create({
    username: "super",
    role: "SUPER_ADMIN",
  });
  cookie = await loginUser(superAdmin._id);

  const app = express();
  getApis(app);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

describe("permissions", () => {
  it("requires authentication", async () => {
    const response = await request("GET", "/migrations", null);
    expect(response.status).toBe(401);
  });

  it("refuses users who are not super admins", async () => {
    const regular = await UserService.create({ username: "regular" });
    const regularCookie = await loginUser(regular._id);
    const [migration] = await getAllMigrations();

    const list = await request("GET", "/migrations", regularCookie);
    const run = await request(
      "POST",
      `/migrations/${migration.id}/runs`,
      regularCookie,
    );

    expect(list.status).toBe(403);
    expect(run.status).toBe(403);
    expect(addJob).not.toHaveBeenCalled();
  });
});

describe("GET /migrations", () => {
  it("lists every migration with its status", async () => {
    const migrations = await getAllMigrations();
    await MigrationRunService.create({
      migrationId: migrations[0].id,
      triggeredBy: superAdmin._id,
      jobId: "job-1",
    });

    const response = await request("GET", "/migrations");

    expect(response.body.data).toHaveLength(migrations.length);
    expect(response.body.data[0]).toMatchObject({
      id: migrations[0].id,
      status: "running",
    });
    expect(response.body.data[1].status).toBe("pending");
  });
});

describe("POST /migrations/:migrationId/runs", () => {
  it("queues the migration", async () => {
    const [migration] = await getAllMigrations();

    const response = await request("POST", `/migrations/${migration.id}/runs`);

    expect(response.status).toBe(200);
    expect(addJob).toHaveBeenCalledWith("RUN_MIGRATION", {
      migrationId: migration.id,
      userId: superAdmin._id,
      props: { event: "migration:update", task: migration.id },
    });
  });

  it("returns 404 for a migration that does not exist", async () => {
    const response = await request("POST", "/migrations/not-a-migration/runs");

    expect(response.status).toBe(404);
    expect(addJob).not.toHaveBeenCalled();
  });
});
