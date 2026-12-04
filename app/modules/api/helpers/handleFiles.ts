import type { RequestHandler, Response } from "express";
import multer from "multer";
import type { FilesConfig, UploadedFile } from "../api.types";

const DEFAULT_FILE_SIZE_LIMIT = 10 * 1024 * 1024;

function sendError(res: Response, statusCode: number, message: string) {
  res.status(statusCode).json({ error: { message, statusCode } });
}

export default function handleFiles({
  maxFiles,
  fileSizeLimit = DEFAULT_FILE_SIZE_LIMIT,
  mimeTypes,
}: FilesConfig): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: fileSizeLimit, files: maxFiles },
    fileFilter: (_req, file, accept) => {
      if (mimeTypes && !mimeTypes.includes(file.mimetype)) {
        return accept(new Error(`File type ${file.mimetype} is not allowed`));
      }
      accept(null, true);
    },
  }).array("uploads", maxFiles);

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error) {
        const isTooLarge =
          error instanceof multer.MulterError &&
          error.code === "LIMIT_FILE_SIZE";
        return sendError(
          res,
          isTooLarge ? 413 : 400,
          error instanceof Error ? error.message : "Upload failed",
        );
      }

      const files: UploadedFile[] = (
        (req.files ?? []) as Express.Multer.File[]
      ).map((file) => ({
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      }));
      if (files.length === 0) {
        return sendError(res, 400, "No files uploaded");
      }
      res.locals.files = files;

      // Arrays and objects can't be form fields, so the JSON body is sent
      // as a single "body" field.
      try {
        req.body =
          typeof req.body?.body === "string" ? JSON.parse(req.body.body) : {};
      } catch {
        return sendError(res, 400, "Invalid body");
      }
      next();
    });
  };
}
