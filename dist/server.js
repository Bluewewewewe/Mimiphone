"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/server.ts
var import_http = require("http");
var import_url = require("url");
var import_next = __toESM(require("next"));
var hostname = "0.0.0.0";
var parsedPort = parseInt(process.env.PORT || "5000", 10);
var port = Number.isNaN(parsedPort) ? 5e3 : parsedPort;
var isProduction = process.env.NODE_ENV === "production" || process.env.COZE_PROJECT_ENV === "PROD";
var dev = !isProduction;
console.log("=== Server Configuration ===");
console.log(`Environment: ${dev ? "development" : "production"}`);
console.log(`NODE_ENV: ${process.env.NODE_ENV || "not set"}`);
console.log(`COZE_PROJECT_ENV: ${process.env.COZE_PROJECT_ENV || "not set"}`);
console.log(`Hostname: ${hostname}`);
console.log(`Port: ${port} (type: ${typeof port}, raw: ${process.env.PORT || "not set"})`);
console.log(`SUPABASE_URL: ${process.env.SUPABASE_URL ? "configured" : "not set"}`);
console.log(`SUPABASE_SERVICE_ROLE_KEY: ${process.env.SUPABASE_SERVICE_ROLE_KEY ? "configured" : "not set"}`);
console.log(`SUPABASE_SECRET_KEY (fallback): ${process.env.SUPABASE_SECRET_KEY ? "configured" : "not set"}`);
console.log(`Current directory: ${process.cwd()}`);
console.log("===========================");
var REQUIRED_ENV = ["SUPABASE_URL", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
var missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);
if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) {
  missingEnv.push("SUPABASE_SERVICE_ROLE_KEY");
}
if (missingEnv.length > 0) {
  console.error(`[FATAL] \u7F3A\u5C11\u5FC5\u9700\u73AF\u5883\u53D8\u91CF: ${missingEnv.join(", ")}`);
  console.error("[FATAL] \u670D\u52A1\u4F1A\u7EE7\u7EED\u542F\u52A8\uFF0C\u4F46 /api/ready \u5C06\u8FD4\u56DE 503\uFF0C\u76F8\u5173\u529F\u80FD\u4E0D\u53EF\u7528\u3002");
} else {
  console.log("[env] \u5FC5\u9700\u73AF\u5883\u53D8\u91CF\u5DF2\u5168\u90E8\u914D\u7F6E");
}
var app = (0, import_next.default)({
  dev,
  hostname,
  port,
  dir: "./"
  // 明确指定项目根目录
});
var handle = app.getRequestHandler();
app.prepare().then(() => {
  const server = (0, import_http.createServer)(async (req, res) => {
    try {
      const parsedUrl = (0, import_url.parse)(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error("Error occurred handling", req.url, err);
      res.statusCode = 500;
      res.end("Internal server error");
    }
  });
  server.once("error", (err) => {
    console.error("Server error:", err);
    process.exit(1);
  });
  server.listen(port, hostname, () => {
    console.log(
      `> Server listening at http://${hostname}:${port} as ${dev ? "development" : process.env.COZE_PROJECT_ENV || "production"}`
    );
  });
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] \u6536\u5230 ${signal}\uFF0C\u505C\u6B62\u63A5\u6536\u65B0\u8FDE\u63A5\u2026`);
    server.close(() => {
      console.log("[shutdown] \u5728\u9014\u8BF7\u6C42\u5DF2\u6392\u7A7A\uFF0C\u9000\u51FA");
      process.exit(0);
    });
    setTimeout(() => {
      console.error("[shutdown] \u6392\u7A7A\u8D85\u65F6\uFF0C\u5F3A\u5236\u9000\u51FA");
      process.exit(1);
    }, 8e3).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}).catch((err) => {
  console.error("Failed to prepare Next.js app:", err);
  process.exit(1);
});
