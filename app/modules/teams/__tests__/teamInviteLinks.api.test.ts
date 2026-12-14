import express from "express";
import mongoose, { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import sessionStorage from "../../../../sessionStorage";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { TeamService } from "../team";
import { TeamInviteService } from "../teamInvites";
import type { TeamInvite } from "../teamInvites.types";
import "../teams.api";
import type { Team } from "../teams.types";

vi.mock("~/modules/analytics/helpers/trackServerEvent.server", () => ({
  default: vi.fn(),
}));

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let admin: User;
let adminCookie: string;
let invite: TeamInvite;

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
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json(),
  };
}

async function createUser(username: string, props: Partial<User> = {}) {
  const user = await UserService.create({ username, teams: [], ...props });
  return { user, cookie: await loginUser(user._id) };
}

async function expireInvite(inviteId: string) {
  await mongoose
    .model("TeamInvite")
    .updateOne(
      { _id: inviteId },
      { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    );
}

beforeEach(async () => {
  await clearDocumentDB();

  team = await TeamService.create({ name: "Observatory Team" });
  ({ user: admin, cookie: adminCookie } = await createUser("admin", {
    name: "Admin Person",
    teams: [{ team: team._id, role: "ADMIN" }],
  }));
  invite = await TeamInviteService.create({
    team: team._id,
    name: "Active",
    maxUses: 5,
    createdBy: admin._id,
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
  it("refuses team members who are not admins", async () => {
    const { cookie } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });
    const base = `/teams/${team._id}/invite-links`;

    for (const [method, path, body] of [
      ["GET", base],
      ["POST", base, { name: "New", maxUses: 5 }],
      ["GET", `${base}/${invite._id}`],
      ["POST", `${base}/${invite._id}/revoke`],
    ] as [string, string, unknown?][]) {
      const response = await request(method, path, { body, as: cookie });
      expect(response.status).toBe(403);
    }
    expect((await TeamInviteService.findById(invite._id))?.revokedAt).toBe(
      undefined,
    );
  });

  it("returns 404 for an invite link from another team", async () => {
    const otherTeam = await TeamService.create({ name: "Other" });
    const otherInvite = await TeamInviteService.create({
      team: otherTeam._id,
      name: "Other",
      maxUses: 5,
      createdBy: admin._id,
    });
    const base = `/teams/${team._id}/invite-links/${otherInvite._id}`;

    const read = await request("GET", base);
    const revoke = await request("POST", `${base}/revoke`);

    expect(read.status).toBe(404);
    expect(revoke.status).toBe(404);
    expect((await TeamInviteService.findById(otherInvite._id))?.revokedAt).toBe(
      undefined,
    );
  });
});

describe("/teams/:teamId/invite-links", () => {
  it("lists the team's invite links with their creators", async () => {
    const response = await request("GET", `/teams/${team._id}/invite-links`);

    expect(response.body.count).toBe(1);
    expect(response.body.data[0]).toMatchObject({
      name: "Active",
      creator: { name: "Admin Person", username: "admin" },
    });
  });

  it("creates a member invite link", async () => {
    const response = await request("POST", `/teams/${team._id}/invite-links`, {
      body: { name: " New link ", maxUses: 10 },
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      name: "New link",
      maxUses: 10,
      role: "MEMBER",
      createdBy: admin._id,
    });
  });

  it("rejects a blank name or out-of-range uses", async () => {
    const base = `/teams/${team._id}/invite-links`;

    const blank = await request("POST", base, {
      body: { name: " ", maxUses: 5 },
    });
    const tooMany = await request("POST", base, {
      body: { name: "New", maxUses: 501 },
    });

    expect(blank.status).toBe(400);
    expect(tooMany.status).toBe(400);
  });

  it("returns an invite link with its signups and creator", async () => {
    await createUser("joiner", {
      teams: [{ team: team._id, role: "MEMBER", viaTeamInvite: invite._id }],
    });

    const response = await request(
      "GET",
      `/teams/${team._id}/invite-links/${invite._id}`,
    );

    expect(response.body.data.invite._id).toBe(invite._id);
    expect(response.body.data.signups.map((u: User) => u.username)).toEqual([
      "joiner",
    ]);
    expect(response.body.data.creatorLabel).toBe("Admin Person");
  });

  it("returns 404 for an invite link that does not exist", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request(
        "GET",
        `/teams/${team._id}/invite-links/${id}`,
      );
      expect(response.status).toBe(404);
    }
  });

  it("revokes an invite link and records who did it", async () => {
    const response = await request(
      "POST",
      `/teams/${team._id}/invite-links/${invite._id}/revoke`,
    );

    expect(response.status).toBe(200);
    const revoked = await TeamInviteService.findById(invite._id);
    expect(revoked?.revokedAt).toBeDefined();
    expect(revoked?.revokedBy).toBe(admin._id);
  });
});

describe("POST /join/:slug", () => {
  async function flashOf(headers: Headers) {
    const session = await sessionStorage.getSession(
      headers.get("set-cookie")!.split(";")[0],
    );
    return session.get("flashToast");
  }

  it("requires authentication", async () => {
    const response = await request("POST", `/join/${invite.slug}`, {
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("adds the user to the team and sets the joined message", async () => {
    const { user, cookie } = await createUser("joiner");

    const response = await request("POST", `/join/${invite.slug}`, {
      as: cookie,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.redirectTo).toBe("/");
    expect(await flashOf(response.headers)).toBe(
      "You've joined Observatory Team",
    );
    const updated = await UserService.findById(user._id);
    expect(updated?.teams.some((t) => t.team === team._id)).toBe(true);
  });

  it("tells an existing member they are already in the team", async () => {
    await expireInvite(invite._id);

    const response = await request("POST", `/join/${invite.slug}`);

    expect(response.status).toBe(200);
    expect(await flashOf(response.headers)).toBe(
      "You're already a member of Observatory Team",
    );
  });

  it("refuses an expired invite", async () => {
    const { user, cookie } = await createUser("joiner");
    await expireInvite(invite._id);

    const response = await request("POST", `/join/${invite.slug}`, {
      as: cookie,
    });

    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe("expired");
    const updated = await UserService.findById(user._id);
    expect(updated?.teams).toEqual([]);
  });

  it("returns 404 for an invite that does not exist", async () => {
    const response = await request("POST", "/join/nope-12345678");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("not_found");
  });
});
