import type { Request, RequestHandler, Response } from "express";
import type { ZodRawShape } from "zod";
import type { User } from "~/modules/users/users.types";

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
    activeTeam?: string;
  }
}

export type RouteOperation = "list" | "create" | "read" | "update" | "delete";

export type UploadedFile = {
  originalName: string;
  mimeType: string;
  size: number;
  buffer: Buffer;
};

export interface FilesConfig {
  maxFiles: number;
  fileSizeLimit?: number;
  mimeTypes?: string[];
}

export interface RouteItemConfig {
  param?: string;
  body?: ZodRawShape;
  query?: ZodRawShape;
  files?: FilesConfig;
  middleware?: RequestHandler[];
  props?: Record<string, unknown>;
  hasCors?: boolean;
  hasRawBody?: boolean;
  shouldSkipValidation?: boolean;
  shouldSkipRateLimit?: boolean;
  rateLimit?: number;
  bodyLimit?: string;
}

export interface ControllerMethodArgs {
  param?: string;
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: Record<string, unknown>;
  files: UploadedFile[];
  props?: Record<string, unknown>;
}

export interface ControllerContext {
  req: Request;
  res: Response;
  user?: User;
  activeTeam: string | null;
}

export interface ApiSuccess<T = unknown> {
  data: T;
}

export interface ApiError {
  error: {
    message: string;
    statusCode: number;
    issues?: unknown;
  };
}

export type ControllerMethod = (
  args: ControllerMethodArgs,
  context: ControllerContext,
) => ApiSuccess | Promise<ApiSuccess>;

export type CreateRunSetInput = {
  projectId: string;
  promptId?: string;
  models?: string[];
  shouldRunVerification?: boolean;
  latestSessionLimit?: number;
};

export type CreateProjectSessionInput = {
  projectId: string;
  session: Record<string, unknown>;
};

export interface Route {
  basePath: string;
  controller: Partial<Record<RouteOperation, ControllerMethod>>;
  list?: RouteItemConfig;
  create?: RouteItemConfig;
  read?: RouteItemConfig;
  update?: RouteItemConfig;
  delete?: RouteItemConfig;
}
