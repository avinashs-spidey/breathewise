import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const COOKIE_NAME = "bw_session";
const DEFAULT_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function toInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "BW";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = String(storedHash || "").split(":");
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function parseCookies(cookieHeader = "") {
  const cookies = {};
  for (const pair of String(cookieHeader || "").split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    initials: toInitials(user.name),
    role: user.role || "member",
  };
}

export function createAuthService({
  usersFile,
  sessionSecret,
  sessionTtlMs = DEFAULT_TTL_MS,
} = {}) {
  if (!usersFile) {
    throw new Error("usersFile path is required for authService");
  }
  const secret = sessionSecret || crypto.randomBytes(32).toString("hex");

  function ensureStore() {
    const dir = path.dirname(usersFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(usersFile)) {
      const demoUser = {
        id: "user_demo",
        name: "Demo Family",
        email: "demo@breathewise.local",
        passwordHash: hashPassword("BreatheWise123!"),
        role: "demo",
        createdAt: new Date().toISOString(),
      };
      fs.writeFileSync(usersFile, JSON.stringify({ users: [demoUser] }, null, 2), "utf8");
    }
  }

  function loadUsers() {
    ensureStore();
    try {
      const raw = JSON.parse(fs.readFileSync(usersFile, "utf8"));
      return Array.isArray(raw.users) ? raw.users : [];
    } catch {
      return [];
    }
  }

  function saveUsers(users) {
    ensureStore();
    fs.writeFileSync(usersFile, JSON.stringify({ users }, null, 2), "utf8");
  }

  function signSessionToken(user) {
    const payload = Buffer.from(
      JSON.stringify({
        uid: user.id,
        email: user.email,
        exp: Date.now() + sessionTtlMs,
      }),
      "utf8"
    ).toString("base64url");
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
    return `${payload}.${sig}`;
  }

  function verifySessionToken(token) {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
    const actualBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (actualBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
      if (!parsed?.uid || !parsed?.exp || parsed.exp < Date.now()) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function buildSessionCookie(token) {
    const maxAgeSec = Math.floor(sessionTtlMs / 1000);
    return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;
  }

  function buildClearCookie() {
    return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
  }

  function register({ name, email, password }) {
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPassword = typeof password === "string" ? password : "";

    if (cleanName.length < 2 || cleanName.length > 60) {
      return { ok: false, status: 400, error: "Name must be between 2 and 60 characters." };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, status: 400, error: "Please enter a valid email address." };
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      return { ok: false, status: 400, error: "Password must be at least 6 characters." };
    }

    const users = loadUsers();
    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, status: 409, error: "An account with this email already exists." };
    }

    const newUser = {
      id: `user_${crypto.randomUUID()}`,
      name: cleanName,
      email: cleanEmail,
      passwordHash: hashPassword(cleanPassword),
      role: "member",
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    saveUsers(users);

    return {
      ok: true,
      status: 201,
      user: sanitizeUser(newUser),
      cookie: buildSessionCookie(signSessionToken(newUser)),
    };
  }

  function login({ email, password }) {
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPassword = typeof password === "string" ? password : "";
    if (!cleanEmail || !cleanPassword) {
      return { ok: false, status: 400, error: "Email and password are required." };
    }

    const users = loadUsers();
    const user = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
      return { ok: false, status: 401, error: "Invalid email or password." };
    }

    return {
      ok: true,
      status: 200,
      user: sanitizeUser(user),
      cookie: buildSessionCookie(signSessionToken(user)),
    };
  }

  function getSessionUser(cookieHeader) {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[COOKIE_NAME];
    const verified = verifySessionToken(token);
    if (!verified) return null;
    const users = loadUsers();
    const user = users.find((u) => u.id === verified.uid);
    return user ? sanitizeUser(user) : null;
  }

  // Ensure demo user is initialized immediately on startup
  ensureStore();

  return {
    register,
    login,
    getSessionUser,
    buildClearCookie,
  };
}
