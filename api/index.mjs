import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequestHandler } from "../server.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const handler = createRequestHandler({ rootDir });

export default function vercelHandler(req, res) {
  return handler(req, res);
}
