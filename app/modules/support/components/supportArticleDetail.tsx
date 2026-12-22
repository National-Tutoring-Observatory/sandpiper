import { useEffect, useRef, type MouseEvent } from "react";
import type { SupportArticle } from "../support.types";

export default function SupportArticleDetail({
  article,
  supportArticles,
  onSupportArticleClicked,
}: {
  article: SupportArticle;
  supportArticles: SupportArticle[];
  onSupportArticleClicked: (selectedDocumentId: string) => void;
}) {
  const articleRef = useRef<HTMLDivElement>(null);

  // The panel keeps its scroll position when the article changes.
  useEffect(() => {
    articleRef.current?.scrollIntoView();
  }, [article.documentId]);

  // Articles link to each other by file name without the extension: [Files](files).
  const onArticleClicked = (event: MouseEvent<HTMLDivElement>) => {
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    const linkedArticle = supportArticles.find(
      ({ documentId }) => documentId === `${href}.md`,
    );
    if (!linkedArticle) return;
    event.preventDefault();
    onSupportArticleClicked(linkedArticle.documentId);
  };

  return (
    <div ref={articleRef} className="scroll-mt-32 px-4">
      <div
        key={article.documentId}
        className="[&_h1]:mb-4 [&_h1]:scroll-m-20 [&_h1]:text-4xl [&_h1]:font-extrabold [&_h1]:tracking-tight [&_h1]:text-balance"
      >
        <div className="[&_h2]:mb-2 [&_h2]:scroll-m-20 [&_h2]:border-b [&_h2]:pb-2 [&_h2]:text-3xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:first:mt-0">
          <div className="[&_p]:leading-7 [&_p]:[&:not(:first-child)]:mb-6">
            <div className="[&_ol]:my-6 [&_ol]:ml-6 [&_ol]:list-decimal [&_ul]:my-6 [&_ul]:ml-6 [&_ul]:list-disc [&_ol]:[&>li]:mt-2 [&_ul]:[&>li]:mt-2">
              <div
                className="[&_a]:underline [&_a]:underline-offset-4"
                onClick={onArticleClicked}
                dangerouslySetInnerHTML={{ __html: article.html }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
