import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { getAvailableProviders } from "~/modules/llm/modelRegistry";
import { ProjectService } from "~/modules/projects/project";
import type { Project } from "~/modules/projects/projects.types";
import { PromptService } from "~/modules/prompts/prompt";
import { RunSetService } from "~/modules/runSets/runSet";
import type { RunSet } from "~/modules/runSets/runSets.types";
import type { Run } from "~/modules/runs/runs.types";
import { TeamService } from "~/modules/teams/team";
import type { Team } from "~/modules/teams/teams.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import createTestRun from "../../../../test/helpers/createTestRun";
import loginUser from "../../../../test/helpers/loginUser";
import { EvaluationService } from "../evaluation";
import "../evaluations.api";
import type { Evaluation } from "../evaluations.types";

const testModel = getAvailableProviders()[0].models[0].code;

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let user: User;
let cookie: string;
let project: Project;
let run1: Run;
let run2: Run;
let runSet: RunSet;
let evaluation: Evaluation;

async function request(
  method: string,
  path: string,
  { body, as = cookie }: { body?: unknown; as?: string | null } = {},
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(as ? { cookie: as } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

function evaluationsPath(projectId = project._id, runSetId = runSet._id) {
  return `/projects/${projectId}/run-sets/${runSetId}/evaluations`;
}

function createCompleteRun(name: string, fieldKey = "label") {
  return createTestRun({
    name,
    project: project._id,
    isComplete: true,
    snapshot: {
      prompt: {
        name: "Prompt",
        userPrompt: "Prompt",
        annotationSchema: [{ fieldKey, value: "", isSystem: false }],
        annotationType: "PER_UTTERANCE",
        version: 1,
        systemPrompt: "",
        verifySystemPrompt: "",
        adjudicateSystemPrompt: "",
      },
      model: { code: testModel, name: "Model", provider: "test" },
    },
  });
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.restoreAllMocks();
  vi.spyOn(EvaluationService, "start").mockResolvedValue();
  vi.spyOn(EvaluationService, "startAdjudication").mockResolvedValue();

  team = await TeamService.create({ name: "Team" });
  user = await UserService.create({
    username: "user",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  cookie = await loginUser(user._id);
  project = await ProjectService.create({
    name: "Project",
    createdBy: user._id,
    team: team._id,
  });
  run1 = await createCompleteRun("Run 1");
  run2 = await createCompleteRun("Run 2");
  runSet = await RunSetService.create({
    name: "RunSet",
    project: project._id,
    annotationType: "PER_UTTERANCE",
    runs: [run1._id, run2._id],
  });
  evaluation = await EvaluationService.create({
    name: "Eval",
    project: project._id,
    runSet: runSet._id,
    baseRun: run1._id,
    runs: [run1._id, run2._id],
  });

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
});

describe("GET evaluations", () => {
  it("requires authentication", async () => {
    const response = await request("GET", evaluationsPath(), { as: null });
    expect(response.status).toBe(401);
  });

  it("lists and searches the run set's evaluations", async () => {
    await EvaluationService.create({
      name: "Second",
      project: project._id,
      runSet: runSet._id,
      runs: [],
    });

    const all = await request("GET", evaluationsPath());
    const searched = await request(
      "GET",
      `${evaluationsPath()}?searchValue=Second&sort=name`,
    );

    expect(all.body.count).toBe(2);
    expect(searched.body.data.map((e: Evaluation) => e.name)).toEqual([
      "Second",
    ]);
  });

  it("refuses users outside the project's team", async () => {
    const outsider = await UserService.create({
      username: "outsider",
      teams: [],
    });

    const response = await request("GET", evaluationsPath(), {
      as: await loginUser(outsider._id),
    });

    expect(response.status).toBe(403);
  });

  it("returns 404 for a run set from another project", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: team._id,
    });

    const response = await request(
      "GET",
      evaluationsPath(otherProject._id, runSet._id),
    );

    expect(response.status).toBe(404);
  });
});

describe("POST evaluations", () => {
  const body = () => ({
    name: " New Eval ",
    baseRun: run1._id,
    selectedRuns: [run2._id],
    selectedAnnotationFields: ["label"],
  });

  it("creates and starts the evaluation", async () => {
    const response = await request("POST", evaluationsPath(), {
      body: body(),
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      name: "New Eval",
      baseRun: run1._id,
      runs: [run1._id, run2._id],
      annotationFields: ["label"],
      isRunning: true,
    });
    expect(EvaluationService.start).toHaveBeenCalledWith(
      expect.objectContaining({ _id: response.body.data._id }),
    );
  });

  it("returns field codes for missing inputs", async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ name: " " }, "name"],
      [{ baseRun: "" }, "baseRun"],
      [{ selectedRuns: [] }, "runs"],
      [{ selectedAnnotationFields: [] }, "annotationFields"],
    ];

    for (const [override, code] of cases) {
      const response = await request("POST", evaluationsPath(), {
        body: { ...body(), ...override },
      });
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe(code);
    }
  });

  it("rejects runs from another project", async () => {
    const otherProject = await ProjectService.create({
      name: "Other",
      createdBy: user._id,
      team: team._id,
    });
    const foreignRun = await createTestRun({
      name: "Foreign",
      project: otherProject._id,
      isComplete: true,
    });

    const response = await request("POST", evaluationsPath(), {
      body: { ...body(), selectedRuns: [foreignRun._id] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/could not be found/i);
  });

  it("rejects runs that are not complete", async () => {
    const pending = await createTestRun({
      name: "Pending",
      project: project._id,
    });

    const response = await request("POST", evaluationsPath(), {
      body: { ...body(), selectedRuns: [pending._id] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      'Run "Pending" is not selectable: Run is not complete',
    );
  });

  it("rejects runs that share no annotation fields", async () => {
    const other = await createCompleteRun("Other fields", "different");

    const response = await request("POST", evaluationsPath(), {
      body: { ...body(), selectedRuns: [other._id] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/same sessions/);
  });

  it("refuses users who cannot manage runs", async () => {
    const superAdmin = await UserService.create({
      username: "super",
      role: "SUPER_ADMIN",
      teams: [],
    });

    const response = await request("POST", evaluationsPath(), {
      body: body(),
      as: await loginUser(superAdmin._id),
    });

    expect(response.status).toBe(403);
    expect(EvaluationService.start).not.toHaveBeenCalled();
  });
});

describe("GET evaluation", () => {
  it("returns the evaluation, its runs and its prompt", async () => {
    const response = await request(
      "GET",
      `${evaluationsPath()}/${evaluation._id}`,
    );

    expect(response.body.data.evaluation._id).toBe(evaluation._id);
    expect(response.body.data.evaluationRuns).toHaveLength(2);
    expect(response.body.data.evaluationPrompt).toEqual({
      promptId: run1.prompt,
      promptVersion: 1,
    });
  });

  it("returns 404 for an evaluation from another run set", async () => {
    const otherRunSet = await RunSetService.create({
      name: "Other",
      project: project._id,
      annotationType: "PER_UTTERANCE",
      runs: [],
    });
    const foreign = await EvaluationService.create({
      name: "Foreign",
      project: project._id,
      runSet: otherRunSet._id,
      runs: [],
    });

    const response = await request(
      "GET",
      `${evaluationsPath()}/${foreign._id}`,
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 for an invalid evaluation id", async () => {
    const response = await request("GET", `${evaluationsPath()}/not-an-id`);
    expect(response.status).toBe(404);
  });
});

describe("POST adjudications", () => {
  let promptId: string;

  const adjudicationsPath = (evaluationId = evaluation._id) =>
    `${evaluationsPath()}/${evaluationId}/adjudications`;

  const body = () => ({
    selectedRuns: [run1._id, run2._id],
    modelCode: testModel,
    promptId,
    promptVersion: 1,
  });

  beforeEach(async () => {
    const prompt = await PromptService.create({
      name: "Own",
      annotationType: "PER_UTTERANCE",
      team: team._id,
    });
    promptId = prompt._id;
  });

  it("starts the adjudication", async () => {
    const response = await request("POST", adjudicationsPath(), {
      body: body(),
    });

    expect(response.status).toBe(200);
    expect(EvaluationService.startAdjudication).toHaveBeenCalledWith({
      evaluationId: evaluation._id,
      selectedRunIds: [run1._id, run2._id],
      modelCode: testModel,
      projectId: project._id,
      runSetId: runSet._id,
      promptId,
      promptVersion: 1,
      userId: user._id,
    });
  });

  it("returns 404 for a prompt from another team", async () => {
    const teamB = await TeamService.create({ name: "Team B" });
    await UserService.updateById(user._id, {
      teams: [
        { team: team._id, role: "ADMIN" },
        { team: teamB._id, role: "ADMIN" },
      ],
    });
    const foreignPrompt = await PromptService.create({
      name: "Foreign",
      annotationType: "PER_UTTERANCE",
      team: teamB._id,
    });

    const response = await request("POST", adjudicationsPath(), {
      body: { ...body(), promptId: foreignPrompt._id },
    });

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe("Prompt not found");
  });

  it("returns 404 for an evaluation from another run set", async () => {
    const otherRunSet = await RunSetService.create({
      name: "Other",
      project: project._id,
      annotationType: "PER_UTTERANCE",
      runs: [],
    });
    const foreign = await EvaluationService.create({
      name: "Foreign",
      project: project._id,
      runSet: otherRunSet._id,
      runs: [],
    });

    const response = await request("POST", adjudicationsPath(foreign._id), {
      body: body(),
    });

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe("Evaluation not found");
  });

  it("rejects runs outside the run set", async () => {
    const foreignRun = await createCompleteRun("Foreign");

    const response = await request("POST", adjudicationsPath(), {
      body: { ...body(), selectedRuns: [run1._id, foreignRun._id] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("runs");
  });

  it("rejects fewer than two runs", async () => {
    const response = await request("POST", adjudicationsPath(), {
      body: { ...body(), selectedRuns: [run1._id] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("runs");
  });

  it("rejects a model code that is not in the config", async () => {
    const response = await request("POST", adjudicationsPath(), {
      body: { ...body(), modelCode: "not.a.real.model" },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("model");
    expect(EvaluationService.startAdjudication).not.toHaveBeenCalled();
  });
});
