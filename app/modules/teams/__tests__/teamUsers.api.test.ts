import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { AuditService } from "~/modules/audits/audit";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { TeamService } from "../team";
import "../teams.api";
import type { Team } from "../teams.types";

const addJob = vi.fn();
vi.mock("~/modules/queues/helpers/getQueue", () => ({
  default: () => ({ add: addJob }),
}));

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let admin: User;
let adminCookie: string;

async function request(
  method: string,
  path: string,
  { body, as = adminCookie }: { body?: unknown; as?: string | null } = {},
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

async function createUser(username: string, props: Partial<User> = {}) {
  const user = await UserService.create({ username, teams: [], ...props });
  return { user, cookie: await loginUser(user._id) };
}

async function teamsOf(userId: string) {
  return (await UserService.findById(userId))?.teams.map(({ team, role }) => ({
    team,
    role,
  }));
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  team = await TeamService.create({ name: "Team" });
  ({ user: admin, cookie: adminCookie } = await createUser("admin", {
    teams: [{ team: team._id, role: "ADMIN" }],
  }));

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
    const response = await request("GET", `/teams/${team._id}/users`, {
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("refuses team members who are not admins", async () => {
    const { user: member, cookie } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    for (const [method, path, body] of [
      ["GET", `/teams/${team._id}/users`],
      [
        "POST",
        `/teams/${team._id}/users`,
        { users: [{ userId: member._id, role: "ADMIN" }] },
      ],
      ["PUT", `/teams/${team._id}/users/${member._id}`, { role: "ADMIN" }],
      ["DELETE", `/teams/${team._id}/users/${admin._id}`],
      ["POST", `/teams/${team._id}/user-invites`, { role: "MEMBER" }],
    ] as [string, string, unknown?][]) {
      const response = await request(method, path, { body, as: cookie });
      expect(response.status).toBe(403);
    }
    expect(await teamsOf(admin._id)).toEqual([
      { team: team._id, role: "ADMIN" },
    ]);
  });
});

describe("GET /teams/:teamId/users", () => {
  it("lists the team's users with search", async () => {
    await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });
    await createUser("outsider");

    const all = await request("GET", `/teams/${team._id}/users`);
    const searched = await request(
      "GET",
      `/teams/${team._id}/users?searchValue=mem`,
    );

    expect(all.body.data.map((u: User) => u.username)).toEqual([
      "admin",
      "member",
    ]);
    expect(searched.body.data.map((u: User) => u.username)).toEqual(["member"]);
  });
});

describe("POST /teams/:teamId/users", () => {
  it("adds users with their roles", async () => {
    const { user: first } = await createUser("first");
    const { user: second } = await createUser("second");

    const response = await request("POST", `/teams/${team._id}/users`, {
      body: {
        users: [
          { userId: first._id, role: "ADMIN" },
          { userId: second._id, role: "MEMBER" },
        ],
      },
    });

    expect(response.status).toBe(200);
    expect(await teamsOf(first._id)).toEqual([
      { team: team._id, role: "ADMIN" },
    ]);
    expect(await teamsOf(second._id)).toEqual([
      { team: team._id, role: "MEMBER" },
    ]);
  });

  it("does not add an existing member twice", async () => {
    const { user: member } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    await request("POST", `/teams/${team._id}/users`, {
      body: { users: [{ userId: member._id, role: "ADMIN" }] },
    });

    expect(await teamsOf(member._id)).toEqual([
      { team: team._id, role: "MEMBER" },
    ]);
  });

  it("adds nobody when any role is invalid", async () => {
    const { user: first } = await createUser("first");
    const { user: second } = await createUser("second");

    const response = await request("POST", `/teams/${team._id}/users`, {
      body: {
        users: [
          { userId: first._id, role: "MEMBER" },
          { userId: second._id, role: "OWNER" },
        ],
      },
    });

    expect(response.status).toBe(400);
    expect(await teamsOf(first._id)).toEqual([]);
  });

  it("adds nobody when any user does not exist", async () => {
    const { user: first } = await createUser("first");

    const response = await request("POST", `/teams/${team._id}/users`, {
      body: {
        users: [
          { userId: first._id, role: "MEMBER" },
          { userId: new Types.ObjectId().toString(), role: "MEMBER" },
        ],
      },
    });

    expect(response.status).toBe(400);
    expect(await teamsOf(first._id)).toEqual([]);
  });
});

describe("PUT /teams/:teamId/users/:userId", () => {
  it("changes a member's role", async () => {
    const { user: member } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request(
      "PUT",
      `/teams/${team._id}/users/${member._id}`,
      { body: { role: "ADMIN" } },
    );

    expect(response.status).toBe(200);
    expect(await teamsOf(member._id)).toEqual([
      { team: team._id, role: "ADMIN" },
    ]);
  });

  it("rejects an invalid role", async () => {
    const { user: member } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request(
      "PUT",
      `/teams/${team._id}/users/${member._id}`,
      { body: { role: "OWNER" } },
    );

    expect(response.status).toBe(400);
  });

  it("returns 404 for a user outside the team", async () => {
    const { user: outsider } = await createUser("outsider");

    const response = await request(
      "PUT",
      `/teams/${team._id}/users/${outsider._id}`,
      { body: { role: "ADMIN" } },
    );

    expect(response.status).toBe(404);
  });
});

describe("DELETE /teams/:teamId/users/:userId", () => {
  it("removes the user from this team only", async () => {
    const other = await TeamService.create({ name: "Other" });
    const { user: member } = await createUser("member", {
      teams: [
        { team: team._id, role: "MEMBER" },
        { team: other._id, role: "ADMIN" },
      ],
    });

    const response = await request(
      "DELETE",
      `/teams/${team._id}/users/${member._id}`,
    );

    expect(response.status).toBe(200);
    expect(await teamsOf(member._id)).toEqual([
      { team: other._id, role: "ADMIN" },
    ]);
  });

  it("returns 404 for a user outside the team", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request(
        "DELETE",
        `/teams/${team._id}/users/${id}`,
      );
      expect(response.status).toBe(404);
    }
  });
});

describe("POST /teams/:teamId/super-admin-access", () => {
  it("adds the super admin to the team and audits it", async () => {
    const { user: superAdmin, cookie } = await createUser("super", {
      role: "SUPER_ADMIN",
    });

    const response = await request(
      "POST",
      `/teams/${team._id}/super-admin-access`,
      { body: { reason: " Support ", option: "temporary" }, as: cookie },
    );

    expect(response.status).toBe(200);
    expect(await teamsOf(superAdmin._id)).toEqual([
      { team: team._id, role: "ADMIN" },
    ]);
    const [audit] = await AuditService.find({
      match: { action: "SUPERADMIN_REQUEST_TEAM_ADMIN" },
    });
    expect(audit.context).toMatchObject({ reason: "Support" });
    expect(addJob).toHaveBeenCalledWith(
      "REMOVE_EXPIRED_TEAM_ASSIGNMENT",
      { userId: superAdmin._id, teamId: team._id },
      expect.objectContaining({ delay: expect.any(Number) }),
    );
  });

  it("rejects a missing reason", async () => {
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });

    const response = await request(
      "POST",
      `/teams/${team._id}/super-admin-access`,
      { body: { option: "permanent" }, as: cookie },
    );

    expect(response.status).toBe(400);
  });

  it("refuses users who are not super admins", async () => {
    const { cookie } = await createUser("regular");

    const response = await request(
      "POST",
      `/teams/${team._id}/super-admin-access`,
      { body: { reason: "Support", option: "permanent" }, as: cookie },
    );

    expect(response.status).toBe(403);
  });

  it("returns 404 for a team that does not exist", async () => {
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });

    const response = await request(
      "POST",
      `/teams/${new Types.ObjectId().toString()}/super-admin-access`,
      { body: { reason: "Support", option: "permanent" }, as: cookie },
    );

    expect(response.status).toBe(404);
  });
});

describe("POST /teams/:teamId/user-invites", () => {
  it("creates an unregistered user in this team", async () => {
    const response = await request("POST", `/teams/${team._id}/user-invites`, {
      body: { name: "Invitee", role: "MEMBER" },
    });

    expect(response.status).toBe(200);
    const invited = response.body.data;
    expect(invited).toMatchObject({ name: "Invitee", isRegistered: false });
    expect(invited.inviteId).toHaveLength(21);
    expect(await teamsOf(invited._id)).toEqual([
      { team: team._id, role: "MEMBER" },
    ]);
  });

  it("allows the name to be left out", async () => {
    const response = await request("POST", `/teams/${team._id}/user-invites`, {
      body: { role: "ADMIN" },
    });

    expect(response.status).toBe(200);
  });

  it("rejects an invalid role", async () => {
    const response = await request("POST", `/teams/${team._id}/user-invites`, {
      body: { role: "OWNER" },
    });

    expect(response.status).toBe(400);
  });
});
