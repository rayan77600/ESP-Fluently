import type { BackendLanguage } from "./backend";
import { USE_MOCKS, apiFetch } from "./client";

/**
 * Ajoute au profil les langues choisies à l'inscription (POST /users/languages).
 * Le backend attend un id de langue et un niveau : on part de « débutant »,
 * l'utilisateur ajuste ensuite ses niveaux sur /profile/setup.
 * Renvoie les codes qui n'ont pas pu être ajoutés.
 */
export async function addPracticeLanguages(codes: string[]): Promise<string[]> {
  if (USE_MOCKS || codes.length === 0) return [];

  let available: BackendLanguage[];
  try {
    available = await apiFetch<BackendLanguage[]>("/languages");
  } catch {
    return codes;
  }

  const failed: string[] = [];
  for (const code of codes) {
    const language = available.find((l) => l.code.toLowerCase() === code);
    if (!language) {
      failed.push(code);
      continue;
    }
    try {
      await apiFetch("/users/languages", {
        method: "POST",
        body: JSON.stringify({ languageId: language.id, level: "beginner" }),
      });
    } catch {
      failed.push(code);
    }
  }
  return failed;
}
