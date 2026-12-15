import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import type { Project } from "~/modules/projects/projects.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { TeamService } from "../team";
import "../teams.api";
import type { Team } from "../teams.types";

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let member: User;
let memberCookie: string;

async function request(
  method: string,
  path: string,
  { body, as = memberCookie }: { body?: unknown; as?: string | null } = {},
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

function namesOf(projects: Project[]) {
  return projects.map((project) => project.name);
}

beforeEach(async () => {
  await clearDocumentDB();

  team = await TeamService.create({ name: "Team" });
  member = await UserService.create({
    username: "member",
    teams: [{ team: team._id, role: "MEMBER" }],
  });
  memberCookie = await loginUser(member._id);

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
    const response = await request("GET", `/teams/${team._id}/projects`, {
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("refuses users outside the team", async () => {
    const outsider = await UserService.create({ username: "outsider" });
    const cookie = await loginUser(outsider._id);

    const list = await request("GET", `/teams/${team._id}/projects`, {
      as: cookie,
    });
    const create = await request("POST", `/teams/${team._id}/projects`, {
      body: { name: "New" },
      as: cookie,
    });

    expect(list.status).toBe(403);
    expect(create.status).toBe(403);
    expect(await ProjectService.find({ match: { team: team._id } })).toEqual(
      [],
    );
  });
});

describe("GET /teams/:teamId/projects", () => {
  it("lists the team's projects with search", async () => {
    const other = await TeamService.create({ name: "Other" });
    await ProjectService.create({ name: "Alpha", team: team._id });
    await ProjectService.create({ name: "Beta", team: team._id });
    await ProjectService.create({ name: "Gamma", team: other._id });

    const all = await request("GET", `/teams/${team._id}/projects`);
    const searched = await request(
      "GET",
      `/teams/${team._id}/projects?searchValue=bet`,
    );

    expect(namesOf(all.body.data)).toEqual(["Alpha", "Beta"]);
    expect(namesOf(searched.body.data)).toEqual(["Beta"]);
  });
});

describe("POST /teams/:teamId/projects", () => {
  it("creates a project in the team", async () => {
    const response = await request("POST", `/teams/${team._id}/projects`, {
      body: { name: "  New project  " },
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      name: "New project",
      team: team._id,
      createdBy: member._id,
    });
  });

  it("rejects a name already used in the team, ignoring case", async () => {
    await ProjectService.create({ name: "Existing", team: team._id });

    const response = await request("POST", `/teams/${team._id}/projects`, {
      body: { name: "existing" },
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe(
      "A project with this name already exists",
    );
  });

  it("allows a name used in another team", async () => {
    const other = await TeamService.create({ name: "Other" });
    await ProjectService.create({ name: "Shared", team: other._id });

    const response = await request("POST", `/teams/${team._id}/projects`, {
      body: { name: "Shared" },
    });

    expect(response.status).toBe(200);
  });

  it("rejects a blank name", async () => {
    const response = await request("POST", `/teams/${team._id}/projects`, {
      body: { name: "   " },
    });
    expect(response.status).toBe(400);
  });
});
