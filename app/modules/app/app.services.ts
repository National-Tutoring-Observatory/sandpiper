import mongoose from "mongoose";
import { redis } from "~/modules/queues/helpers/createQueue";
import parseCspReport from "./helpers/parseCspReport";

function getMissingParams(paramKeys: string[]): string[] {
  return paramKeys.filter((paramKey) => !process.env[paramKey]);
}

export function getHealthStatus() {
  const { LLM_PROVIDER, STORAGE_ADAPTER, DOCUMENTS_ADAPTER } = process.env;
  const isDocumentDB = DOCUMENTS_ADAPTER === "DOCUMENT_DB";

  const missingParameters = [
    ...(LLM_PROVIDER === "AI_GATEWAY"
      ? getMissingParams([
          "AI_GATEWAY_KEY",
          "AI_GATEWAY_BASE_URL",
          "AI_GATEWAY_PROVIDER",
        ])
      : []),
    ...(STORAGE_ADAPTER === "AWS_S3"
      ? getMissingParams(["AWS_BUCKET", "AWS_REGION", "AWS_KEY", "AWS_SECRET"])
      : []),
    ...(isDocumentDB
      ? getMissingParams([
          "DOCUMENT_DB_CONNECTION_STRING",
          "DOCUMENT_DB_USERNAME",
          "DOCUMENT_DB_PASSWORD",
          "REDIS_URL",
        ])
      : []),
    ...getMissingParams([
      "SESSION_SECRET",
      "GITHUB_CLIENT_ID",
      "GITHUB_CLIENT_SECRET",
      "SUPER_ADMIN_GITHUB_ID",
      "AUTH_CALLBACK_URL",
    ]),
  ];

  const dbStatus = isDocumentDB
    ? mongoose.STATES[mongoose.connection.readyState].toUpperCase()
    : "CONNECTED";
  const cacheStatus = redis.status === "ready" ? "CONNECTED" : "DISCONNECTED";

  return {
    data: { status: 200, dbStatus, cacheStatus, missingParameters },
  };
}

export function reportCspViolations(rawBody: unknown) {
  try {
    const payload = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    for (const violation of parseCspReport(payload)) {
      console.warn(
        `[csp] ${violation.directive} blocked ${violation.blockedUri} on ${violation.documentUri}`,
      );
    }
  } catch {
    // Reports are best-effort telemetry — never fail the browser's beacon.
  }
}
