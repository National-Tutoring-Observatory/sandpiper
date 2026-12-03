import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/featureFlag.route";

describe("featureFlag.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects to / when there is no session cookie", async () => {
      await expectAuthRequired(() =>
        loader({
          request: new Request("http://localhost/"),
          params: { id: "test-id" },
          unstable_pattern: "",
          context: {},
        } as any),
      );
    });

    it("redirects to the feature flags list when the flag does not exist", async () => {
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        githubId: 1,
        featureFlags: [],
        teams: [],
      });
      const cookieHeader = await loginUser(admin._id);

      const result = await loader({
        request: new Request("http://localhost/", {
          headers: { cookie: cookieHeader },
        }),
        params: { id: "000000000000000000000001" },
        unstable_pattern: "",
        context: {},
      } as any);

      expect(result).toBeInstanceOf(Response);
      expect((result as Response).headers.get("Location")).toBe(
        "/admin/featureFlags",
      );
    });
  });
});
