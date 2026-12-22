import { beforeEach, describe, expect, it } from "vitest";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import { loader } from "../containers/supportArticles.route";

describe("supportArticles.route loader", () => {
  beforeEach(async () => {
    await clearDocumentDB();
  });

  it("returns support articles", async () => {
    const user = await UserService.create({ username: "test_user" });
    const cookieHeader = await loginUser(user._id);

    const res = await loader({
      request: new Request("http://localhost/support", {
        headers: { cookie: cookieHeader },
      }),
    } as any);

    expect(res).not.toBeInstanceOf(Response);
    expect(typeof (res as any).count).toBe("number");
    expect(Array.isArray((res as any).data)).toBe(true);
  });

  it("links only to published articles or to outside pages in a new tab", async () => {
    const user = await UserService.create({ username: "test_user" });
    const cookieHeader = await loginUser(user._id);

    const { data: articles } = (await loader({
      request: new Request("http://localhost/support", {
        headers: { cookie: cookieHeader },
      }),
    } as any)) as { data: { documentId: string; html: string }[] };

    const documentIds = articles.map((article) => article.documentId);
    const links = articles.flatMap((article) =>
      [...article.html.matchAll(/<a [^>]*>/g)].map(([tag]) => ({
        documentId: article.documentId,
        tag,
        href: tag.match(/href="([^"]*)"/)?.[1] ?? "",
      })),
    );
    const outsideLinks = links.filter(({ href }) => /^https?:/.test(href));
    const articleLinks = links.filter(({ href }) => !/^https?:/.test(href));

    expect(outsideLinks.length).toBeGreaterThan(0);
    expect(
      outsideLinks.filter(
        ({ tag }) =>
          !tag.includes('target="_blank"') ||
          !tag.includes('rel="noopener noreferrer"'),
      ),
    ).toEqual([]);

    expect(articleLinks.length).toBeGreaterThan(0);
    expect(
      articleLinks.filter(({ href }) => !documentIds.includes(`${href}.md`)),
    ).toEqual([]);
  });
});
