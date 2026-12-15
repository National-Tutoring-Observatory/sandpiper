import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/teams.route";
import { TeamService } from "../team";

describe("teams.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects to / when there is no session cookie", async () => {
      await expectAuthRequired(() =>
        loader({
          request: new Request("http://localhost/admin/teams"),
          params: {},
        } as never),
      );
    });

    it("redirects non-super-admin users to /", async () => {
      const team1 = await TeamService.create({ name: "team 1" });
      const user = await UserService.create({
        username: "user1",
        role: "USER",
        teams: [{ team: team1._id, role: "ADMIN" }],
      });

      const cookieHeader = await loginUser(user._id);

      const result = await loader({
        request: new Request("http://localhost/admin/teams", {
          headers: { cookie: cookieHeader },
        }),
        params: {},
      } as never);

      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(302);
      expect((result as Response).headers.get("Location")).toBe("/");
    });

    it("lets super admins through", async () => {
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        teams: [],
      });

      const cookieHeader = await loginUser(admin._id);

      const result = await loader({
        request: new Request("http://localhost/admin/teams", {
          headers: { cookie: cookieHeader },
        }),
        params: {},
      } as never);

      expect(result).toEqual({});
    });
  });
});
