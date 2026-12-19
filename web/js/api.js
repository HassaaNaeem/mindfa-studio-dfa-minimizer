// Thin client for the FastAPI backend. The browser does no theory logic.
async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok)
    throw new Error(body?.error || `${res.status} ${res.statusText}`);
  return body;
}

const post = (path, data) =>
  request(path, { method: "POST", body: JSON.stringify(data) });

export const api = {
  health: () => request("/api/health"),
  validate: (dfa) => post("/api/validate", dfa),
  minimize: (dfa) => post("/api/minimize", dfa),
  quickfixTrap: (dfa) => post("/api/quickfix/trap", dfa),
  samples: () => request("/api/samples"),
  sample: (id) => request(`/api/samples/${encodeURIComponent(id)}`),
  /** Image (Blob) -> draft DFA. Multipart upload, so no JSON content type. */
  async recognize(blob) {
    const form = new FormData();
    form.append("image", blob, "diagram.jpg");
    const res = await fetch("/api/recognize", { method: "POST", body: form });
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    if (!res.ok)
      throw new Error(body?.error || `${res.status} ${res.statusText}`);
    return body;
  },
};
