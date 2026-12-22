/**
 * @vitest-environment jsdom
 */
import { Sheet, SheetContent } from "@/components/ui/sheet";
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SupportArticlesContainer from "../containers/supportArticles.container";

const supportArticles = [
  {
    documentId: "de-identification.md",
    data: { title: "De-identification" },
    html: `<article><h1>About de-identification</h1><p><strong><a href="files">Files</a></strong> <a href="https://example.com/guide" target="_blank" rel="noopener noreferrer">Guide</a></p></article>`,
  },
  {
    documentId: "files.md",
    data: { title: "Files" },
    html: `<article><h1>About files</h1></article>`,
  },
];

async function openDeIdentificationArticle() {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <Sheet open>
          <SheetContent>
            <SupportArticlesContainer />
          </SheetContent>
        </Sheet>
      ),
    },
    {
      path: "/api/supportArticles",
      loader: () => ({ count: supportArticles.length, data: supportArticles }),
    },
  ]);
  render(<Stub />);
  fireEvent.click(
    await screen.findByRole("button", { name: "De-identification" }),
  );
}

function clickLink(name: string) {
  const link = screen.getByRole("link", { name });
  const click = createEvent.click(link);
  fireEvent(link, click);
  return click;
}

describe("support article links", () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    // jsdom does not implement scrollIntoView.
    Element.prototype.scrollIntoView = scrollIntoView;
    scrollIntoView.mockClear();
  });

  // This repo does not enable vitest globals, so RTL's automatic cleanup
  // between tests never registers.
  afterEach(cleanup);

  it("opens a linked article in the panel, from the top", async () => {
    await openDeIdentificationArticle();
    scrollIntoView.mockClear();

    const click = clickLink("Files");

    expect(click.defaultPrevented).toBe(true);
    expect(screen.getByRole("heading", { name: "About files" })).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "About de-identification" }),
    ).toBeNull();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("leaves outside links to the browser", async () => {
    await openDeIdentificationArticle();

    const click = clickLink("Guide");

    expect(click.defaultPrevented).toBe(false);
    expect(
      screen.getByRole("heading", { name: "About de-identification" }),
    ).toBeTruthy();
  });
});
