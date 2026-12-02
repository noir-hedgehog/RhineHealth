/** Same-origin JSON client for /api/*. Write calls send X-Requested-With: medical. */

import { DEMO, DemoHttpError, demoRequest, demoUpload } from "./demo";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function demoCall<T>(path: string, opt: RequestInit): Promise<T> {
  try {
    const body = typeof opt.body === "string" && opt.body ? JSON.parse(opt.body) : undefined;
    return demoRequest(opt.method || "GET", path, body) as T;
  } catch (e) {
    if (e instanceof DemoHttpError) throw new ApiError(e.status, e.message);
    throw new ApiError(400, (e as Error).message || "出错了");
  }
}

async function request<T = unknown>(path: string, opt: RequestInit = {}): Promise<T> {
  if (DEMO) return demoCall<T>(path, opt);
  const headers = new Headers(opt.headers);
  if (opt.body && !(opt.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (opt.method && opt.method !== "GET" && opt.method !== "HEAD") {
    headers.set("X-Requested-With", "medical");
  }
  const r = await fetch("/api/" + path.replace(/^\//, ""), {
    credentials: "same-origin",
    ...opt,
    headers,
  });
  if (r.status === 204) return undefined as T;
  const text = await r.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  if (!r.ok) {
    const msg = (data && typeof data === "object" && "error" in data)
      ? String((data as { error: string }).error)
      : (text || r.statusText);
    throw new ApiError(r.status, msg);
  }
  return data as T;
}

export const api = {
  get: <T = unknown>(path: string) => request<T>(path),
  post: <T = unknown>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T = unknown>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  del: <T = unknown>(path: string) => request<T>(path, { method: "DELETE" }),
  login: (password: string) =>
    request<{ ok: boolean }>("login", { method: "POST", body: JSON.stringify({ password }) }),
  session: () => request<{ ok: boolean }>("session"),
  logout: () => request<{ ok: boolean }>("logout", { method: "POST" }),
  logoutAll: () => request<{ ok: boolean }>("logout-all", { method: "POST" }),
  upload: async (recordId: number, file: File) => {
    if (DEMO) return demoUpload(recordId, file);
    const r = await fetch(`/api/records/${recordId}/attachments`, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "X-Requested-With": "medical",
        "Content-Type": file.type || "application/octet-stream",
        "X-Filename-Encoded": encodeURIComponent(file.name),
      },
      body: file,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, data.error || "上传失败");
    return data as { ok: boolean; id: number };
  },
};

export default api;
