function buildSystemInstruction(cityInfo, context) {
  return [
    "You are BreatheWise AI, a practical, calm, science-grounded environmental and clean-air assistant for families and commuters.",
    "",
    "Current User & Environmental Context (ILLUSTRATIVE DEMO DATA — not live sensor telemetry):",
    `- Selected city: ${cityInfo.location}`,
    `- Illustrative AQI: ${cityInfo.aqi} (${cityInfo.status})`,
    `- Illustrative PM2.5: ${cityInfo.pollutants.pm25.value} ${cityInfo.pollutants.pm25.unit}`,
    `- Illustrative PM10: ${cityInfo.pollutants.pm10.value} ${cityInfo.pollutants.pm10.unit}`,
    `- Illustrative NO2: ${cityInfo.pollutants.no2.value} ${cityInfo.pollutants.no2.unit}`,
    `- Household profile: ${context.household}`,
    `- Primary commute: ${context.commute}`,
    `- Indoor action checklist completed: ${context.checklistCompleted}/${context.checklistTotal}`,
    `- Logged sustainable trips: ${context.tripsLogged} (illustrative CO2 avoided: ${context.co2AvoidedKg.toFixed(1)} kg)`,
    "",
    "Strict Safety & Accuracy Rules:",
    "1. Clearly treat the AQI and pollutant values above as illustrative demo readings; never claim they are live measured telemetry.",
    "2. Never diagnose illness, prescribe treatments, or guarantee 'safe air' or prevention of disease.",
    "3. Remind users to verify official local AQI advisories and follow clinician guidance for children, older adults, or people with heart/lung conditions.",
    "4. Recommend indoor source control (avoid incense/smoking/indoor burning, use externally vented kitchen exhaust), HEPA filtration for airborne particles (noting HEPA does not remove all gases), and ventilating only when outdoor air is cleaner than indoor air.",
    "5. Do not present houseplants as an effective substitute for HEPA filtration or ventilation.",
    "6. Keep answers concise, structured, actionable, and tailored to the user's household and commute context.",
  ].join("\n");
}

export function buildFallbackReply(question, cityInfo, context) {
  const q = question.toLowerCase();
  const highAqi = cityInfo.aqi > 200;
  const header = `For ${cityInfo.location} (illustrative AQI ${cityInfo.aqi} · ${cityInfo.status}, ${context.household}, commute: ${context.commute}):`;

  if (/indoor|home|window|purifier|filter|cook|dust|plant/.test(q)) {
    const windowTip = highAqi
      ? "Keep windows closed while outdoor demo AQI is very poor, and rely on indoor particle filtration."
      : "Ventilate briefly when outdoor air is cleaner than indoor air, and avoid opening windows during peak traffic hours.";
    return `${header}\n• Source control: Avoid indoor smoking, incense, and burning; run an externally vented kitchen exhaust while cooking.\n• Filtration: Use a properly sized, maintained HEPA purifier for particles (note that HEPA alone does not capture all gases, and houseplants are not a substitute).\n• Ventilation & cleaning: ${windowTip} Damp-mop instead of dry sweeping.\n• Checklist status: You have completed ${context.checklistCompleted}/${context.checklistTotal} home actions.`;
  }

  if (/commut|travel|transport|car|bus|walk|cycle|bike|ride/.test(q)) {
    const commuteTip = highAqi
      ? "Because demo AQI is high, prefer enclosed public transit or carpooling over strenuous outdoor walking/cycling, and consider a well-fitting particulate respirator outdoors."
      : "Consider public transport, carpooling, or combining errands; if walking or cycling, choose quieter side streets away from heavy traffic.";
    return `${header}\n• Travel guidance: ${commuteTip}\n• Current profile: You currently have "${context.commute}" selected — reducing idling and avoiding roadside waiting hotspots helps lower personal exposure.`;
  }

  if (/high|aqi|family|today|child|senior|elder|asthma|health|breath/.test(q)) {
    const sensitiveGroup = context.household.includes("children")
      ? "For children, move vigorous play indoors when AQI climbs."
      : context.household.includes("Senior")
        ? "For older adults, avoid strenuous outdoor exertion during high-pollution periods."
        : "Sensitive groups (children, older adults, and people with heart/lung conditions) should take extra caution.";
    return `${header}\n• ${highAqi ? "Reduce prolonged or strenuous outdoor activity and keep indoor air filtered." : "Check official local AQI updates before planning extended outdoor exertion."}\n• ${sensitiveGroup}\n• Check official local monitoring sources and clinician guidance for any health decisions.`;
  }

  if (/impact|carbon|emission|co2|sustain|habit|waste/.test(q)) {
    return `${header}\n• You have logged ${context.tripsLogged} sustainable trips with an illustrative estimate of ${context.co2AvoidedKg.toFixed(1)} kg CO2 avoided.\n• Consolidating errands, choosing shared transit, and avoiding waste burning reduce local emissions, though individual action estimates do not directly predict citywide AQI changes.`;
  }

  return `${header}\nI can give tailored guidance on indoor air (${context.checklistCompleted}/${context.checklistTotal} actions done), commuting (${context.commute}), high-AQI routines, and sustainable habits. Ask a specific question or check official local AQI advisories for live decisions.`;
}

function buildGeminiContents(history, message) {
  const contents = history.map((item) => ({
    role: item.role === "model" ? "model" : "user",
    parts: [{ text: item.text }],
  }));
  contents.push({
    role: "user",
    parts: [{ text: message }],
  });
  return contents;
}

async function callGeminiModel({ model, requestBody, config, fetchImpl }) {
  const endpoint = `${config.geminiBaseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.geminiApiKey,
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    return {
      ok: false,
      status: response.status,
      reason: `Gemini API returned HTTP ${response.status}${
        errorBody ? `: ${errorBody.slice(0, 140)}` : ""
      }`,
    };
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("")
        .trim()
    : "";

  if (!text) {
    return {
      ok: false,
      status: 200,
      reason: "Gemini API returned an empty candidate response.",
    };
  }

  return { ok: true, text, model };
}

export async function generateAssistantReply({
  message,
  cityInfo,
  history = [],
  context,
  config,
  fetchImpl = fetch,
}) {
  if (!config.geminiApiKey) {
    return {
      reply: buildFallbackReply(message, cityInfo, context),
      mode: "fallback",
      model: "local-rules",
      fallbackReason: "GEMINI_API_KEY is not configured on the server.",
    };
  }

  const requestBody = {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction(cityInfo, context) }],
    },
    contents: buildGeminiContents(history, message),
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 600,
    },
  };

  const candidates = [...new Set([config.geminiModel, "gemini-flash-lite-latest"].filter(Boolean))];
  let lastReason = "Gemini request failed.";

  for (const model of candidates) {
    try {
      const attempt = await callGeminiModel({ model, requestBody, config, fetchImpl });
      if (attempt.ok) {
        return {
          reply: attempt.text,
          mode: "ai",
          model: attempt.model,
        };
      }
      lastReason = attempt.reason;
      if (attempt.status !== 503 && attempt.status !== 404) {
        break;
      }
    } catch (error) {
      lastReason = `Gemini request failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  return {
    reply: buildFallbackReply(message, cityInfo, context),
    mode: "fallback",
    model: "local-rules",
    fallbackReason: lastReason,
  };
}
