import type { Response } from "express";

export default function sendCsv(
  res: Response,
  { csv, filename }: { csv: string; filename: string },
) {
  res
    .set({
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-cache, no-store, must-revalidate",
    })
    .send(csv);
}
