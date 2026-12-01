import dayjs from "dayjs";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { UserService } from "~/modules/users/user";
import sessionStorage from "../../../../sessionStorage";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import "../authentication.api";

const authenticate = vi.fn();
vi.mock("../authentication.server", () => ({
  authenticator: {
    authenticate: (...args: unknown[]) => authenticate(...args),
  },
}));

let server: Server | undefined;
let baseUrl: string;

async function request(
  method: string,
  path: string,
  {
    cookie,
    body,
    headers = {},
  }: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: await response.json(),
    cookies: response.headers.getSetCookie(),
  };
}

function getSessionCookie(cookies: string[]) {
  const cookie = cookies.find((c) => c.startsWith("__session="));
  if (!cookie) throw new Error("No session cookie was set");
  return cookie;
}

function readSession(cookies: string[]) {
  return sessionStorage.getSession(getSessionCookie(cookies).split(";")[0]);
}

async function withFlash(cookie: string, key: string, value: string) {
  const session = await sessionStorage.getSession(cookie);
  session.flash(key, value);
  return (await sessionStorage.commitSession(session)).split(";")[0];
}

async function createUser(fields: Record<string, unknown> = {}) {
  return UserService.create({ username: "user", teams: [], ...fields });
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();
  authenticate.mockImplementation(() => {
    throw new Response(null, {
      status: 302,
      headers: {
        Location: "https://github.com/login/oauth/authorize",
        "Set-Cookie": "github=state; Path=/",
      },
    });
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

describe("GET /authentication", () => {
  it("returns the user and refreshes lastActivity", async () => {
    const user = await createUser();
    const cookie = await loginUser(user._id, {
      lastActivity: dayjs().subtract(71, "hour").valueOf(),
    });

    const response = await request("GET", "/authentication", { cookie });

    expect(response.body.data._id).toBe(user._id);
    const session = await readSession(response.cookies);
    expect(session.get("lastActivity")).toBeGreaterThan(
      dayjs().subtract(1, "minute").valueOf(),
    );
  });

  it("returns null without a session", async () => {
    const response = await request("GET", "/authentication");

    expect(response.status).toBe(200);
    expect(response.body.data).toBeNull();
  });

  it("returns null and clears the session after 72 hours of inactivity", async () => {
    const user = await createUser();
    const cookie = await loginUser(user._id, {
      lastActivity: dayjs().subtract(73, "hour").valueOf(),
    });

    const response = await request("GET", "/authentication", { cookie });

    expect(response.body.data).toBeNull();
    const session = await readSession(response.cookies);
    expect(session.get("user")).toBeUndefined();
  });
});

describe("POST /authentication", () => {
  it("returns the provider URL and forwards the provider's cookie", async () => {
    const response = await request("POST", "/authentication", {
      body: { provider: "github" },
    });

    expect(response.body.data.redirectTo).toBe(
      "https://github.com/login/oauth/authorize",
    );
    expect(response.cookies).toContain("github=state; Path=/");
    const session = await readSession(response.cookies);
    expect(session.get("returnTo")).toBeUndefined();
  });

  it("stores a safe returnTo on the session", async () => {
    const response = await request("POST", "/authentication", {
      body: { provider: "github", returnTo: "/join/abc123" },
    });

    const session = await readSession(response.cookies);
    expect(session.get("returnTo")).toBe("/join/abc123");
  });

  it("refuses an off-site returnTo", async () => {
    const response = await request("POST", "/authentication", {
      body: { provider: "github", returnTo: "//evil.example.com/phish" },
    });

    const session = await readSession(response.cookies);
    expect(session.get("returnTo")).toBeUndefined();
  });

  it("stores the inviteId when signing up from a valid invite", async () => {
    await createUser({ inviteId: "invite123", isRegistered: false });

    const response = await request("POST", "/authentication", {
      body: { provider: "github", inviteId: "invite123" },
      headers: { Referer: "http://localhost/invite/invite123" },
    });

    const session = await readSession(response.cookies);
    expect(session.get("inviteId")).toBe("invite123");
  });

  it("returns 404 for an invite that does not exist", async () => {
    const response = await request("POST", "/authentication", {
      body: { provider: "github", inviteId: "missing" },
      headers: { Referer: "http://localhost/invite/missing" },
    });

    expect(response.status).toBe(404);
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("rejects an unknown provider", async () => {
    const response = await request("POST", "/authentication", {
      body: { provider: "gitlab" },
    });

    expect(response.status).toBe(400);
  });
});

describe("DELETE /authentication", () => {
  it("clears the session", async () => {
    const user = await createUser();
    const cookie = await loginUser(user._id);

    const response = await request("DELETE", "/authentication", { cookie });

    expect(response.body.data.loggedOut).toBe(true);
    const session = await readSession(response.cookies);
    expect(session.get("user")).toBeUndefined();
  });
});

describe("onboarding", () => {
  const onboardingBody = {
    institution: " Cornell University ",
    userRole: "Researcher",
    useCases: ["Educational research"],
    scholarshipInterest: false,
  };

  it("returns 401 without a session", async () => {
    const response = await request("POST", "/onboarding/terms");
    expect(response.status).toBe(401);
  });

  it("records accepted terms", async () => {
    const user = await createUser();
    const cookie = await loginUser(user._id);

    const response = await request("POST", "/onboarding/terms", { cookie });

    expect(response.body.data.redirectTo).toBeNull();
    const stored = await UserService.findById(user._id);
    expect(stored?.termsAcceptedAt).toBeDefined();
  });

  it("requires accepted terms before completing onboarding", async () => {
    const user = await createUser();
    const cookie = await loginUser(user._id);

    const response = await request("POST", "/onboarding", {
      cookie,
      body: onboardingBody,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("general");
  });

  it("rejects an invalid role with its field code", async () => {
    const user = await createUser({ termsAcceptedAt: new Date() });
    const cookie = await loginUser(user._id);

    const response = await request("POST", "/onboarding", {
      cookie,
      body: { ...onboardingBody, userRole: "Wizard" },
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "userRole",
      message: "Please select a valid role",
    });
  });

  it("completes onboarding and redirects to the stored returnTo", async () => {
    const user = await createUser({ termsAcceptedAt: new Date() });
    const cookie = await withFlash(
      await loginUser(user._id),
      "returnTo",
      "/join/abc123",
    );

    const response = await request("POST", "/onboarding", {
      cookie,
      body: onboardingBody,
    });

    expect(response.body.data.redirectTo).toBe("/join/abc123");
    const stored = await UserService.findById(user._id);
    expect(stored?.onboardingComplete).toBe(true);
    expect(stored?.institution).toBe("Cornell University");
    const session = await readSession(response.cookies);
    expect(session.get("returnTo")).toBeUndefined();
  });

  it("redirects to / when there is no returnTo", async () => {
    const user = await createUser({ termsAcceptedAt: new Date() });
    const cookie = await loginUser(user._id);

    const response = await request("POST", "/onboarding", {
      cookie,
      body: onboardingBody,
    });

    expect(response.body.data.redirectTo).toBe("/");
  });

  it("redirects to / when onboarding is already complete", async () => {
    const user = await createUser({
      termsAcceptedAt: new Date(),
      onboardingComplete: true,
    });
    const cookie = await loginUser(user._id);

    const response = await request("POST", "/onboarding/terms", { cookie });

    expect(response.body.data.redirectTo).toBe("/");
  });
});
