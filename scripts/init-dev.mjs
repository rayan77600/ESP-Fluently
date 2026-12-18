import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../backend/.env', import.meta.url);
const template = readFileSync(new URL('../backend/.env.example', import.meta.url), 'utf8');
const env = template.replace(/^(JWT_SECRET|DB_PASSWORD|PGADMIN_DEFAULT_PASSWORD)=\r?$/gm,
  (_, name) => name + '=' + randomBytes(32).toString('hex'));
try {
  writeFileSync(target, env, { flag: 'wx', mode: 0o600 });
  console.log('backend/.env créé avec des secrets locaux aléatoires.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('backend/.env existe déjà, aucune modification.');
}
