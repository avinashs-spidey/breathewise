import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Parses a simple .env file into a key-value map.
 */
export function parseEnvFile(envPath) {
  const parsed = {};
  if (!fs.existsSync(envPath)) return parsed;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(idxOrEnd(eqIndex)).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

function idxOrEnd(eqIndex) {
  return eqIndex + 1;
}

export function loadEnvFile(envPath) {
  const parsed = parseEnvFile(envPath);
  for (const [key, value] of Object.entries(parsed)) {
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

export function getConfig(rootDir = process.cwd()) {
  const fileEnv = parseEnvFile(path.join(rootDir, ".env"));
  const read = (key, fallback = "") =>
    (process.env[key] || fileEnv[key] || fallback).trim();
  const defaultUsersDir = process.env.VERCEL
    ? path.join(os.tmpdir(), "breathewise")
    : path.join(rootDir, "data");
  return {
    port: Number(read("PORT", "4173")) || 4173,
    host: read("HOST", "127.0.0.1"),
    geminiApiKey: read("GEMINI_API_KEY", ""),
    geminiModel: read("GEMINI_MODEL", "gemini-flash-latest"),
    geminiBaseUrl: read(
      "GEMINI_BASE_URL",
      "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, ""),
    sessionSecret: read("SESSION_SECRET", "") || crypto.randomBytes(32).toString("hex"),
    usersFile: path.join(defaultUsersDir, "users.json"),
  };
}
