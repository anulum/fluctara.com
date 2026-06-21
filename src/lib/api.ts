// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed backend client (hand-typed for the MVP vertical; the full
// client is generated from the FastAPI OpenAPI schema in a follow-up step).
import { API_BASE } from "./config";

const TOKEN_KEY = "fluctara_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at?: string;
  preferences?: Record<string, unknown>;
}
export interface AuthResponse {
  token: string;
  user: User;
}
export interface Protocol {
  id: string;
  name: string;
  category: string;
  phases: number;
  duration_s: number;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  auth = false,
): Promise<T> {
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) || {}),
  };
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (auth) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
      else if (body.detail) detail = JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export const api = {
  register: (email: string, password: string, display_name: string) =>
    request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  protocols: () =>
    request<{ protocols: Protocol[] }>("/api/v1/entrainment/protocols", {}, true),

  generateBinaural: async (
    carrier_hz: number,
    beat_hz: number,
    duration_s: number,
  ): Promise<Blob> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/api/v1/audio/binaural`, {
      method: "POST",
      headers,
      body: JSON.stringify({ carrier_hz, beat_hz, amplitude: 0.7, duration_s }),
    });
    if (!res.ok) throw new Error(`Audio generation failed (${res.status})`);
    return res.blob();
  },
};
