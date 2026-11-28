import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { getConfig } from "./src/config.mjs";
import { getCityAirQuality, listCities } from "./src/airQualityService.mjs";
import { validateChatRequest, validateAssistantOutput } from "./src/safetyValidator.mjs";
import { generateAssistantReply } from "./src/llmService.mjs";
import { createAuthService } from "./src/authService.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

function readJsonBody(req) {
  if (req.body !== undefined) {
    try {
      if (typeof req.body === "string") {
        return Promise.resolve(req.body ? JSON.parse(req.body) : {});
      }
      if (Buffer.isBuffer(req.body)) {
        const text = req.body.toString("utf8");
        return Promise.resolve(text ? JSON.parse(text) : {});
      }
      return Promise.resolve(req.body && typeof req.body === "object" ? req.body : {});
    } catch {
      return Promise.reject(new Error("INVALID_JSON"));
    }
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function isAllowedStaticPath(relPath) {
  return relPath === "index.html" || relPath === "login.html" || relPath.startsWith("assets/");
}

function serveStaticFile(res, rootDir, relPath) {
  if (!isAllowedStaticPath(relPath)) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  const target = path.resolve(rootDir, relPath);
  if (!target.startsWith(path.resolve(rootDir))) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }
  fs.readFile(target, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(data);
  });
}

async function parseBodyOrError(req, res) {
  try {
    return await readJsonBody(req);
  } catch (err) {
    const message = err?.message === "BODY_TOO_LARGE"
      ? "Request body exceeds 64 KB limit."
      : "Invalid JSON request body.";
    sendJson(res, err?.message === "BODY_TOO_LARGE" ? 413 : 400, { error: message });
    return null;
  }
}

export function createRequestHandler({
  rootDir = __dirname,
  config: explicitConfig,
  fetchImpl = fetch,
  authService,
} = {}) {
  const initialConfig = explicitConfig || getConfig(rootDir);
  const resolvedAuth =
    authService ||
    createAuthService({
      usersFile: initialConfig.usersFile,
      sessionSecret: initialConfig.sessionSecret,
    });
  const resolveConfig = () => (explicitConfig ? explicitConfig : getConfig(rootDir));

  return async (req, res) => {
    const config = resolveConfig();
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;

    if (req.method === "GET" && pathname === "/api/v1/health") {
      sendJson(res, 200, {
        ok: true,
        provider: "google-gemini",
        aiConfigured: Boolean(config.geminiApiKey),
        model: config.geminiApiKey ? config.geminiModel : "local-rules",
        cities: listCities(),
      });
      return;
    }

    if (req.method === "GET" && pathname === "/api/v1/auth/me") {
      const user = resolvedAuth.getSessionUser(req.headers?.cookie);
      sendJson(res, 200, { authenticated: Boolean(user), user });
      return;
    }

    if (req.method === "POST" && pathname === "/api/v1/auth/register") {
      const body = await parseBodyOrError(req, res);
      if (!body) return;
      const result = resolvedAuth.register(body);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      sendJson(res, result.status, { user: result.user }, { "Set-Cookie": result.cookie });
      return;
    }

    if (req.method === "POST" && pathname === "/api/v1/auth/login") {
      const body = await parseBodyOrError(req, res);
      if (!body) return;
      const result = resolvedAuth.login(body);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      sendJson(res, result.status, { user: result.user }, { "Set-Cookie": result.cookie });
      return;
    }

    if (req.method === "POST" && pathname === "/api/v1/auth/logout") {
      sendJson(res, 200, { ok: true }, { "Set-Cookie": resolvedAuth.buildClearCookie() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/v1/air-quality") {
      const city = reqUrl.searchParams.get("city") || "Chennai";
      sendJson(res, 200, getCityAirQuality(city));
      return;
    }

    if (req.method === "POST" && pathname === "/api/v1/assistant/chat") {
      const body = await parseBodyOrError(req, res);
      if (!body) return;

      const validation = validateChatRequest(body);
      if (!validation.ok) {
        sendJson(res, 400, { error: validation.error });
        return;
      }

      const { message, city, history, context } = validation.value;
      const cityInfo = getCityAirQuality(city);
      const aiResult = await generateAssistantReply({
        message,
        cityInfo,
        history,
        context,
        config,
        fetchImpl,
      });
      const safeOutput = validateAssistantOutput(aiResult.reply, cityInfo);

      sendJson(res, 200, {
        reply: safeOutput.text,
        mode: aiResult.mode,
        model: aiResult.model,
        city: cityInfo.location,
        aqi: cityInfo.aqi,
        safetyFlagged: safeOutput.flagged,
        ...(aiResult.fallbackReason ? { fallbackReason: aiResult.fallbackReason } : {}),
      });
      return;
    }

    if (req.method === "GET") {
      if (pathname === "/login" || pathname === "/login.html") {
        const user = resolvedAuth.getSessionUser(req.headers?.cookie);
        if (user) {
          redirect(res, "/");
          return;
        }
        serveStaticFile(res, rootDir, "login.html");
        return;
      }

      if (pathname === "/" || pathname === "/index.html") {
        const user = resolvedAuth.getSessionUser(req.headers?.cookie);
        if (!user) {
          redirect(res, "/login");
          return;
        }
        serveStaticFile(res, rootDir, "index.html");
        return;
      }

      const relPath = pathname.replace(/^\/+/, "");
      serveStaticFile(res, rootDir, relPath);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  };
}

export function createAppServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const config = getConfig(__dirname);
  const server = createAppServer({ rootDir: __dirname });
  server.listen(config.port, config.host, () => {
    const modeLabel = config.geminiApiKey
      ? `Gemini AI enabled (${config.geminiModel})`
      : "Fallback mode (set GEMINI_API_KEY in .env to enable live Gemini AI)";
    console.log(`BreatheWise server running at http://${config.host}:${config.port} — ${modeLabel}`);
  });
}
