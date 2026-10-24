export async function getJson(path, signal) {
  const response = await fetch(path, {
    signal,
    headers: { Accept: "application/json" },
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body?.error?.message || "The request could not be completed.");
    error.status = response.status;
    error.code = body?.error?.code;
    throw error;
  }
  return body;
}
