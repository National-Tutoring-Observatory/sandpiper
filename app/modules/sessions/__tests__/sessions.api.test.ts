import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import type { Project } from "~/modules/projects/projects.types";
import { TagService } from "~/modules/tags/tag";
import type { Tag } from "~/modules/tags/tags.types";
import { TeamService } from "~/modules/teams/team";
import type { Team } from "~/modules/teams/teams.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import createSessionsFromFiles from "../services/createSessionsFromFiles.server";
import { SessionService } from "../session";
import "../sessions.api";
import type { Session } from "../sessions.types";

vi.mock("~/modules/sessions/services/createSessionsFromFiles.server", () => ({
  default: vi.fn(),
}));

let server: Server | undefined;
let baseUrl: string;
let user: User;
let team: Team;
let project: Project;
let tag: Tag;
let cookie: string;

async function request(
  method: string,
  path: string,
  { body, as = cookie }: { body?: unknown; as?: string | null } = {},
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(as ? { cookie: as } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

function namesOf(sessions: Session[]) {
  return sessions.map((session) => session.name);
}

function createSession(name: string, props: Partial<Session> = {}) {
  return SessionService.create({
    name,
    project: project._id,
    hasConverted: true,
    ...props,
  });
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
  });
  tag = await TagService.create({
    name: "Tag",
    description: "",
    color: "#ff0000",
    team: team._id,
    createdBy: user._id,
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

describe("permissions", () => {
  it("requires authentication", async () => {
    const response = await request("GET", `/projects/${project._id}/sessions`, {
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("refuses users outside the project's team", async () => {
    const outsider = await UserService.create({ username: "outsider" });
    const outsiderCookie = await loginUser(outsider._id);

    for (const [method, path] of [
      ["GET", `/projects/${project._id}/sessions`],
      ["GET", `/projects/${project._id}/sessions-list`],
      ["POST", `/projects/${project._id}/sessions/re-run`],
    ]) {
      const response = await request(method, path, { as: outsiderCookie });
      expect(response.status).toBe(403);
    }
  });

  it("returns 404 for a project that does not exist", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request("GET", `/projects/${id}/sessions`);
      expect(response.status).toBe(404);
    }
  });
});

describe("GET /projects/:projectId/sessions", () => {
  it("lists the project's sessions with search and tag filters", async () => {
    await createSession("alpha.json", { tags: [tag._id] });
    await createSession("beta.json");

    const all = await request("GET", `/projects/${project._id}/sessions`);
    const searched = await request(
      "GET",
      `/projects/${project._id}/sessions?searchValue=beta`,
    );
    const tagged = await request(
      "GET",
      `/projects/${project._id}/sessions?tags=${tag._id}`,
    );

    expect(namesOf(all.body.data)).toEqual(["alpha.json", "beta.json"]);
    expect(namesOf(searched.body.data)).toEqual(["beta.json"]);
    expect(namesOf(tagged.body.data)).toEqual(["alpha.json"]);
  });

  it("rejects malformed tag filters", async () => {
    const response = await request(
      "GET",
      `/projects/${project._id}/sessions?tags=not-an-id`,
    );
    expect(response.status).toBe(400);
  });
});

describe("GET /projects/:projectId/sessions-list", () => {
  it("returns every converted session in the project", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: team._id,
    });
    await createSession("converted.json");
    await createSession("pending.json", { hasConverted: false });
    await SessionService.create({
      name: "other.json",
      project: otherProject._id,
      hasConverted: true,
    });

    const response = await request(
      "GET",
      `/projects/${project._id}/sessions-list`,
    );

    expect(response.body.count).toBe(1);
    expect(namesOf(response.body.data)).toEqual(["converted.json"]);
  });
});

describe("POST /projects/:projectId/sessions/tags", () => {
  it("tags the selected sessions", async () => {
    const session = await createSession("alpha.json");

    const response = await request(
      "POST",
      `/projects/${project._id}/sessions/tags`,
      { body: { sessions: [session._id], tags: [tag._id] } },
    );

    expect(response.status).toBe(200);
    expect((await SessionService.findById(session._id))?.tags).toEqual([
      tag._id,
    ]);
  });

  it("rejects a tag from another team", async () => {
    const session = await createSession("alpha.json");
    const otherTeam = await TeamService.create({ name: "Other Team" });
    const otherTag = await TagService.create({
      name: "Other",
      description: "",
      color: "#ff0000",
      team: otherTeam._id,
      createdBy: user._id,
    });

    const response = await request(
      "POST",
      `/projects/${project._id}/sessions/tags`,
      { body: { sessions: [session._id], tags: [otherTag._id] } },
    );

    expect(response.status).toBe(400);
    expect((await SessionService.findById(session._id))?.tags).toEqual([]);
  });

  it("leaves sessions from other projects untouched", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: team._id,
    });
    const otherSession = await SessionService.create({
      name: "other.json",
      project: otherProject._id,
    });

    await request("POST", `/projects/${project._id}/sessions/tags`, {
      body: { sessions: [otherSession._id], tags: [tag._id] },
    });

    expect((await SessionService.findById(otherSession._id))?.tags).toEqual([]);
  });
});

describe("POST /projects/:projectId/sessions/re-run", () => {
  it("restarts conversion of the project's files", async () => {
    const response = await request(
      "POST",
      `/projects/${project._id}/sessions/re-run`,
    );

    expect(response.status).toBe(200);
    expect(createSessionsFromFiles).toHaveBeenCalledWith({
      projectId: project._id,
      shouldCreateSessionModels: false,
    });
    expect(
      (await ProjectService.findById(project._id))?.isConvertingFiles,
    ).toBe(true);
  });

  it("refuses team members who cannot update the project", async () => {
    const member = await UserService.create({
      username: "member",
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request(
      "POST",
      `/projects/${project._id}/sessions/re-run`,
      { as: await loginUser(member._id) },
    );

    expect(response.status).toBe(403);
    expect(createSessionsFromFiles).not.toHaveBeenCalled();
  });
});
