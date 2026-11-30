import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import { SessionService } from "~/modules/sessions/session";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import createTestRun from "../../../../test/helpers/createTestRun";
import loginUser from "../../../../test/helpers/loginUser";
import "../annotations.api";

vi.mock("~/modules/storage/helpers/getStorageAdapter", () => ({
  default: () => ({
    download: vi.fn().mockResolvedValue("/tmp/mocked-path"),
    upload: vi.fn(),
  }),
}));

vi.mock("fs-extra", () => ({
  default: {
    readJSON: vi.fn(async () => ({
      transcript: [{ _id: "u1", annotations: [{ _id: "a1" }] }],
    })),
  },
}));

let server: Server | undefined;
let baseUrl: string;
let cookie: string;
let votePath: string;

beforeEach(async () => {
  await clearDocumentDB();
  const teamId = new Types.ObjectId().toString();
  const user = await UserService.create({
    username: "member",
    teams: [{ team: teamId, role: "MEMBER" }],
  });
  cookie = await loginUser(user._id);
  const project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: teamId,
  });
  const session = await SessionService.create({
    name: "session.json",
    project: project._id,
  });
  const run = await createTestRun({ name: "Run", project: project._id });
  votePath = `/annotations/${run._id}/${session._id}/u1/0`;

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

function put(path: string, data: unknown, headers: Record<string, string>) {
  return fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(data),
  });
}

describe("annotations api", () => {
  it("records a vote", async () => {
    const response = await put(
      votePath,
      { markedAs: "DOWN_VOTED" },
      { cookie },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.markedAs).toBe("DOWN_VOTED");
  });

  it("rejects an unknown vote value", async () => {
    const response = await put(votePath, { markedAs: "MAYBE" }, { cookie });
    expect(response.status).toBe(400);
  });

  it("returns 401 without a session", async () => {
    const response = await put(votePath, { markedAs: "UP_VOTED" }, {});
    expect(response.status).toBe(401);
  });
});
