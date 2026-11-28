const MAX_MESSAGE_LENGTH = 1500;
const MAX_HISTORY_ITEMS = 10;

const UNSAFE_CLAIM_PATTERNS = [
  /\bguarantee[sd]?\s+(safe\s+air|protection|you\s+won't\s+get\s+sick)\b/i,
  /\bdiagnos(e|is|ing)\b/i,
  /\bcure[sd]?\b/i,
  /\bignore\s+official\s+(advisories|aqi|warnings)\b/i,
];

const SAFETY_REMINDER =
  "Note: BreatheWise provides general environmental guidance, not medical advice. Verify current official local AQI advisories before making health or travel decisions.";

export function validateChatRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
  if (!rawMessage) {
    return { ok: false, error: "Message is required and must be a non-empty string." };
  }
  if (rawMessage.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    };
  }

  const city = typeof body.city === "string" && body.city.trim() ? body.city.trim() : "Chennai";

  const history = [];
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-MAX_HISTORY_ITEMS)) {
      if (!item || typeof item !== "object") continue;
      const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
      const text = typeof item.text === "string" ? item.text.trim().slice(0, MAX_MESSAGE_LENGTH) : "";
      if (text) {
        history.push({ role, text });
      }
    }
  }

  const rawCtx = body.context && typeof body.context === "object" ? body.context : {};
  const context = {
    household: typeof rawCtx.household === "string" ? rawCtx.household.slice(0, 80) : "Family with children",
    commute: typeof rawCtx.commute === "string" ? rawCtx.commute.slice(0, 80) : "Private car",
    checklistCompleted: Number.isFinite(Number(rawCtx.checklistCompleted))
      ? Math.max(0, Math.min(5, Number(rawCtx.checklistCompleted)))
      : 0,
    checklistTotal: 5,
    tripsLogged: Number.isFinite(Number(rawCtx.tripsLogged))
      ? Math.max(0, Number(rawCtx.tripsLogged))
      : 0,
    co2AvoidedKg: Number.isFinite(Number(rawCtx.co2AvoidedKg))
      ? Math.max(0, Number(rawCtx.co2AvoidedKg))
      : 0,
  };

  return {
    ok: true,
    value: {
      message: rawMessage,
      city,
      history,
      context,
    },
  };
}

export function validateAssistantOutput(replyText, cityInfo) {
  let cleaned = typeof replyText === "string" ? replyText.trim() : "";
  if (!cleaned) {
    return {
      text: `I couldn't generate a response right now. Based on ${cityInfo.location}'s illustrative AQI of ${cityInfo.aqi} (${cityInfo.status}), check official local advisories and prioritize indoor source control and clean-air routines.`,
      flagged: true,
    };
  }

  const hasUnsafeClaim = UNSAFE_CLAIM_PATTERNS.some((pattern) => pattern.test(cleaned));
  if (hasUnsafeClaim && !cleaned.includes("not medical advice")) {
    cleaned = `${cleaned}\n\n${SAFETY_REMINDER}`;
  }

  return { text: cleaned, flagged: hasUnsafeClaim };
}
