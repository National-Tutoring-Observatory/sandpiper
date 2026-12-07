import mongoose from "mongoose";
import { AUDIT_ACTIONS } from "~/modules/audits/audit.types";

export default new mongoose.Schema({
  action: { type: String, required: true, enum: AUDIT_ACTIONS },
  performedBy: { type: mongoose.Types.ObjectId, ref: "User" },
  performedByUsername: { type: String, required: true },
  context: { type: Map, required: true, default: {} },
  createdAt: { type: Date, required: true, default: Date.now },
});
