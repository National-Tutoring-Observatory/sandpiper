import express, { type RequestHandler } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { UserService } from "~/modules/users/user";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import type { ControllerMethod, FilesConfig, UploadedFile } from "../api.types";
import ROUTES from "../apis";
import getApis from "../helpers/getApis";
import registerApi from "../helpers/registerApi";

let server: Server | undefined;

async function startApp(): Promise<string> {
  const app = express();
  getApis(app);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

const respondWith =
  (data: unknown): ControllerMethod =>
  async () => ({ data });

beforeEach(() => {
  ROUTES.length = 0;
});

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

describe("getApis", () => {
  it("mounts each operation on its HTTP method and path", async () => {
    registerApi({
      basePath: "/things",
      controller: {
        list: respondWith("list"),
        create: respondWith("create"),
        read: respondWith("read"),
        update: respondWith("update"),
        delete: respondWith("delete"),
      },
      list: {},
      create: {},
      read: { param: "id" },
      update: { param: "id" },
      delete: { param: "id" },
    });
    const baseUrl = await startApp();

    const cases = [
      ["GET", "/api/things", "list"],
      ["POST", "/api/things", "create"],
      ["GET", "/api/things/123", "read"],
      ["PUT", "/api/things/123", "update"],
      ["DELETE", "/api/things/123", "delete"],
    ];
    for (const [method, path, expected] of cases) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: expected });
    }
  });

  it("passes the path param to the controller", async () => {
    const read = vi.fn(respondWith("ok"));
    registerApi({
      basePath: "/things",
      controller: { read },
      read: { param: "id" },
    });
    const baseUrl = await startApp();

    await fetch(`${baseUrl}/api/things/abc123`);
    expect(read.mock.calls[0][0].param).toBe("abc123");
  });

  it("passes a param declared in the basePath to the controller", async () => {
    const create = vi.fn(respondWith("ok"));
    registerApi({
      basePath: "/things/:id/regenerate",
      controller: { create },
      create: { param: "id" },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things/abc123/regenerate`, {
      method: "POST",
    });
    expect(res.status).toBe(200);
    expect(create.mock.calls[0][0].param).toBe("abc123");
  });

  it("does not mount an operation that has no controller method", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: {},
      create: {},
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, { method: "POST" });
    expect(res.status).toBe(404);
  });

  it("does not mount an operation that is not declared", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list"), create: respondWith("create") },
      list: {},
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, { method: "POST" });
    expect(res.status).toBe(404);
  });

  it("parses JSON request bodies", async () => {
    const create = vi.fn(respondWith("ok"));
    registerApi({
      basePath: "/things",
      controller: { create },
      create: { body: { name: z.string() } },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Alice" }),
    });
    expect(res.status).toBe(200);
    expect(create.mock.calls[0][0].body).toEqual({ name: "Alice" });
  });

  it("rejects JSON bodies over 100kb by default", async () => {
    const create = vi.fn(respondWith("ok"));
    registerApi({
      basePath: "/things",
      controller: { create },
      create: { body: { name: z.string() } },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "a".repeat(150 * 1024) }),
    });
    expect(res.status).toBe(413);
    expect(create).not.toHaveBeenCalled();
  });

  it("accepts JSON bodies up to the route's bodyLimit", async () => {
    const create = vi.fn(respondWith("ok"));
    registerApi({
      basePath: "/things",
      controller: { create },
      create: { body: { name: z.string() }, bodyLimit: "200kb" },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "a".repeat(150 * 1024) }),
    });
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalled();
  });

  it("passes the unparsed body when hasRawBody is set", async () => {
    const create = vi.fn<ControllerMethod>(async (_args, { req }) => ({
      data: req.body,
    }));
    registerApi({
      basePath: "/things",
      controller: { create },
      create: { hasRawBody: true },
    });
    const baseUrl = await startApp();

    const raw = '{"name": "Alice"}';
    const res = await fetch(`${baseUrl}/api/things`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw,
    });
    expect(await res.json()).toEqual({ data: raw });
  });

  describe("files", () => {
    function uploadForm(
      files: Array<{ name: string; type: string; content: string }>,
      body?: unknown,
    ) {
      const form = new FormData();
      if (body !== undefined) form.append("body", JSON.stringify(body));
      for (const { name, type, content } of files) {
        form.append("uploads", new File([content], name, { type }));
      }
      return form;
    }

    async function registerUploadRoute(files: FilesConfig) {
      const create = vi.fn(respondWith("ok"));
      registerApi({
        basePath: "/things",
        controller: { create },
        create: { files, body: { tags: z.array(z.string()) } },
      });
      return { create, baseUrl: await startApp() };
    }

    const csv = { name: "data.csv", type: "text/csv", content: "a,b" };

    it("passes the files and the parsed body to the controller", async () => {
      const { create, baseUrl } = await registerUploadRoute({ maxFiles: 2 });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([csv, { ...csv, name: "more.csv", content: "c,d" }], {
          tags: ["x"],
        }),
      });

      expect(res.status).toBe(200);
      const [args] = create.mock.calls[0];
      expect(args.body).toEqual({ tags: ["x"] });
      expect(
        args.files.map((file: UploadedFile) => ({
          ...file,
          buffer: file.buffer.toString(),
        })),
      ).toEqual([
        {
          originalName: "data.csv",
          mimeType: "text/csv",
          size: 3,
          buffer: "a,b",
        },
        {
          originalName: "more.csv",
          mimeType: "text/csv",
          size: 3,
          buffer: "c,d",
        },
      ]);
    });

    it("rejects a request with no files", async () => {
      const { create, baseUrl } = await registerUploadRoute({ maxFiles: 1 });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([], { tags: [] }),
      });

      expect(res.status).toBe(400);
      expect((await res.json()).error.message).toBe("No files uploaded");
      expect(create).not.toHaveBeenCalled();
    });

    it("rejects more files than maxFiles", async () => {
      const { create, baseUrl } = await registerUploadRoute({ maxFiles: 1 });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([csv, csv], { tags: [] }),
      });

      expect(res.status).toBe(400);
      expect(create).not.toHaveBeenCalled();
    });

    it("returns 413 for a file over the size limit", async () => {
      const { create, baseUrl } = await registerUploadRoute({
        maxFiles: 1,
        fileSizeLimit: 2,
      });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([csv], { tags: [] }),
      });

      expect(res.status).toBe(413);
      expect(create).not.toHaveBeenCalled();
    });

    it("rejects a file type that is not allowed", async () => {
      const { create, baseUrl } = await registerUploadRoute({
        maxFiles: 1,
        mimeTypes: ["text/csv"],
      });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([{ name: "a.png", type: "image/png", content: "x" }], {
          tags: [],
        }),
      });

      expect(res.status).toBe(400);
      expect(create).not.toHaveBeenCalled();
    });

    it("validates the body sent alongside the files", async () => {
      const { create, baseUrl } = await registerUploadRoute({ maxFiles: 1 });

      const res = await fetch(`${baseUrl}/api/things`, {
        method: "POST",
        body: uploadForm([csv], { tags: "not-an-array" }),
      });

      expect(res.status).toBe(400);
      expect(create).not.toHaveBeenCalled();
    });
  });

  it("runs route middleware before the controller", async () => {
    const block: RequestHandler = (_req, res) => {
      res.status(401).json({ blocked: true });
    };
    const list = vi.fn(respondWith("list"));
    registerApi({
      basePath: "/things",
      controller: { list },
      list: { middleware: [block] },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ blocked: true });
    expect(list).not.toHaveBeenCalled();
  });

  it("sets req.user before route middleware runs", async () => {
    await clearDocumentDB();
    const user = await UserService.create({ username: "test_user" });
    const cookie = await loginUser(user._id);
    let seenUserId: string | undefined;
    const capture: RequestHandler = (req, _res, next) => {
      seenUserId = req.user?._id;
      next();
    };
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: { middleware: [capture] },
    });
    const baseUrl = await startApp();

    await fetch(`${baseUrl}/api/things`, { headers: { cookie } });
    expect(seenUserId).toEqual(user._id);
  });

  it("validates the request before the controller", async () => {
    const list = vi.fn(respondWith("list"));
    registerApi({
      basePath: "/things",
      controller: { list },
      list: { query: { sort: z.enum(["asc", "desc"]) } },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things?sort=sideways`);
    expect(res.status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it("returns 429 once the rate limit is reached", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: { rateLimit: 1 },
    });
    const baseUrl = await startApp();

    expect((await fetch(`${baseUrl}/api/things`)).status).toBe(200);
    const res = await fetch(`${baseUrl}/api/things`);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      message: "Too many requests, please try again later.",
      statusCode: 429,
    });
  });

  it("skips the rate limit when shouldSkipRateLimit is set", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: { rateLimit: 1, shouldSkipRateLimit: true },
    });
    const baseUrl = await startApp();

    await fetch(`${baseUrl}/api/things`);
    expect((await fetch(`${baseUrl}/api/things`)).status).toBe(200);
  });

  it("adds CORS headers when hasCors is set", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: { hasCors: true },
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, {
      headers: { Origin: "http://example.com" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("does not add CORS headers by default", async () => {
    registerApi({
      basePath: "/things",
      controller: { list: respondWith("list") },
      list: {},
    });
    const baseUrl = await startApp();

    const res = await fetch(`${baseUrl}/api/things`, {
      headers: { Origin: "http://example.com" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
