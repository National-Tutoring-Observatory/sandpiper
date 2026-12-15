import type { RequestHandler } from "express";
import { userIsSuperAdmin } from "../authorization/helpers/superAdmin";

export const isSuperAdmin: RequestHandler = (req, res, next) => {
  if (!userIsSuperAdmin(req.user ?? null)) {
    res.status(403).json({
      error: { message: "Super admin required", statusCode: 403 },
    });
    return;
  }

  next();
};
