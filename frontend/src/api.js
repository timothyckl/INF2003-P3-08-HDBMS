export async function getJson(path, signal) {
  const response = await fetch(path, {
    signal,
    headers: { Accept: "application/json" },
  });
  return readJson(response);
}

async function readJson(response) {
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body?.error?.message || "The request could not be completed.");
    error.status = response.status;
    error.code = body?.error?.code;
    throw error;
  }
  return body;
}

export async function sendJson(path, method, payload, csrfToken) {
  const response = await fetch(path, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return readJson(response);
}
