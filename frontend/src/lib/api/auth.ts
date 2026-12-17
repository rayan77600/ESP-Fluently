import type { AuthResponse, RegisterPayload } from "@/types";
import type { BackendAuthResponse } from "./backend";
import { ApiError, USE_MOCKS, apiFetch } from "./client";

/** Adresse déjà utilisée dans le mode mock, pour tester le cas d'erreur 409. */
export const MOCK_TAKEN_EMAIL = "deja.inscrit@fluently.app";

/** POST /auth/register — retourne un JWT. */
export async function register(payload: RegisterPayload): Promise<AuthResponse> {
  if (USE_MOCKS) return mockRegister(payload);

  const response = await apiFetch<BackendAuthResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return { accessToken: response.access_token };
}

async function mockRegister(payload: RegisterPayload): Promise<AuthResponse> {
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (payload.email.toLowerCase() === MOCK_TAKEN_EMAIL) {
    throw new ApiError(409, "Un compte existe déjà avec cette adresse e-mail.");
  }
  // JWT factice (non signé) dont le `sub` permet de reconnaître l'utilisateur en mode mock.
  const body = btoa(JSON.stringify({ sub: "me", email: payload.email }));
  return { accessToken: `mock.${body}.mock` };
}
