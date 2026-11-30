import express from "express";
import registerApi from "../api/helpers/registerApi";
import cspReportController from "./cspReport.controller.js";
import healthController from "./health.controller.js";

registerApi([
  {
    basePath: "",
    controller: healthController,
    list: {},
  },
  {
    basePath: "/csp-report",
    controller: cspReportController,
    create: {
      // Browsers send reports as these content types, which express.json skips.
      middleware: [
        express.text({
          type: ["application/csp-report", "application/reports+json"],
        }),
      ],
    },
  },
]);
