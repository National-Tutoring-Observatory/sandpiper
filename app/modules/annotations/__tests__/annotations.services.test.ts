import type { Request, Response } from "express";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectService } from "~/modules/projects/project";
import type { Run } from "~/modules/runs/runs.types";
import { SessionService } from "~/modules/sessions/session";
import type { SessionFile } from "~/modules/sessions/sessions.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import createTestRun from "../../../../test/helpers/createTestRun";
import type { ControllerContext } from "../../api/api.types";
import { voteOnAnnotation } from "../annotations.services";

const storage = vi.hoisted(() => ({
  file: null as unknown,
  upload: vi.fn(),
}));

vi.mock("~/modules/storage/helpers/getStorageAdapter", () => ({
  default: () => ({
    download: vi.fn().mockResolvedValue("/tmp/mocked-path"),
    upload: storage.upload,
  }),
}));

vi.mock("fs-extra", () => ({
  default: { readJSON: vi.fn(async () => structuredClone(storage.file)) },
}));

let user: User;
let run: Run;
let sessionId: string;

function makeContext(contextUser: User = user): ControllerContext {
  return {
    req: {} as Request,
    res: {} as Response,
    user: contextUser,
    activeTeam: null,
  };
}

function uploadedFile(): SessionFile {
  const { file } = storage.upload.mock.calls[0][0];
  return JSON.parse(file.buffer.toString());
}

beforeEach(async () => {
  await clearDocumentDB();
  storage.upload.mockReset();
  storage.file = {
    transcript: [
      {
        _id: "u1",
        annotations: [{ _id: "a1", identifiedBy: "AI", votingReason: "old" }],
      },
    ],
    annotations: [{ _id: "s1", identifiedBy: "AI" }],
  };

  const teamId = new Types.ObjectId().toString();
  user = await UserService.create({
    username: "member",
    teams: [{ team: teamId, role: "MEMBER" }],
  });
  const project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: teamId,
  });
  const session = await SessionService.create({
    name: "session.json",
    project: project._id,
  });
  sessionId = session._id;
  run = await createTestRun({ name: "Run", project: project._id });
});

describe("voteOnAnnotation", () => {
  it("marks a per-utterance annotation and clears its reason", async () => {
    const { data } = await voteOnAnnotation(
      {
        runId: run._id,
        sessionId,
        utteranceId: "u1",
        annotationIndex: 0,
        markedAs: "UP_VOTED",
      },
      makeContext(),
    );

    expect(data.markedAs).toBe("UP_VOTED");
    expect(data.votingReason).toBeUndefined();
    expect(storage.upload.mock.calls[0][0].uploadPath).toBe(
      `storage/${run.project}/runs/${run._id}/${sessionId}/session.json`,
    );
    expect(uploadedFile().transcript[0].annotations[0].markedAs).toBe(
      "UP_VOTED",
    );
  });

  it("removes the vote when the same vote is sent again", async () => {
    storage.file = {
      transcript: [
        {
          _id: "u1",
          annotations: [
            { _id: "a1", identifiedBy: "AI", markedAs: "UP_VOTED" },
          ],
        },
      ],
    };

    const { data } = await voteOnAnnotation(
      {
        runId: run._id,
        sessionId,
        utteranceId: "u1",
        annotationIndex: 0,
        markedAs: "UP_VOTED",
      },
      makeContext(),
    );

    expect(data.markedAs).toBeUndefined();
  });

  it("saves a voting reason on a per-session annotation", async () => {
    const perSessionRun = await createTestRun({
      name: "Run",
      project: run.project,
      annotationType: "PER_SESSION",
    });

    const { data } = await voteOnAnnotation(
      {
        runId: perSessionRun._id,
        sessionId,
        utteranceId: "ignored",
        annotationIndex: 0,
        votingReason: "Looks wrong",
      },
      makeContext(),
    );

    expect(data.votingReason).toBe("Looks wrong");
    expect(uploadedFile().annotations[0].votingReason).toBe("Looks wrong");
  });

  it("returns 404 for a missing annotation without uploading", async () => {
    await expect(
      voteOnAnnotation(
        {
          runId: run._id,
          sessionId,
          utteranceId: "u1",
          annotationIndex: 5,
          markedAs: "UP_VOTED",
        },
        makeContext(),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("returns 404 for a session in another project", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: new Types.ObjectId().toString(),
    });
    const otherSession = await SessionService.create({
      name: "other.json",
      project: otherProject._id,
    });

    await expect(
      voteOnAnnotation(
        {
          runId: run._id,
          sessionId: otherSession._id,
          utteranceId: "u1",
          annotationIndex: 0,
          markedAs: "UP_VOTED",
        },
        makeContext(),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 404 for an invalid run id", async () => {
    await expect(
      voteOnAnnotation(
        {
          runId: "not-an-id",
          sessionId,
          utteranceId: "u1",
          annotationIndex: 0,
          markedAs: "UP_VOTED",
        },
        makeContext(),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 403 for a user outside the project's team", async () => {
    const outsider = await UserService.create({
      username: "outsider",
      teams: [{ team: new Types.ObjectId().toString(), role: "ADMIN" }],
    });

    await expect(
      voteOnAnnotation(
        {
          runId: run._id,
          sessionId,
          utteranceId: "u1",
          annotationIndex: 0,
          markedAs: "UP_VOTED",
        },
        makeContext(outsider),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(storage.upload).not.toHaveBeenCalled();
  });
});
