import Markdoc, { type Schema } from "@markdoc/markdoc";
import fs from "fs";
import matter from "gray-matter";
import path from "path";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import type { Route } from "./+types/supportArticles.route";

interface SupportArticle {
  documentId: string;
  data: Record<string, unknown>;
  html: string;
}

const link: Schema = {
  ...Markdoc.nodes.link,
  transform(node, config) {
    const attributes = node.transformAttributes(config);
    const isOutsideLink = /^https?:/.test(attributes.href);
    return new Markdoc.Tag(
      "a",
      isOutsideLink
        ? { ...attributes, target: "_blank", rel: "noopener noreferrer" }
        : attributes,
      node.transformChildren(config),
    );
  },
};

export async function loader({ request }: Route.LoaderArgs) {
  await requireAuth({ request });

  const supportArticles: SupportArticle[] = [];

  const documentsInDirectory = fs
    .readdirSync(path.join(process.cwd(), "documentation"))
    .filter((file) => path.extname(file) === ".md");

  for (const document of documentsInDirectory) {
    const markdownContent = fs.readFileSync(
      path.join(process.cwd(), "documentation", document),
      "utf-8",
    );
    const data = matter(markdownContent);

    if (Object.keys(data.data).length > 0 && data.data.isPublished) {
      const ast = Markdoc.parse(data.content);

      const content = Markdoc.transform(ast, { nodes: { link } });

      const html = Markdoc.renderers.html(content);

      supportArticles.push({
        documentId: document,
        data: data.data,
        html,
      });
    }
  }

  return {
    count: supportArticles.length,
    data: supportArticles,
  };
}
