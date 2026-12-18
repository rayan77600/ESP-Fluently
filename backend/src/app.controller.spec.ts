import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller';
import { validateEnvironment } from './config';
import { randomBytes } from 'node:crypto';

it('renvoie 503 sans exposer les diagnostics de la base', async () => {
  const db = {
    query: jest.fn().mockRejectedValue(new Error('database connection')),
  };
  await expect(
    new AppController(db as unknown as DataSource).health(),
  ).rejects.toThrow(ServiceUnavailableException);
});

const env = {
  NODE_ENV: 'staging',
  DB_PASSWORD: randomBytes(32).toString('hex'),
  JWT_SECRET: randomBytes(32).toString('hex'),
  CORS_ORIGINS: 'https://staging.example.org',
};

it('désactive les options de développement en staging', () => {
  expect(validateEnvironment(env).local).toBe(false);
});

it.each([
  { JWT_SECRET: '' },
  { JWT_SECRET: env.DB_PASSWORD },
  { DB_PASSWORD: '' },
  { CORS_ORIGINS: '*' },
  { CORS_ORIGINS: 'http://example.org' },
])('refuse une configuration non sûre (cas %#)', (invalid) => {
  expect(() => validateEnvironment({ ...env, ...invalid })).toThrow();
});
