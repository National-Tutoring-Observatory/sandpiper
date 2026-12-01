import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserService } from "~/modules/users/user";
import sessionStorage from "../../../../sessionStorage";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";

vi.mock("~/modules/analytics/helpers/trackServerEvent.server", () => ({
  default: vi.fn(),
}));

const authenticate = vi.fn();
vi.mock("../authentication.server", () => ({
  authenticator: {
    authenticate: (...args: unknown[]) => authenticate(...args),
  },
}));

async function cookieWithFlash(key: string, value: string): Promise<string> {
  const session = await sessionStorage.getSession();
  session.flash(key, value);
  const setCookie = await sessionStorage.commitSession(session);
  return setCookie.split(";")[0];
}

async function readSession(setCookie: string) {
  return sessionStorage.getSession(setCookie.split(";")[0]);
}

describe("returnTo survives onboarding", () => {
  beforeEach(async () => {
    await clearDocumentDB();
    vi.clearAllMocks();
  });

  it("keeps returnTo in the session when the callback diverts a new user to onboarding", async () => {
    const user = await UserService.create({
      username: "newbie",
      githubId: 1,
      hasGithubSSO: true,
      isRegistered: true,
      onboardingComplete: false,
      teams: [],
    });
    authenticate.mockResolvedValue(user);

    const { loader } = await import("../containers/authCallback.route");

    const request = new Request("http://localhost/auth/callback/github", {
      headers: { cookie: await cookieWithFlash("returnTo", "/join/abc123") },
    });

    const response = (await loader({
      request,
      params: { provider: "github" },
    } as never)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/onboarding");

    const session = await readSession(response.headers.get("Set-Cookie")!);
    expect(session.get("returnTo")).toBe("/join/abc123");
  });
});
