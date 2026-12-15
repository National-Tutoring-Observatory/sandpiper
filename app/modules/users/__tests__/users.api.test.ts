import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { AuditService } from "~/modules/audits/audit";
import { TeamService } from "~/modules/teams/team";
import type { Team } from "~/modules/teams/teams.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { UserService } from "../user";
import "../users.api";
import type { User } from "../users.types";

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let superAdmin: User;
let superAdminCookie: string;

async function request(
  method: string,
  path: string,
  { body, as = superAdminCookie }: { body?: unknown; as?: string | null } = {},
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
  const user = await UserService.create({
    username,
    role: "USER",
    isRegistered: true,
    teams: [],
    ...props,
  });
  return { user, cookie: await loginUser(user._id) };
}

function usernamesOf(users: User[]) {
  return users.map(({ username }) => username);
}

beforeEach(async () => {
  await clearDocumentDB();

  team = await TeamService.create({ name: "Team" });
  ({ user: superAdmin, cookie: superAdminCookie } = await createUser("super", {
    role: "SUPER_ADMIN",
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
  function endpoints(userId: string): [string, string, unknown?][] {
    return [
      ["GET", "/users"],
      ["PUT", `/users/${userId}`, { name: "New", email: "new@example.com" }],
      ["POST", `/users/${userId}/super-admin`, { reason: "Because" }],
      ["POST", `/users/${userId}/super-admin/revoke`, { reason: "Because" }],
      ["GET", `/teams/${team._id}/available-users`],
      ["GET", `/teams/${team._id}/members`],
    ];
  }

  it("requires authentication", async () => {
    for (const [method, path, body] of endpoints(superAdmin._id)) {
      const response = await request(method, path, { body, as: null });
      expect(response.status).toBe(401);
    }
  });

  it("refuses regular users and changes nothing", async () => {
    const { user: target } = await createUser("target");
    const { cookie } = await createUser("regular");

    for (const [method, path, body] of endpoints(target._id)) {
      const response = await request(method, path, { body, as: cookie });
      expect(response.status).toBe(403);
    }
    expect(await UserService.findById(target._id)).toEqual(target);
    expect(await AuditService.find({ match: {} })).toEqual([]);
  });
});

describe("GET /users", () => {
  it("lists users by username with their team names", async () => {
    const deletedTeamId = new Types.ObjectId().toString();
    await createUser("alice", {
      teams: [
        { team: team._id, role: "ADMIN" },
        { team: deletedTeamId, role: "MEMBER" },
      ],
    });

    const { body } = await request("GET", "/users");

    expect(body).toMatchObject({ count: 2, currentPage: 1, totalPages: 1 });
    expect(usernamesOf(body.data)).toEqual(["alice", "super"]);
    expect(body.data[0].teams).toMatchObject([
      { team: team._id, role: "ADMIN", name: "Team" },
      { team: deletedTeamId, role: "MEMBER", name: null },
    ]);
  });

  it("sorts and searches", async () => {
    await createUser("alice", { institution: "Cornell" });
    await createUser("bob", { email: "bob@example.com" });

    const sorted = await request("GET", "/users?sort=-username");
    const byInstitution = await request("GET", "/users?searchValue=cornell");
    const byEmail = await request("GET", "/users?searchValue=bob@example");

    expect(usernamesOf(sorted.body.data)).toEqual(["super", "bob", "alice"]);
    expect(usernamesOf(byInstitution.body.data)).toEqual(["alice"]);
    expect(usernamesOf(byEmail.body.data)).toEqual(["bob"]);
  });

  it("rejects an unknown sort", async () => {
    const response = await request("GET", "/users?sort=email");
    expect(response.status).toBe(400);
  });
});

describe("PUT /users/:userId", () => {
  it("updates the trimmed name and email", async () => {
    const { user } = await createUser("target");

    const response = await request("PUT", `/users/${user._id}`, {
      body: { name: "  New Name ", email: " new@example.com " },
    });

    expect(response.status).toBe(200);
    expect(await UserService.findById(user._id)).toMatchObject({
      username: "target",
      name: "New Name",
      email: "new@example.com",
    });
  });

  it("allows an empty name and an unchanged email", async () => {
    const { user } = await createUser("target", {
      name: "Old",
      email: "target@example.com",
    });

    const response = await request("PUT", `/users/${user._id}`, {
      body: { name: "", email: "target@example.com" },
    });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe("");
  });

  it("refuses an empty email or one already in use", async () => {
    await createUser("existing", { email: "taken@example.com" });
    const { user } = await createUser("target", {
      email: "target@example.com",
    });

    const empty = await request("PUT", `/users/${user._id}`, {
      body: { name: "Target", email: "   " },
    });
    const taken = await request("PUT", `/users/${user._id}`, {
      body: { name: "Target", email: "taken@example.com" },
    });

    expect(empty.status).toBe(400);
    expect(empty.body.error).toMatchObject({
      code: "email",
      message: "Email is required",
    });
    expect(taken.status).toBe(400);
    expect(taken.body.error).toMatchObject({
      code: "email",
      message: "Email is already in use",
    });
    expect((await UserService.findById(user._id))?.email).toBe(
      "target@example.com",
    );
  });

  it("returns 404 for an unknown user", async () => {
    for (const userId of ["nonexistent-id", new Types.ObjectId()]) {
      const response = await request("PUT", `/users/${userId}`, {
        body: { name: "New", email: "new@example.com" },
      });
      expect(response.status).toBe(404);
    }
  });
});

describe.each([
  {
    title: "POST /users/:userId/super-admin",
    path: "super-admin",
    startRole: "USER",
    endRole: "SUPER_ADMIN",
    auditAction: "ADD_SUPERADMIN",
  },
  {
    title: "POST /users/:userId/super-admin/revoke",
    path: "super-admin/revoke",
    startRole: "SUPER_ADMIN",
    endRole: "USER",
    auditAction: "REMOVE_SUPERADMIN",
  },
])("$title", ({ path, startRole, endRole, auditAction }) => {
  it("changes the role and records the trimmed reason", async () => {
    const { user: target } = await createUser("target", { role: startRole });

    const response = await request("POST", `/users/${target._id}/${path}`, {
      body: { reason: "  Support cover  " },
    });

    expect(response.status).toBe(200);
    expect((await UserService.findById(target._id))?.role).toBe(endRole);
    expect(await AuditService.find({ match: {} })).toMatchObject([
      {
        action: auditAction,
        performedBy: superAdmin._id,
        context: {
          target: target._id,
          targetUsername: "target",
          reason: "Support cover",
        },
      },
    ]);
  });

  it("refuses regular users before checking the request", async () => {
    const { user: target } = await createUser("target", { role: startRole });
    const { cookie } = await createUser("regular");

    const response = await request("POST", `/users/${target._id}/${path}`, {
      body: {},
      as: cookie,
    });

    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe("Super admin required");
  });

  it("refuses a missing reason", async () => {
    const { user: target } = await createUser("target", { role: startRole });

    const response = await request("POST", `/users/${target._id}/${path}`, {
      body: { reason: "  " },
    });

    expect(response.status).toBe(400);
    expect((await UserService.findById(target._id))?.role).toBe(startRole);
  });

  it("refuses yourself and users who already have the role", async () => {
    const { user: target } = await createUser("target", { role: endRole });

    for (const userId of [superAdmin._id, target._id]) {
      const response = await request("POST", `/users/${userId}/${path}`, {
        body: { reason: "Because" },
      });
      expect(response.status).toBe(400);
      expect(response.body.error.message).toBe("Cannot perform this action");
    }
    expect(await AuditService.find({ match: {} })).toEqual([]);
  });

  it("returns 404 for an unknown user", async () => {
    const response = await request("POST", `/users/nonexistent-id/${path}`, {
      body: { reason: "Because" },
    });
    expect(response.status).toBe(404);
  });
});

describe("GET /teams/:teamId/available-users", () => {
  it("lists registered users who are not in the team to team admins", async () => {
    const { cookie } = await createUser("admin", {
      teams: [{ team: team._id, role: "ADMIN" }],
    });
    await createUser("outsider", { name: "Olive" });
    await createUser("unregistered", { isRegistered: false });

    const all = await request("GET", `/teams/${team._id}/available-users`, {
      as: cookie,
    });
    const search = await request(
      "GET",
      `/teams/${team._id}/available-users?searchValue=olive`,
      { as: cookie },
    );

    expect(usernamesOf(all.body.data)).toEqual(["outsider", "super"]);
    expect(all.body).toMatchObject({ currentPage: 1, totalPages: 1 });
    expect(usernamesOf(search.body.data)).toEqual(["outsider"]);
  });

  it("refuses team members who are not admins", async () => {
    const { cookie } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request(
      "GET",
      `/teams/${team._id}/available-users`,
      { as: cookie },
    );

    expect(response.status).toBe(403);
  });
});

describe("GET /teams/:teamId/members", () => {
  it("lists registered users in the team to its members", async () => {
    const teams = [{ team: team._id, role: "MEMBER" }];
    const { cookie } = await createUser("member", { teams });
    await createUser("another", { teams, email: "another@example.com" });
    await createUser("unregistered", { teams, isRegistered: false });
    await createUser("outsider");

    const all = await request("GET", `/teams/${team._id}/members`, {
      as: cookie,
    });
    const search = await request(
      "GET",
      `/teams/${team._id}/members?searchValue=another@`,
      { as: cookie },
    );

    expect(usernamesOf(all.body.data)).toEqual(["another", "member"]);
    expect(usernamesOf(search.body.data)).toEqual(["another"]);
  });
});
