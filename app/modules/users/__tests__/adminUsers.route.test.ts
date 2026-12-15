import { beforeEach, describe, expect, it } from "vitest";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/adminUsers.route";
import { UserService } from "../user";

describe("adminUsers.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects to / when there is no session cookie", async () => {
      await expectAuthRequired(() =>
        loader({
          request: new Request("http://localhost/userManagement"),
          params: {},
        } as any),
      );
    });

    it("redirects to / when user is not a super admin", async () => {
      const regularUser = await UserService.create({
        username: "regular-user",
        role: "USER",
        githubId: 1,
      });

      const cookieHeader = await loginUser(regularUser._id);

      const res = await loader({
        request: new Request("http://localhost/userManagement", {
          headers: { cookie: cookieHeader },
        }),
        params: {},
      } as any);

      expect(res).toBeInstanceOf(Response);
      expect((res as Response).headers.get("Location")).toBe("/");
    });

    it("lets super admins through", async () => {
      const superAdmin = await UserService.create({
        username: "super-admin",
        role: "SUPER_ADMIN",
        githubId: 1,
      });

      const result = await loader({
        request: new Request("http://localhost/userManagement", {
          headers: { cookie: await loginUser(superAdmin._id) },
        }),
        params: {},
      } as any);

      expect(result).toEqual({});
    });
  });
});
