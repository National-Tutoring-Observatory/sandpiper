import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { FeatureFlagService } from "../featureFlag";
import "../featureFlags.api";
import type { FeatureFlag } from "../featureFlags.types";

const addJob = vi.fn();
vi.mock("~/modules/queues/helpers/getQueue", () => ({
  default: () => ({ add: addJob }),
}));

let server: Server | undefined;
let baseUrl: string;
let admin: User;
let cookie: string;
let featureFlag: FeatureFlag;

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

function createRegisteredUser(username: string, featureFlags: string[] = []) {
  return UserService.create({
    username,
    isRegistered: true,
    featureFlags,
  });
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  admin = await UserService.create({
    username: "admin",
    role: "SUPER_ADMIN",
    featureFlags: [],
  });
  cookie = await loginUser(admin._id);
  featureFlag = await FeatureFlagService.create({ name: "beta-feature" });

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
    const response = await request("GET", "/feature-flags", { as: null });
    expect(response.status).toBe(401);
  });

  it("refuses users who are not super admins", async () => {
    const regular = await createRegisteredUser("regular");
    const regularCookie = await loginUser(regular._id);

    for (const [method, path] of [
      ["GET", "/feature-flags"],
      ["GET", `/feature-flags/${featureFlag._id}`],
      ["DELETE", `/feature-flags/${featureFlag._id}`],
      ["GET", `/feature-flags/${featureFlag._id}/users`],
      ["DELETE", `/feature-flags/${featureFlag._id}/users/${regular._id}`],
      ["GET", `/feature-flags/${featureFlag._id}/available-users`],
    ]) {
      const response = await request(method, path, { as: regularCookie });
      expect(response.status).toBe(403);
    }
    expect(await FeatureFlagService.findById(featureFlag._id)).not.toBeNull();
  });
});

describe("/feature-flags", () => {
  it("lists feature flags", async () => {
    const response = await request("GET", "/feature-flags");
    expect(response.body.data.map((f: FeatureFlag) => f.name)).toEqual([
      "beta-feature",
    ]);
  });

  it("creates a feature flag with a trimmed name", async () => {
    const response = await request("POST", "/feature-flags", {
      body: { name: " new-flag " },
    });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe("new-flag");
  });

  it("rejects a blank name", async () => {
    const response = await request("POST", "/feature-flags", {
      body: { name: " " },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "Feature flag name is required and must be a string",
    );
  });

  it("reads a feature flag", async () => {
    const response = await request("GET", `/feature-flags/${featureFlag._id}`);
    expect(response.body.data.name).toBe("beta-feature");
  });

  it("returns 404 for a feature flag that does not exist", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request("GET", `/feature-flags/${id}`);
      expect(response.status).toBe(404);
    }
  });

  it("deletes a feature flag and queues its removal from users", async () => {
    const response = await request(
      "DELETE",
      `/feature-flags/${featureFlag._id}`,
    );

    expect(response.status).toBe(200);
    expect(await FeatureFlagService.findById(featureFlag._id)).toBeNull();
    expect(addJob).toHaveBeenCalledWith(
      "REMOVE_FEATURE_FLAG",
      { featureFlagName: "beta-feature", featureFlagId: featureFlag._id },
      expect.objectContaining({ attempts: 3 }),
    );
  });
});

describe("/feature-flags/:featureFlagId/users", () => {
  it("lists users who have the flag", async () => {
    await createRegisteredUser("with", ["beta-feature"]);
    await createRegisteredUser("without");

    const response = await request(
      "GET",
      `/feature-flags/${featureFlag._id}/users`,
    );

    expect(response.body.data.map((u: User) => u.username)).toEqual(["with"]);
  });

  it("adds the flag to several users", async () => {
    const user1 = await createRegisteredUser("user1");
    const user2 = await createRegisteredUser("user2", ["other-flag"]);

    const response = await request(
      "POST",
      `/feature-flags/${featureFlag._id}/users`,
      { body: { userIds: [user1._id, user2._id] } },
    );

    expect(response.status).toBe(200);
    expect((await UserService.findById(user1._id))?.featureFlags).toEqual([
      "beta-feature",
    ]);
    expect((await UserService.findById(user2._id))?.featureFlags).toEqual([
      "other-flag",
      "beta-feature",
    ]);
  });

  it("rejects an empty or invalid user list", async () => {
    const empty = await request(
      "POST",
      `/feature-flags/${featureFlag._id}/users`,
      { body: { userIds: [] } },
    );
    const invalid = await request(
      "POST",
      `/feature-flags/${featureFlag._id}/users`,
      { body: { userIds: ["not-an-id"] } },
    );

    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toBe("No users provided");
    expect(invalid.status).toBe(400);
  });

  it("removes the flag from a user", async () => {
    const user = await createRegisteredUser("user", [
      "beta-feature",
      "other-flag",
    ]);

    const response = await request(
      "DELETE",
      `/feature-flags/${featureFlag._id}/users/${user._id}`,
    );

    expect(response.status).toBe(200);
    expect((await UserService.findById(user._id))?.featureFlags).toEqual([
      "other-flag",
    ]);
  });

  it("rejects an invalid user id on removal", async () => {
    const response = await request(
      "DELETE",
      `/feature-flags/${featureFlag._id}/users/not-an-id`,
    );
    expect(response.status).toBe(400);
  });
});

describe("/feature-flags/:featureFlagId/available-users", () => {
  it("lists registered users without the flag, with search", async () => {
    await createRegisteredUser("alice");
    await createRegisteredUser("bob");
    await createRegisteredUser("carol", ["beta-feature"]);
    await UserService.create({ username: "invited", isRegistered: false });

    const all = await request(
      "GET",
      `/feature-flags/${featureFlag._id}/available-users`,
    );
    const searched = await request(
      "GET",
      `/feature-flags/${featureFlag._id}/available-users?searchValue=bob`,
    );

    expect(all.body.data.map((u: User) => u.username)).toEqual([
      "alice",
      "bob",
    ]);
    expect(searched.body.data.map((u: User) => u.username)).toEqual(["bob"]);
  });
});
