import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/migrations.route";

describe("migrations.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects if user is not authenticated", async () => {
      await expectAuthRequired(() =>
        loader({
          request: new Request("http://localhost/migrations"),
          params: {},
          unstable_pattern: "",
          context: {},
        } as any),
      );
    });

    it("redirects if user is not a super admin", async () => {
      const user = await UserService.create({
        username: "test_user",
        role: "USER",
      });

      const cookieHeader = await loginUser(user._id);

      const res = (await loader({
        request: new Request("http://localhost/migrations", {
          headers: { cookie: cookieHeader },
        }),
        params: {},
        unstable_pattern: "",
        context: {},
      } as any)) as any;

      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/");
    });

    it("lets super admins through", async () => {
      const user = await UserService.create({
        username: "test_user",
        role: "SUPER_ADMIN",
      });

      const cookieHeader = await loginUser(user._id);

      const res = await loader({
        request: new Request("http://localhost/migrations", {
          headers: { cookie: cookieHeader },
        }),
        params: {},
        unstable_pattern: "",
        context: {},
      } as any);

      expect(res).toEqual({});
    });
  });
});
