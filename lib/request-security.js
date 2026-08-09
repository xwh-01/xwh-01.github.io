const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function validateApiRequest({ method = "GET", pathname = "/", headers = {} }) {
  const normalizedMethod = String(method).toUpperCase();
  if (!pathname.startsWith("/api/") || !MUTATION_METHODS.has(normalizedMethod)) {
    return null;
  }

  const fetchSite = headerValue(headers, "sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return rejection(403, "Cross-origin API requests are not allowed");
  }

  const origin = headerValue(headers, "origin");
  const host = headerValue(headers, "host");
  if (origin && (!host || origin !== `http://${host}`)) {
    return rejection(403, "Request origin does not match this workbench");
  }

  if (headerValue(headers, "x-workbench-request") !== "1") {
    return rejection(403, "Missing workbench request marker");
  }

  const contentType = headerValue(headers, "content-type").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return rejection(415, "API mutations require application/json");
  }

  return null;
}

export function applySecurityHeaders(response) {
  const headers = {
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };

  for (const [name, value] of Object.entries(headers)) {
    response.setHeader(name, value);
  }
}

function headerValue(headers, name) {
  const value = headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()];
  return Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");
}

function rejection(status, error) {
  return { status, error };
}
