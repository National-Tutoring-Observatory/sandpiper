import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import "../app.api";

let server: Server | undefined;
let baseUrl: string;

beforeEach(async () => {
  const app = express();
  getApis(app);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

function postReport(body: string, contentType = "application/csp-report") {
  return fetch(`${baseUrl}/csp-report`, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });
}

describe("app api", () => {
  it("returns the health status inside data", async () => {
    const response = await fetch(baseUrl);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      status: 200,
      dbStatus: expect.any(String),
      cacheStatus: expect.any(String),
      missingParameters: expect.any(Array),
    });
  });

  it("logs a legacy csp report and returns 204", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await postReport(
      JSON.stringify({
        "csp-report": {
          "document-uri": "https://app/x",
          "violated-directive": "script-src",
          "blocked-uri": "https://evil/x.js",
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith(
      "[csp] script-src blocked https://evil/x.js on https://app/x",
    );
  });

  it("logs a modern reports+json report and returns 204", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await postReport(
      JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: "https://app/x",
            effectiveDirective: "img-src",
            blockedURL: "https://evil/x.png",
          },
        },
      ]),
      "application/reports+json",
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith(
      "[csp] img-src blocked https://evil/x.png on https://app/x",
    );
  });

  it("returns 204 when the report is not valid JSON", async () => {
    const response = await postReport("} not json {");
    expect(response.status).toBe(204);
  });
});
