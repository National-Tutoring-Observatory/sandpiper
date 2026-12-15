import { beforeEach, describe, expect, it } from "vitest";
import { TeamService } from "~/modules/teams/team";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/teamUsers.route";

describe("teamUsers.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects to / when there is no session cookie", async () => {
      const team = await TeamService.create({ name: "test-team" });

      await expectAuthRequired(() =>
        loader({
          request: new Request("http://localhost/"),
          params: { teamId: team._id },
          unstable_pattern: "",
          context: {},
        } as any),
      );
    });

    it("redirects to / when user is not authorized to view team users", async () => {
      const team = await TeamService.create({ name: "test-team" });

      const user = await UserService.create({
        username: "unauthorized-user",
        githubId: 1,
      });

      const cookieHeader = await loginUser(user._id);

      const res = await loader({
        request: new Request("http://localhost/", {
          headers: { cookie: cookieHeader },
        }),
        params: { teamId: team._id },
        unstable_pattern: "",
        context: {},
      } as any);

      expect(res).toBeInstanceOf(Response);
      expect((res as Response).headers.get("Location")).toBe("/");
    });

    it("lets super admins through", async () => {
      const team = await TeamService.create({ name: "test-team" });
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        githubId: 1,
      });

      const cookieHeader = await loginUser(admin._id);

      const result = await loader({
        request: new Request("http://localhost/", {
          headers: { cookie: cookieHeader },
        }),
        params: { teamId: team._id },
        unstable_pattern: "",
        context: {},
      } as any);

      expect(result).toEqual({});
    });
  });
});
