import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import expectAuthRequired from "../../../../test/helpers/expectAuthRequired";
import loginUser from "../../../../test/helpers/loginUser";
import { action, loader } from "../containers/featureFlag.route";
import { FeatureFlagService } from "../featureFlag";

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

  describe("action - ADD_USERS_TO_FEATURE_FLAG", () => {
    it("adds feature flag to multiple users atomically", async () => {
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        githubId: 1,
        featureFlags: [],
      });

      const featureFlag = await FeatureFlagService.create({
        name: "beta-feature",
      });

      const user1 = await UserService.create({
        username: "user1",
        githubId: 2,
      });

      const user2 = await UserService.create({
        username: "user2",
        githubId: 3,
      });

      const cookieHeader = await loginUser(admin._id);

      const body = JSON.stringify({
        intent: "ADD_USERS_TO_FEATURE_FLAG",
        payload: { userIds: [user1._id, user2._id] },
      });

      await action({
        request: new Request("http://localhost/", {
          method: "PUT",
          headers: { cookie: cookieHeader },
          body,
        }),
        params: { id: featureFlag._id },
        unstable_pattern: "",
        context: {},
      } as any);

      const updatedUser1 = await UserService.findById(user1._id);
      const updatedUser2 = await UserService.findById(user2._id);

      expect(updatedUser1?.featureFlags).toContain("beta-feature");
      expect(updatedUser2?.featureFlags).toContain("beta-feature");
    });
  });

  describe("action - REMOVE_USER_FROM_FEATURE_FLAG", () => {
    it("removes feature flag from user atomically", async () => {
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        githubId: 1,
        featureFlags: [],
      });

      const featureFlag = await FeatureFlagService.create({
        name: "beta-feature",
      });

      const user = await UserService.create({
        username: "user1",
        featureFlags: ["beta-feature"],
        githubId: 2,
      });

      const cookieHeader = await loginUser(admin._id);

      const body = JSON.stringify({
        intent: "REMOVE_USER_FROM_FEATURE_FLAG",
        payload: { userId: user._id },
      });

      await action({
        request: new Request("http://localhost/", {
          method: "PUT",
          headers: { cookie: cookieHeader },
          body,
        }),
        params: { id: featureFlag._id },
        unstable_pattern: "",
        context: {},
      } as any);

      const updatedUser = await UserService.findById(user._id);
      expect(updatedUser?.featureFlags).not.toContain("beta-feature");
    });
  });

  describe("action - DELETE_FEATURE_FLAG", () => {
    it("deletes feature flag", async () => {
      const admin = await UserService.create({
        username: "admin",
        role: "SUPER_ADMIN",
        githubId: 1,
        featureFlags: [],
      });

      const featureFlag = await FeatureFlagService.create({
        name: "deprecated-flag",
      });

      const cookieHeader = await loginUser(admin._id);

      const body = JSON.stringify({
        intent: "DELETE_FEATURE_FLAG",
      });

      await action({
        request: new Request("http://localhost/", {
          method: "DELETE",
          headers: { cookie: cookieHeader },
          body,
        }),
        params: { id: featureFlag._id },
        unstable_pattern: "",
        context: {},
      } as any);

      // Verify the feature flag was deleted
      const deletedFlag = await FeatureFlagService.findById(featureFlag._id);
      expect(deletedFlag).toBeNull();
    });
  });
});
