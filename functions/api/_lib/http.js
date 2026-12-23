const DEFAULT_JSON_LIMIT_BYTES = 16 * 1024;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "x-frame-options": "SAMEORIGIN"
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

export function methodNotAllowed(allowed) {
  return json(
    { ok: false, error: "Method not allowed." },
    405,
    { allow: allowed.join(", ") }
  );
}

export function badRequest(message, details) {
  return json({ ok: false, error: message, details: details || null }, 400);
}

export function forbidden(message, details) {
  return json({ ok: false, error: message || "Forbidden.", details: details || null }, 403);
}

export function conflict(message, details) {
  return json({ ok: false, error: message, details: details || null }, 409);
}

export function notFound(message) {
  return json({ ok: false, error: message || "Not found." }, 404);
}

export function unsupportedMediaType(message) {
  return json(
    { ok: false, error: message || "Unsupported media type." },
    415
  );
}

export function unavailable(message) {
  return json({ ok: false, error: message || "Service unavailable." }, 503);
}

export function serverError(error) {
  console.error("[api] Unexpected server error.", error);
  return json({ ok: false, error: "Unexpected server error." }, 500);
}

// Thrown by readJson for a body the caller can safely describe to the sender.
// The messages are part of the public contract; callers pass them through.
export class RequestBodyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RequestBodyError";
    this.code = code;
  }
}

function bodyTooLarge() {
  return new RequestBodyError("body_too_large", "Request body is too large.");
}

// Reads at most limitBytes of the body. The Content-Length header is only a
// first, cheap refusal: it can be missing or wrong, so the stream itself is
// counted and cancelled as soon as it passes the limit. Nothing larger than
// the limit plus one chunk is ever held in memory.
async function readBodyBytes(request, limitBytes) {
  const declared = Number.parseInt(request.headers.get("content-length") || "", 10);
  if (Number.isInteger(declared) && declared > limitBytes) {
    throw bodyTooLarge();
  }
  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel().catch(() => {});
        throw bodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  // Join the bytes before decoding, so a character split across two chunks is whole again.
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJson(request, limitBytes = DEFAULT_JSON_LIMIT_BYTES) {
  const bytes = await readBodyBytes(request, limitBytes);
  if (bytes.byteLength === 0) {
    return {};
  }

  // Same decoding as Request.text(): UTF-8, a leading byte-order mark dropped,
  // malformed bytes replaced rather than rejected.
  const body = new TextDecoder("utf-8").decode(bytes);
  if (!body) {
    return {};
  }

  try {
    return JSON.parse(body);
  } catch (error) {
    throw new RequestBodyError("invalid_json", "Request body must be valid JSON.");
  }
}
