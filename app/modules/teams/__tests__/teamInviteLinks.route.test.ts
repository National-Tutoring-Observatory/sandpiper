import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/teamInviteLinks.route";
import { TeamService } from "../team";

async function setupAdmin() {
  const team = await TeamService.create({ name: "T" });
  const admin = await UserService.create({
    username: "admin",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  const cookie = await loginUser(admin._id);
  return { team, admin, cookie };
}

describe("teamInviteLinks.route", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  describe("loader", () => {
    it("redirects non-admins away", async () => {
      const team = await TeamService.create({ name: "T" });
      const member = await UserService.create({
        username: "member",
        teams: [{ team: team._id, role: "MEMBER" }],
      });
      const cookie = await loginUser(member._id);

      const resp = (await loader({
        request: new Request(
          `http://localhost/teams/${team._id}/invite-links`,
          {
            headers: { cookie },
          },
        ),
        params: { teamId: team._id },
      } as any)) as Response;

      expect(resp.status).toBe(302);
    });

    it("lets team admins through", async () => {
      const { team, cookie } = await setupAdmin();
      const result = (await loader({
        request: new Request(
          `http://localhost/teams/${team._id}/invite-links`,
          {
            headers: { cookie },
          },
        ),
        params: { teamId: team._id },
      } as any)) as any;
      expect(result).toEqual({});
    });
  });
});
