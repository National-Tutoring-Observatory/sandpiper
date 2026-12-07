import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { AuditService } from "../audit";
import type { AuditRecord } from "../audit.types";
import "../audits.api";

let server: Server | undefined;
let baseUrl: string;
let superAdmin: User;
let cookie: string;

async function request(path: string, as: string | null = cookie) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: as ? { cookie: as } : {},
  });
  return { status: response.status, body: await response.json() };
}

// createdAt has millisecond precision, so space records out to keep their order stable.
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function actionsOf(audits: AuditRecord[]) {
  return audits.map((audit) => audit.action);
}

beforeEach(async () => {
  await clearDocumentDB();

  superAdmin = await UserService.create({
    username: "super",
    role: "SUPER_ADMIN",
  });
  cookie = await loginUser(superAdmin._id);

  await AuditService.create({
    action: "ADD_SUPERADMIN",
    performedBy: superAdmin._id,
    context: { targetUsername: "alice", reason: "Support cover" },
  });
  await tick();
  await AuditService.create({
    action: "REMOVE_SUPERADMIN",
    performedBy: superAdmin._id,
    context: { targetUsername: "bob", reason: "Left the team" },
  });
  await tick();
  await AuditService.createSystem({
    action: "ENABLE_MAINTENANCE",
    context: {},
  });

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

describe("GET /audits", () => {
  it("requires authentication", async () => {
    const response = await request("/audits", null);
    expect(response.status).toBe(401);
  });

  it("refuses users who are not super admins", async () => {
    const regular = await UserService.create({ username: "regular" });

    const response = await request("/audits", await loginUser(regular._id));

    expect(response.status).toBe(403);
  });

  it("lists every audit record, newest first", async () => {
    const response = await request("/audits");

    expect(response.body.count).toBe(3);
    expect(actionsOf(response.body.data)).toEqual([
      "ENABLE_MAINTENANCE",
      "REMOVE_SUPERADMIN",
      "ADD_SUPERADMIN",
    ]);
  });

  it("filters by action", async () => {
    const response = await request(
      "/audits?actions=ADD_SUPERADMIN,REMOVE_SUPERADMIN&sort=createdAt",
    );

    expect(actionsOf(response.body.data)).toEqual([
      "ADD_SUPERADMIN",
      "REMOVE_SUPERADMIN",
    ]);
  });

  it("searches the target user and reason", async () => {
    const byTarget = await request("/audits?searchValue=bob");
    const byReason = await request("/audits?searchValue=support");

    expect(actionsOf(byTarget.body.data)).toEqual(["REMOVE_SUPERADMIN"]);
    expect(actionsOf(byReason.body.data)).toEqual(["ADD_SUPERADMIN"]);
  });

  it("rejects unknown actions", async () => {
    const malformed = await request("/audits?actions=add superadmin");
    const unknown = await request("/audits?actions=ADD_SUPERADMIN,DELETE_ALL");

    expect(malformed.status).toBe(400);
    expect(unknown.status).toBe(400);
  });
});

describe("AuditService", () => {
  it("refuses to store an unknown action", async () => {
    await expect(
      AuditService.createSystem({
        action: "DELETE_ALL" as AuditRecord["action"],
        context: {},
      }),
    ).rejects.toThrow(/DELETE_ALL/);
  });
});
