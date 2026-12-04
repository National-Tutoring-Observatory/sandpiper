import express from "express";
import fse from "fs-extra";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { ProjectService } from "~/modules/projects/project";
import { RunSetService } from "~/modules/runSets/runSet";
import type { RunSet } from "~/modules/runSets/runSets.types";
import { SessionService } from "~/modules/sessions/session";
import { TeamService } from "~/modules/teams/team";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import "../humanAnnotations.api";
import uploadHumanAnnotations from "../services/uploadHumanAnnotations.server";

const storage = vi.hoisted(() => ({
  upload: vi.fn(),
  download: vi.fn(),
}));

vi.mock("~/modules/storage/helpers/getStorageAdapter", () => ({
  default: () => ({ ...storage, remove: vi.fn(), request: vi.fn() }),
}));

vi.mock(
  "~/modules/humanAnnotations/services/uploadHumanAnnotations.server",
  () => ({ default: vi.fn() }),
);

const headers = [
  "session_id",
  "sequence_id",
  "role",
  "content",
  "annotator[Alice][0]label",
  "annotator[Bob][0]label",
];

let server: Server | undefined;
let baseUrl: string;
let cookie: string;
let runSet: RunSet;
let sessionId: string;
let tmpDir: string;

async function request(
  method: string,
  apiPath: string,
  { body, as = cookie }: { body?: BodyInit | object; as?: string | null } = {},
) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${baseUrl}${apiPath}`, {
    method,
    headers: {
      ...(as ? { cookie: as } : {}),
      ...(body === undefined || isForm
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body:
      body === undefined || isForm
        ? (body as BodyInit | undefined)
        : JSON.stringify(body),
  });
  const isCsv = response.headers.get("content-type")?.startsWith("text/csv");
  return {
    status: response.status,
    headers: response.headers,
    body: isCsv ? await response.text() : await response.json(),
  };
}

function uploadForm(
  fileName = "annotations.csv",
  body: Record<string, unknown> = {},
  type = "text/csv",
) {
  const form = new FormData();
  form.append(
    "body",
    JSON.stringify({
      headers,
      sessionIds: ["session-1"],
      annotators: ["Alice", "Bob"],
      ...body,
    }),
  );
  form.append("files", new File(["a,b"], fileName, { type }));
  return form;
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();

  const team = await TeamService.create({ name: "Team" });
  const user = await UserService.create({
    username: "user",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  cookie = await loginUser(user._id);
  const project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: team._id,
  });
  const session = await SessionService.create({
    name: "session-1.json",
    project: project._id,
  });
  sessionId = session._id;
  runSet = await RunSetService.create({
    name: "RunSet",
    project: project._id,
    annotationType: "PER_UTTERANCE",
    sessions: [session._id],
    runs: [],
  });

  tmpDir = await fse.mkdtemp(path.join(os.tmpdir(), "human-annotations-"));

  const app = express();
  getApis(app);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
  await fse.remove(tmpDir);
});

describe("permissions", () => {
  it("requires authentication", async () => {
    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations/analysis`,
      { body: { headers, sessionIds: [] }, as: null },
    );
    expect(response.status).toBe(401);
  });

  it("refuses users outside the project's team", async () => {
    const outsider = await UserService.create({
      username: "outsider",
      teams: [],
    });

    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations/analysis`,
      {
        body: { headers, sessionIds: [] },
        as: await loginUser(outsider._id),
      },
    );

    expect(response.status).toBe(403);
  });

  it("returns 404 for a run set that does not exist", async () => {
    for (const id of [new Types.ObjectId().toString(), "not-an-id"]) {
      const response = await request(
        "POST",
        `/run-sets/${id}/human-annotations/analysis`,
        { body: { headers, sessionIds: [] } },
      );
      expect(response.status).toBe(404);
    }
  });
});

describe("POST human-annotations/analysis", () => {
  it("returns the annotators, fields and matched sessions", async () => {
    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations/analysis`,
      { body: { headers, sessionIds: ["session-1", "unknown"] } },
    );

    expect(response.body.data).toEqual({
      annotators: ["Alice", "Bob"],
      annotationFields: ["label"],
      matchedSessions: [
        { sessionId: "session-1", name: "session-1.json", _id: sessionId },
      ],
      unmatchedSessionIds: ["unknown"],
      missingSessionNames: [],
    });
  });
});

describe("POST human-annotations", () => {
  it("stores the CSV, creates a run per annotator and starts processing", async () => {
    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations`,
      { body: uploadForm() },
    );

    expect(response.status).toBe(200);
    expect(response.body.data.runIds).toHaveLength(2);
    const updatedRunSet = await RunSetService.findById(runSet._id);
    expect(updatedRunSet?.runs).toEqual(response.body.data.runIds);
    expect(storage.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        uploadPath: `storage/${runSet.project}/uploads/annotations.csv`,
      }),
    );
    expect(uploadHumanAnnotations).toHaveBeenCalledWith(
      expect.objectContaining({
        runIds: response.body.data.runIds,
        annotators: ["Alice", "Bob"],
        csvPath: `storage/${runSet.project}/uploads/annotations.csv`,
      }),
    );
  });

  it("strips path traversal from the uploaded filename", async () => {
    await request("POST", `/run-sets/${runSet._id}/human-annotations`, {
      body: uploadForm("../../.env"),
    });

    expect(storage.upload).toHaveBeenCalledOnce();
    const { uploadPath } = storage.upload.mock.calls[0][0];
    expect(path.basename(uploadPath)).toBe(".env");
    expect(uploadPath).not.toContain("..");
  });

  it("rejects a CSV that is missing run set sessions", async () => {
    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations`,
      { body: uploadForm("annotations.csv", { sessionIds: [] }) },
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "CSV is missing sessions from the run set: session-1.json",
    );
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("rejects a file that is not a CSV", async () => {
    const response = await request(
      "POST",
      `/run-sets/${runSet._id}/human-annotations`,
      { body: uploadForm("image.png", {}, "image/png") },
    );

    expect(response.status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
  });
});

describe("GET annotation-template", () => {
  const encode = (config: unknown) =>
    encodeURIComponent(Buffer.from(JSON.stringify(config)).toString("base64"));

  it("returns a CSV template for the run set's sessions", async () => {
    const transcriptPath = path.join(tmpDir, "session-1.json");
    await fse.writeJSON(transcriptPath, {
      transcript: [{ _id: "u1", role: "TUTOR", content: "Hello" }],
    });
    storage.download.mockResolvedValue(transcriptPath);

    const response = await request(
      "GET",
      `/run-sets/${runSet._id}/annotation-template?config=${encode({
        annotators: ["Alice"],
        fields: [{ fieldKey: "label", slots: 1 }],
      })}`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="annotation-template-RunSet.csv"',
    );
    expect(response.body.split("\n")[0]).toBe(
      "session_id,sequence_id,role,content,annotator[Alice][0]label",
    );
    expect(storage.download).toHaveBeenCalledWith({
      sourcePath: `storage/${runSet.project}/preAnalysis/${sessionId}/session-1.json`,
    });
  });

  it("rejects a config without annotators", async () => {
    const response = await request(
      "GET",
      `/run-sets/${runSet._id}/annotation-template?config=${encode({
        annotators: [],
        fields: [{ fieldKey: "label", slots: 1 }],
      })}`,
    );

    expect(response.status).toBe(400);
  });

  it("rejects a config that is not base64 JSON", async () => {
    const response = await request(
      "GET",
      `/run-sets/${runSet._id}/annotation-template?config=not-json`,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Invalid config parameter");
  });
});
