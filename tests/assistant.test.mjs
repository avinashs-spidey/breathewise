import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import { getConfig } from "../src/config.mjs";
import { getCityAirQuality } from "../src/airQualityService.mjs";
import { validateChatRequest, validateAssistantOutput } from "../src/safetyValidator.mjs";
import { generateAssistantReply } from "../src/llmService.mjs";
import { createAuthService } from "../src/authService.mjs";
import { createRequestHandler } from "../server.mjs";
import vercelHandler from "../api/index.mjs";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("getConfig reads GEMINI_API_KEY from .env dynamically", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bw-cfg-"));
  try {
    fs.writeFileSync(path.join(tmpDir, ".env"), "GEMINI_API_KEY=\nGEMINI_MODEL=gemini-2.5-flash\n");
    assert.equal(getConfig(tmpDir).geminiApiKey, "");

    fs.writeFileSync(
      path.join(tmpDir, ".env"),
      'GEMINI_API_KEY="AIzaTestKey123"\nGEMINI_MODEL=gemini-2.5-flash\n'
    );
    const updated = getConfig(tmpDir);
    assert.equal(updated.geminiApiKey, "AIzaTestKey123");
    assert.equal(updated.geminiModel, "gemini-2.5-flash");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("getCityAirQuality returns normalized city reading", () => {
  const delhi = getCityAirQuality("delhi");
  assert.equal(delhi.location, "Delhi");
  assert.equal(delhi.aqi, 320);
  assert.equal(delhi.pollutants.pm25.unit, "µg/m³");
  assert.equal(delhi.is_demo, true);
});

test("validateChatRequest rejects empty message and sanitizes context", () => {
  assert.equal(validateChatRequest({ message: "   " }).ok, false);
  const valid = validateChatRequest({
    message: "Should I open windows?",
    city: "Delhi",
    history: [{ role: "user", text: "Hi" }, { role: "assistant", text: "Hello!" }],
    context: { household: "Senior citizens at home", checklistCompleted: 3 },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.value.history[1].role, "model");
  assert.equal(valid.value.context.checklistCompleted, 3);
});

test("validateAssistantOutput appends safety reminder on medical or guarantee claims", () => {
  const cityInfo = getCityAirQuality("Chennai");
  const safe = validateAssistantOutput("This guarantees safe air indoors.", cityInfo);
  assert.equal(safe.flagged, true);
  assert.match(safe.text, /not medical advice/i);
});

test("generateAssistantReply falls back gracefully without GEMINI_API_KEY", async () => {
  const cityInfo = getCityAirQuality("Delhi");
  const res = await generateAssistantReply({
    message: "How can I improve indoor air?",
    cityInfo,
    context: {
      household: "Family with children",
      commute: "Public transport",
      checklistCompleted: 2,
      checklistTotal: 5,
      tripsLogged: 4,
      co2AvoidedKg: 8,
    },
    config: { geminiApiKey: "", geminiModel: "gemini-2.5-flash", geminiBaseUrl: "https://example.com" },
  });
  assert.equal(res.mode, "fallback");
  assert.equal(res.model, "local-rules");
  assert.match(res.reply, /Delhi/);
  assert.match(res.reply, /HEPA/);
});

test("generateAssistantReply calls Gemini API with grounded prompt and headers", async () => {
  let capturedUrl = "";
  let capturedInit = null;
  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Keep windows closed in Delhi today." }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const cityInfo = getCityAirQuality("Delhi");
  const res = await generateAssistantReply({
    message: "Should I open windows?",
    cityInfo,
    history: [{ role: "user", text: "Hi" }],
    context: {
      household: "Family with children",
      commute: "Private car",
      checklistCompleted: 1,
      checklistTotal: 5,
      tripsLogged: 4,
      co2AvoidedKg: 8,
    },
    config: {
      geminiApiKey: "test-key",
      geminiModel: "gemini-2.5-flash",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(res.mode, "ai");
  assert.equal(res.model, "gemini-2.5-flash");
  assert.equal(res.reply, "Keep windows closed in Delhi today.");
  assert.equal(
    capturedUrl,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
  );
  assert.equal(capturedInit.headers["x-goog-api-key"], "test-key");
  const parsedBody = JSON.parse(capturedInit.body);
  assert.match(parsedBody.systemInstruction.parts[0].text, /Delhi/);
  assert.equal(parsedBody.contents.length, 2);
});

test("generateAssistantReply falls back to secondary Gemini model on HTTP 503", async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    if (seenUrls.length === 1) {
      return new Response(JSON.stringify({ error: { code: 503 } }), { status: 503 });
    }
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: "Fallback model worked." }] } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const res = await generateAssistantReply({
    message: "Any tips?",
    cityInfo: getCityAirQuality("Chennai"),
    context: {
      household: "Adults",
      commute: "Public transport",
      checklistCompleted: 0,
      checklistTotal: 5,
      tripsLogged: 0,
      co2AvoidedKg: 0,
    },
    config: {
      geminiApiKey: "test-key",
      geminiModel: "gemini-flash-latest",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    },
    fetchImpl: mockFetch,
  });

  assert.equal(res.mode, "ai");
  assert.equal(res.model, "gemini-flash-lite-latest");
  assert.equal(seenUrls.length, 2);
});

async function invokeHandler(handler, method, url, jsonBody, headers = {}) {
  const chunks = jsonBody ? [Buffer.from(JSON.stringify(jsonBody))] : [];
  const req = Readable.from(chunks);
  req.method = method;
  req.url = url;
  req.headers = headers;

  return new Promise((resolve) => {
    let statusCode = 200;
    let resHeaders = {};
    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        resHeaders = hdrs;
      },
      end(data = "") {
        resolve({
          status: statusCode,
          headers: resHeaders,
          text: Buffer.isBuffer(data) ? data.toString("utf8") : String(data),
        });
      },
    };
    handler(req, res);
  });
}

test("authService supports demo login, registration, duplicate check, and cookie verification", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bw-auth-"));
  try {
    const auth = createAuthService({
      usersFile: path.join(tmpDir, "users.json"),
      sessionSecret: "unit-test-secret",
    });

    const badLogin = auth.login({ email: "demo@breathewise.local", password: "wrong" });
    assert.equal(badLogin.ok, false);
    assert.equal(badLogin.status, 401);

    const demoLogin = auth.login({
      email: "demo@breathewise.local",
      password: "BreatheWise123!",
    });
    assert.equal(demoLogin.ok, true);
    assert.equal(demoLogin.user.initials, "DF");
    assert.equal("passwordHash" in demoLogin.user, false);

    const reg = auth.register({
      name: "Avinash S",
      email: "avinash@example.com",
      password: "Password123",
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.status, 201);
    assert.equal(reg.user.initials, "AS");

    const dup = auth.register({
      name: "Duplicate",
      email: "avinash@example.com",
      password: "Password123",
    });
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 409);

    const cookiePair = reg.cookie.split(";")[0];
    const verified = auth.getSessionUser(cookiePair);
    assert.equal(verified?.email, "avinash@example.com");
    assert.equal(auth.getSessionUser(`${cookiePair}tampered`), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("HTTP handler enforces login redirect, auth flow, API endpoints, and blocks backend files", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bw-http-"));
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Use a HEPA filter and check official advisories." }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  try {
    const usersFile = path.join(tmpDir, "users.json");
    const handler = createRequestHandler({
      rootDir: ROOT_DIR,
      config: {
        port: 0,
        host: "127.0.0.1",
        geminiApiKey: "mock-key",
        geminiModel: "gemini-2.5-flash",
        geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
        sessionSecret: "http-test-secret",
        usersFile,
      },
      fetchImpl: mockFetch,
    });

    const unauthHome = await invokeHandler(handler, "GET", "/");
    assert.equal(unauthHome.status, 302);
    assert.equal(unauthHome.headers.Location, "/login");

    const loginPage = await invokeHandler(handler, "GET", "/login");
    assert.equal(loginPage.status, 200);
    assert.match(loginPage.text, /Create account/);

    const loginRes = await invokeHandler(handler, "POST", "/api/v1/auth/login", {
      email: "demo@breathewise.local",
      password: "BreatheWise123!",
    });
    assert.equal(loginRes.status, 200);
    const cookiePair = loginRes.headers["Set-Cookie"].split(";")[0];

    const meRes = await invokeHandler(handler, "GET", "/api/v1/auth/me", null, {
      cookie: cookiePair,
    });
    assert.equal(meRes.status, 200);
    assert.equal(JSON.parse(meRes.text).authenticated, true);

    const authHome = await invokeHandler(handler, "GET", "/", null, { cookie: cookiePair });
    assert.equal(authHome.status, 200);
    assert.match(authHome.text, /BreatheWise/);
    assert.match(authHome.text, /\/api\/v1\/assistant\/chat/);

    const authLoginRedirect = await invokeHandler(handler, "GET", "/login", null, {
      cookie: cookiePair,
    });
    assert.equal(authLoginRedirect.status, 302);
    assert.equal(authLoginRedirect.headers.Location, "/");

    const blockedRes = await invokeHandler(handler, "GET", "/src/config.mjs");
    assert.equal(blockedRes.status, 404);

    const healthRes = await invokeHandler(handler, "GET", "/api/v1/health");
    assert.equal(healthRes.status, 200);
    assert.equal(JSON.parse(healthRes.text).aiConfigured, true);

    const aqRes = await invokeHandler(handler, "GET", "/api/v1/air-quality?city=Delhi");
    assert.equal(aqRes.status, 200);
    assert.equal(JSON.parse(aqRes.text).aqi, 320);

    const chatRes = await invokeHandler(handler, "POST", "/api/v1/assistant/chat", {
      message: "Indoor tips?",
      city: "Delhi",
    });
    assert.equal(chatRes.status, 200);
    const chatJson = JSON.parse(chatRes.text);
    assert.equal(chatJson.mode, "ai");
    assert.equal(chatJson.city, "Delhi");
    assert.match(chatJson.reply, /HEPA/);

    const logoutRes = await invokeHandler(handler, "POST", "/api/v1/auth/logout");
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers["Set-Cookie"], /Max-Age=0/);

    const preParsedRes = await invokeHandler(handler, "POST", "/api/v1/auth/login", null);
    assert.equal(preParsedRes.status, 400);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Vercel serverless entrypoint exports a working handler", async () => {
  assert.equal(typeof vercelHandler, "function");
  const res = await invokeHandler(vercelHandler, "GET", "/api/v1/health");
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.text).ok, true);
});
