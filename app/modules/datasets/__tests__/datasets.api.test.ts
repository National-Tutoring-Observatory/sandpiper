import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import type { Project } from "~/modules/projects/projects.types";
import { TeamService } from "~/modules/teams/team";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import "../datasets.api";
import insertMtmDataset from "../services/insertMtmDataset.server";

vi.mock("~/modules/datasets/services/insertMtmDataset.server", () => ({
  default: vi.fn(),
}));

let server: Server | undefined;
let baseUrl: string;
let project: Project;
let cookie: string;

async function insert(as: string | null = cookie) {
  const response = await fetch(
    `${baseUrl}/projects/${project._id}/mtm-dataset`,
    { method: "POST", headers: as ? { cookie: as } : {} },
  );
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  const team = await TeamService.create({ name: "Team" });
  const user = await UserService.create({
    username: "user",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  cookie = await loginUser(user._id);
  project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: team._id,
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

describe("POST /projects/:projectId/mtm-dataset", () => {
  it("requires authentication", async () => {
    const response = await insert(null);
    expect(response.status).toBe(401);
  });

  it("refuses users who cannot update the project", async () => {
    const outsider = await UserService.create({ username: "outsider" });

    const response = await insert(await loginUser(outsider._id));

    expect(response.status).toBe(403);
    expect(insertMtmDataset).not.toHaveBeenCalled();
  });

  it("inserts the dataset and marks the project as set up", async () => {
    const response = await insert();

    expect(response.status).toBe(200);
    expect(insertMtmDataset).toHaveBeenCalledWith({ projectId: project._id });
    expect((await ProjectService.findById(project._id))?.hasSetupProject).toBe(
      true,
    );
  });

  it("returns 409 when the dataset has already been added", async () => {
    await ProjectService.updateById(project._id, { hasMtmDataset: true });

    const response = await insert();

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe(
      "MTM dataset has already been added.",
    );
    expect(insertMtmDataset).not.toHaveBeenCalled();
  });

  it("returns 409 when an upload is already in progress", async () => {
    await ProjectService.updateById(project._id, { isConvertingFiles: true });

    const response = await insert();

    expect(response.status).toBe(409);
    expect(insertMtmDataset).not.toHaveBeenCalled();
  });
});
