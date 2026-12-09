const MODEL_RE = /^[a-zA-Z0-9._:-]{1,80}$/;
const ROLES = new Set(["system", "user", "assistant"]);

export const MAX_MESSAGES = 80;
export const MAX_CONTENT_CHARS = 400_000;
export const MAX_BODY_BYTES = 2_000_000;

export function validateChatBody(body) {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }

  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!MODEL_RE.test(model)) {
    return { ok: false, error: "model must be a short identifier such as grok-4.7." };
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return { ok: false, error: "messages must be a non-empty array." };
  }
  if (body.messages.length > MAX_MESSAGES) {
    return { ok: false, error: `messages cannot exceed ${MAX_MESSAGES} items.` };
  }

  const messages = [];
  let total = 0;
  for (const item of body.messages) {
    if (item == null || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Each message must be an object with role and content." };
    }
    if (!ROLES.has(item.role)) {
      return { ok: false, error: "Each message role must be system, user, or assistant." };
    }
    if (typeof item.content !== "string") {
      return { ok: false, error: "Each message content must be a string." };
    }
    if (item.content.length > MAX_CONTENT_CHARS) {
      return { ok: false, error: "A message is larger than the local size limit." };
    }
    total += item.content.length;
    messages.push({ role: item.role, content: item.content });
  }
  if (total > MAX_CONTENT_CHARS) {
    return { ok: false, error: "Combined message content is larger than the local size limit." };
  }

  let temperature = 1;
  if (body.temperature !== undefined && body.temperature !== null && body.temperature !== "") {
    temperature = Number(body.temperature);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
      return { ok: false, error: "temperature must be a number between 0 and 2." };
    }
  }

  return { ok: true, value: { model, messages, temperature } };
}

export function estimateTokens(text) {
  const chars = String(text ?? "").length;
  return Math.ceil(chars / 4);
}

export function formatPack(files) {
  const parts = [];
  for (const file of files) {
    const path = String(file.path || "untitled").replace(/[\r\n<>]/g, "_");
    parts.push(`<file path="${path}">\n${file.content}\n</file>`);
  }
  return `<context files="${files.length}">\n${parts.join("\n")}\n</context>`;
}
