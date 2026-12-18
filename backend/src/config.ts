export const jwtOptions = {
  issuer: 'fluently-api',
  audience: 'fluently-web',
  algorithm: 'HS256' as const,
  expiresIn: '24h' as const,
};

export function validateEnvironment(env: Record<string, unknown>) {
  function required(key: string) {
    const value = env[key];
    if (typeof value !== 'string' || !value.trim())
      throw new Error(`${key} manquant`);
    return value;
  }
  const mode = required('NODE_ENV');
  if (!['development', 'test', 'production', 'staging'].includes(mode))
    throw new Error('NODE_ENV invalide');
  const secret = required('JWT_SECRET');
  if (secret.trim().length < 32 || secret === required('DB_PASSWORD')) {
    throw new Error(
      'JWT_SECRET doit être indépendant et contenir au moins 32 caractères',
    );
  }
  const port = Number(env.DB_PORT ?? 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('DB_PORT invalide');
  const local = mode === 'development' || mode === 'test';
  const origins = required('CORS_ORIGINS')
    .split(',')
    .map((value) => value.trim());
  for (const origin of origins) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      !(url.protocol === 'https:' || (local && url.protocol === 'http:'))
    ) {
      throw new Error(
        'CORS_ORIGINS doit contenir des origines explicites, HTTPS hors développement',
      );
    }
  }
  return { ...env, DB_PORT: port, origins, local };
}
