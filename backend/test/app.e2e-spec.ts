import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { User, UserRole } from '../src/entities/user.entity';

type Account = { access_token: string; user: { id: number; role: string } };
const password = 'Test9-' + randomUUID();
const person = () => ({
  email: randomUUID() + '@example.org',
  password,
  firstName: 'Alex',
  lastName: 'Test',
});
const first = person();
const second = person();
let app: NestExpressApplication;
let db: DataSource;
let host: Account;
let member: Account;
let server: App;
const bearer = (account: Account) => 'Bearer ' + account.access_token;

beforeAll(async () => {
  if (
    process.env.NODE_ENV !== 'test' ||
    process.env.DB_NAME !== 'fluently_test'
  ) {
    throw new Error('Tests réservés à la base fluently_test (NODE_ENV=test)');
  }
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  server = app.getHttpServer();
  db = app.get(DataSource);
  const register = async (data: typeof first) => {
    const response = await request(server)
      .post('/api/auth/register')
      .send(data)
      .expect(201);
    expect(response.text).not.toContain('"password"');
    return response.body as Account;
  };
  host = await register(first);
  member = await register(second);
}, 30000);

afterAll(async () => {
  await app?.close();
});

it('autorise uniquement les origines prévues et envoie les en-têtes de protection', async () => {
  const route = '/api/health';
  const ok = await request(server)
    .get(route)
    .set('Origin', 'http://localhost:3001')
    .expect(200);
  expect(ok.headers['access-control-allow-origin']).toBe(
    'http://localhost:3001',
  );
  expect(ok.headers['x-content-type-options']).toBe('nosniff');
  expect(ok.headers['content-security-policy']).toBeDefined();
  const other = await request(server)
    .get(route)
    .set('Origin', 'https://other.example.org');
  expect(other.headers['access-control-allow-origin']).toBeUndefined();
});

it('impose le rôle initial et refuse les changements de rôle par les DTO', async () => {
  expect(host.user.role).toBe('user');
  for (const role of ['admin', 'host']) {
    await request(server)
      .post('/api/auth/register')
      .send({ ...person(), role })
      .expect(400);
  }
  await request(server)
    .put('/api/users/profile')
    .set('Authorization', bearer(member))
    .send({ role: 'admin' })
    .expect(400);
  await request(server)
    .post('/api/auth/register')
    .send({ ...person(), password: 'short' })
    .expect(400);
});

it('authentifie le compte, limite les données du JWT et applique la durée de 24 h', async () => {
  const response = await request(server)
    .post('/api/auth/login')
    .send({ email: first.email, password })
    .expect(200);
  expect(response.text).not.toContain('"password"');
  const account = response.body as Account;
  const claims = app
    .get(JwtService)
    .decode<{ sub: number; exp: number; iat: number }>(account.access_token);
  expect(claims.sub).toBe(host.user.id);
  expect(claims.exp - claims.iat).toBe(86400);
  expect(claims).not.toHaveProperty('email');
  await request(server)
    .get('/api/auth/me')
    .set('Authorization', bearer(account))
    .expect(200);
});

it('rejette un JWT absent, invalide, expiré, sans sujet ou destiné à une autre audience', async () => {
  const jwt = app.get(JwtService);
  const sub = member.user.id;
  await request(server).get('/api/auth/me').expect(401);
  for (const token of [
    jwt.sign({ sub }, { secret: randomUUID() }),
    jwt.sign({ sub }, { expiresIn: -1 }),
    jwt.sign({}),
    jwt.sign({ sub }, { audience: 'other' }),
  ]) {
    await request(server)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + token)
      .expect(401);
  }
});

it('relit les droits en base pour chaque requête, même avec le même JWT', async () => {
  const users = db.getRepository(User);
  const list = () =>
    request(server).get('/api/users').set('Authorization', bearer(member));
  await list().expect(403);
  await users.update(member.user.id, { role: UserRole.ADMIN });
  try {
    await list().expect(200);
  } finally {
    await users.update(member.user.id, { role: UserRole.USER });
  }
  await list().expect(403);
  await request(server)
    .post('/api/languages')
    .set('Authorization', bearer(member))
    .send({ name: 'Test', code: 'zz' })
    .expect(403);
});

it('réserve les demandes à leur hôte et protège les données du détail public', async () => {
  const event = {
    title: 'Café',
    city: 'Paris',
    eventDate: '2027-03-16T18:00:00Z',
    maxParticipants: 3,
  };
  const created = await request(server)
    .post('/api/events')
    .set('Authorization', bearer(host))
    .send(event)
    .expect(201);
  const id = (created.body as { id: number }).id;
  expect(id).toBeGreaterThan(0);
  const path = '/api/events/' + id;
  const participants = '/api/participations/events/' + id;
  const guest = bearer(member);
  await request(server)
    .put(path)
    .set('Authorization', guest)
    .send({ city: 'Lyon' })
    .expect(403);
  await request(server).delete(path).set('Authorization', guest).expect(403);
  const joined = await request(server)
    .post(participants + '/join')
    .set('Authorization', guest)
    .expect(201);
  const statusPath =
    '/api/participations/' + (joined.body as { id: number }).id + '/status';
  await request(server)
    .get(participants)
    .set('Authorization', guest)
    .expect(403);
  await request(server)
    .get(participants)
    .set('Authorization', bearer(host))
    .expect(200);
  await request(server)
    .patch(statusPath)
    .set('Authorization', guest)
    .send({ status: 'accepted' })
    .expect(403);
  const anonymous = await request(server).get(path).expect(200);
  expect(anonymous.body).toMatchObject({ participations: [] });
  const mine = await request(server)
    .get(path)
    .set('Authorization', guest)
    .expect(200);
  expect(mine.body).toMatchObject({ participations: [{ status: 'pending' }] });
  await request(server)
    .patch(statusPath)
    .set('Authorization', bearer(host))
    .send({ status: 'accepted' })
    .expect(200);
  const visible = await request(server).get(path).expect(200);
  expect(visible.body).toMatchObject({
    title: event.title,
    host: { id: host.user.id },
    participations: [{ status: 'accepted', user: { id: member.user.id } }],
  });
  const history = await request(server)
    .get('/api/participations/me')
    .set('Authorization', guest)
    .expect(200);
  const profile = await request(server)
    .get('/api/users/' + host.user.id)
    .set('Authorization', guest)
    .expect(200);
  for (const result of [anonymous, mine, visible, history, profile]) {
    expect(result.text).not.toMatch(/"(password|email|birthDate|lastName)":/);
  }
});

it('limite les tentatives de connexion et la taille des requêtes', async () => {
  await request(server)
    .post('/api/auth/login')
    .send({ password: 'a'.repeat(70000) })
    .expect(413);
  let status = 0;
  for (let i = 0; i < 11 && status !== 429; i++) {
    const response = await request(server)
      .post('/api/auth/login')
      .send({ email: person().email, password });
    status = response.status;
    expect([401, 429]).toContain(status);
  }
  expect(status).toBe(429);
});
