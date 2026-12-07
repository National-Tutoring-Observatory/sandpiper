import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import type { Project } from "~/modules/projects/projects.types";
import { TagService } from "~/modules/tags/tag";
import { TeamService } from "~/modules/teams/team";
import type { Team } from "~/modules/teams/teams.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import processUploadedFiles from "../../uploads/services/processUploadedFiles.server";
import { FileService } from "../file";
import "../files.api";

vi.mock("~/modules/uploads/services/processUploadedFiles.server", () => ({
  default: vi.fn(),
}));

let server: Server | undefined;
let baseUrl: string;
let user: User;
let team: Team;
let project: Project;
let cookie: string;

async function request(
  method: string,
  path: string,
  { body, as = cookie }: { body?: FormData; as?: string | null } = {},
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: as ? { cookie: as } : {},
    body,
  });
  return { status: response.status, body: await response.json() };
}

function uploadForm(tags: string[] = []) {
  const form = new FormData();
  form.append("body", JSON.stringify({ tags }));
  form.append(
    "files",
    new File(["session_id,role\ns1,Tutor"], "sessions.csv", {
      type: "text/csv",
    }),
  );
  return form;
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  team = await TeamService.create({ name: "Team" });
  user = await UserService.create({
    username: "user",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  cookie = await loginUser(user._id);
  project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: team._id,
    hasSetupProject: false,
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

describe("GET /projects/:projectId/files", () => {
  it("requires authentication", async () => {
    const response = await request("GET", `/projects/${project._id}/files`, {
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("refuses users outside the project's team", async () => {
    const outsider = await UserService.create({ username: "outsider" });

    const response = await request("GET", `/projects/${project._id}/files`, {
      as: await loginUser(outsider._id),
    });

    expect(response.status).toBe(403);
  });

  it("returns 404 for a project that does not exist", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request("GET", `/projects/${id}/files`);
      expect(response.status).toBe(404);
    }
  });

  it("lists the project's files with search", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: team._id,
    });
    await FileService.create({ name: "alpha.json", project: project._id });
    await FileService.create({ name: "beta.json", project: project._id });
    await FileService.create({ name: "gamma.json", project: otherProject._id });

    const all = await request(
      "GET",
      `/projects/${project._id}/files?sort=name`,
    );
    const searched = await request(
      "GET",
      `/projects/${project._id}/files?searchValue=beta`,
    );

    expect(all.body.data.map((f: { name: string }) => f.name)).toEqual([
      "alpha.json",
      "beta.json",
    ]);
    expect(searched.body.data.map((f: { name: string }) => f.name)).toEqual([
      "beta.json",
    ]);
  });
});

describe("POST /projects/:projectId/files", () => {
  it("processes the uploaded files with their tags", async () => {
    const tag = await TagService.create({
      name: "Tag",
      description: "",
      color: "#ff0000",
      team: team._id,
      createdBy: user._id,
    });

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: uploadForm([tag._id]),
    });

    expect(response.status).toBe(200);
    const [[args]] = vi.mocked(processUploadedFiles).mock.calls;
    expect(args).toMatchObject({
      projectId: project._id,
      team: team._id,
      userId: user._id,
      tags: [tag._id],
    });
    expect(args.files).toHaveLength(1);
    expect(args.files[0].originalName).toBe("sessions.csv");
    expect(args.files[0].buffer.toString("utf8")).toBe(
      "session_id,role\ns1,Tutor",
    );
    expect((await ProjectService.findById(project._id))?.hasSetupProject).toBe(
      true,
    );
  });

  it("refuses users who cannot update the project", async () => {
    const outsider = await UserService.create({ username: "outsider" });

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: uploadForm(),
      as: await loginUser(outsider._id),
    });

    expect(response.status).toBe(403);
    expect(processUploadedFiles).not.toHaveBeenCalled();
  });

  it("rejects a request without files", async () => {
    const form = new FormData();
    form.append("body", JSON.stringify({ tags: [] }));

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: form,
    });

    expect(response.status).toBe(400);
    expect(processUploadedFiles).not.toHaveBeenCalled();
  });

  it("rejects a tag from another team", async () => {
    const otherTeam = await TeamService.create({ name: "Other Team" });
    const otherTeamTag = await TagService.create({
      name: "Other tag",
      description: "",
      color: "#ff0000",
      team: otherTeam._id,
      createdBy: user._id,
    });

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: uploadForm([otherTeamTag._id]),
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Invalid tags");
    expect(processUploadedFiles).not.toHaveBeenCalled();
  });

  it("returns 409 when an upload is already in progress", async () => {
    await ProjectService.updateById(project._id, { isUploadingFiles: true });

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: uploadForm(),
    });

    expect(response.status).toBe(409);
    expect(processUploadedFiles).not.toHaveBeenCalled();
  });

  it("returns the error when file processing fails", async () => {
    vi.mocked(processUploadedFiles).mockRejectedValueOnce(
      new Error("Unsupported file type"),
    );

    const response = await request("POST", `/projects/${project._id}/files`, {
      body: uploadForm(),
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "File processing failed: Unsupported file type",
    );
    expect((await ProjectService.findById(project._id))?.hasSetupProject).toBe(
      false,
    );
  });
});
