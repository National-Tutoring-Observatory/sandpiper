import { afterEach, describe, expect, it, vi } from "vitest";
import { getHealthStatus, reportCspViolations } from "../app.services";

const REQUIRED_PARAMS = [
  "SESSION_SECRET",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "SUPER_ADMIN_GITHUB_ID",
  "AUTH_CALLBACK_URL",
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getHealthStatus", () => {
  it("reports missing required parameters", () => {
    for (const key of REQUIRED_PARAMS) vi.stubEnv(key, "");
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("STORAGE_ADAPTER", "");
    vi.stubEnv("DOCUMENTS_ADAPTER", "");

    const { data } = getHealthStatus();

    expect(data.status).toBe(200);
    expect(data.dbStatus).toBe("CONNECTED");
    expect(data.missingParameters).toEqual(REQUIRED_PARAMS);
  });

  it("checks adapter parameters only when that adapter is selected", () => {
    for (const key of REQUIRED_PARAMS) vi.stubEnv(key, "set");
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("DOCUMENTS_ADAPTER", "");
    vi.stubEnv("STORAGE_ADAPTER", "AWS_S3");
    vi.stubEnv("AWS_BUCKET", "bucket");
    vi.stubEnv("AWS_REGION", "");
    vi.stubEnv("AWS_KEY", "");
    vi.stubEnv("AWS_SECRET", "");

    const { data } = getHealthStatus();

    expect(data.missingParameters).toEqual([
      "AWS_REGION",
      "AWS_KEY",
      "AWS_SECRET",
    ]);
  });
});

describe("reportCspViolations", () => {
  it("logs each violation from a raw report body", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    reportCspViolations(
      JSON.stringify({
        "csp-report": {
          "document-uri": "https://app/x",
          "violated-directive": "script-src",
          "blocked-uri": "https://evil/x.js",
        },
      }),
    );

    expect(warn).toHaveBeenCalledWith(
      "[csp] script-src blocked https://evil/x.js on https://app/x",
    );
  });

  it("ignores a body that is not valid JSON", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => reportCspViolations("} not json {")).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });
});
