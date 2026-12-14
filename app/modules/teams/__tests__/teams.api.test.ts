import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { BillingLedgerEntryService } from "~/modules/billing/billingLedgerEntry";
import { BillingPlanService } from "~/modules/billing/billingPlan";
import { TeamBillingBalanceService } from "~/modules/billing/teamBillingBalance";
import { TeamBillingPlanService } from "~/modules/billing/teamBillingPlan";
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
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json(),
  };
}

function namesOf(teams: Team[]) {
  return teams.map((t) => t.name);
}

async function createUser(username: string, props: Partial<User> = {}) {
  const user = await UserService.create({ username, teams: [], ...props });
  return { user, cookie: await loginUser(user._id) };
}

beforeEach(async () => {
  await clearDocumentDB();

  team = await TeamService.create({ name: "Team" });
  ({ cookie: adminCookie } = await createUser("admin", {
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

describe("GET /teams", () => {
  it("requires authentication", async () => {
    const response = await request("GET", "/teams", { as: null });
    expect(response.status).toBe(401);
  });

  it("refuses users who are not super admins", async () => {
    const response = await request("GET", "/teams");
    expect(response.status).toBe(403);
  });

  it("lists teams with their balances and search", async () => {
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });
    const plan = await BillingPlanService.create({
      name: "Standard",
      markupRate: 1,
      isDefault: true,
    });
    const other = await TeamService.create({ name: "Other" });
    await TeamBillingPlanService.assignPlan(team._id, plan._id);
    await TeamBillingPlanService.assignPlan(other._id, plan._id);
    await TeamBillingBalanceService.ensureInitialized(team._id, 50);

    const all = await request("GET", "/teams", { as: cookie });
    const searched = await request("GET", "/teams?searchValue=oth", {
      as: cookie,
    });

    expect(
      all.body.data.map((t: Team & { balance: number }) => [t.name, t.balance]),
    ).toEqual([
      ["Other", 0],
      ["Team", 50],
    ]);
    expect(namesOf(searched.body.data)).toEqual(["Other"]);
  });
});

describe("POST /teams", () => {
  it("requires authentication", async () => {
    const response = await request("POST", "/teams", {
      body: { name: "New" },
      as: null,
    });
    expect(response.status).toBe(401);
  });

  it("creates a team with the creator as admin and sets it active", async () => {
    const { user, cookie } = await createUser("regular");

    const response = await request("POST", "/teams", {
      body: { name: "  My team  " },
      as: cookie,
    });

    expect(response.status).toBe(200);
    const created = response.body.data;
    expect(created.name).toBe("My team");
    expect(response.headers.get("set-cookie")).toContain(
      `sandpiper.activeTeamId=${created._id}`,
    );
    const updated = await UserService.findById(user._id);
    expect(updated?.teams).toContainEqual(
      expect.objectContaining({ team: created._id, role: "ADMIN" }),
    );
  });

  it("assigns the default billing plan without credits", async () => {
    await BillingPlanService.create({
      name: "Standard",
      markupRate: 1.5,
      isDefault: true,
    });

    const response = await request("POST", "/teams", {
      body: { name: "New" },
    });

    const teamId = response.body.data._id;
    expect(await TeamBillingPlanService.findByTeam(teamId)).toBeDefined();
    expect(await BillingLedgerEntryService.findByTeam(teamId)).toHaveLength(0);
  });

  it("creates a team without a plan if no default plan exists", async () => {
    const response = await request("POST", "/teams", {
      body: { name: "New" },
    });

    expect(response.status).toBe(200);
    expect(
      await TeamBillingPlanService.findByTeam(response.body.data._id),
    ).toBeNull();
  });

  it("rejects a missing or blank name", async () => {
    const missing = await request("POST", "/teams", { body: {} });
    const blank = await request("POST", "/teams", { body: { name: "   " } });

    expect(missing.status).toBe(400);
    expect(blank.status).toBe(400);
  });
});

describe("GET /teams/:teamId", () => {
  it("returns the team to its members", async () => {
    const response = await request("GET", `/teams/${team._id}`);
    expect(response.body.data.name).toBe("Team");
  });

  it("returns any team to super admins", async () => {
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });

    const response = await request("GET", `/teams/${team._id}`, { as: cookie });

    expect(response.body.data.name).toBe("Team");
  });

  it("refuses users outside the team", async () => {
    const { cookie } = await createUser("outsider");

    const response = await request("GET", `/teams/${team._id}`, { as: cookie });

    expect(response.status).toBe(403);
  });

  it("returns 404 for a team that does not exist", async () => {
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });

    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request("GET", `/teams/${id}`, { as: cookie });
      expect(response.status).toBe(404);
    }
  });
});

describe("PUT /teams/:teamId", () => {
  it("renames the team for team admins", async () => {
    const response = await request("PUT", `/teams/${team._id}`, {
      body: { name: "Renamed" },
    });

    expect(response.status).toBe(200);
    expect((await TeamService.findById(team._id))?.name).toBe("Renamed");
  });

  it("refuses team members who are not admins", async () => {
    const { cookie } = await createUser("member", {
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request("PUT", `/teams/${team._id}`, {
      body: { name: "Renamed" },
      as: cookie,
    });

    expect(response.status).toBe(403);
    expect((await TeamService.findById(team._id))?.name).toBe("Team");
  });

  it("rejects a blank name", async () => {
    const response = await request("PUT", `/teams/${team._id}`, {
      body: { name: " " },
    });
    expect(response.status).toBe(400);
  });
});

describe("GET /available-teams", () => {
  it("returns only the teams the user belongs to", async () => {
    await TeamService.create({ name: "Other" });

    const response = await request("GET", "/available-teams");

    expect(namesOf(response.body.data)).toEqual(["Team"]);
  });

  it("adds the included team for super admins only", async () => {
    const other = await TeamService.create({ name: "Other" });
    const { cookie } = await createUser("super", { role: "SUPER_ADMIN" });

    const forSuperAdmin = await request(
      "GET",
      `/available-teams?include=${other._id}`,
      { as: cookie },
    );
    const forMember = await request(
      "GET",
      `/available-teams?include=${other._id}`,
    );

    expect(namesOf(forSuperAdmin.body.data)).toEqual(["Other"]);
    expect(namesOf(forMember.body.data)).toEqual(["Team"]);
  });
});
