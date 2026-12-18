import assert from 'node:assert/strict';

async function check(port, path, json = true) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, `${port}${path} returned HTTP ${response.status}`);
  console.log(`OK ${port}${path}`);
  return json ? response.json() : response.text();
}

const services = ['conversation', 'recommendation', 'matchmaking', 'event-generator', 'feedback-analysis'];
for (const [index, service] of services.entries()) {
  const port = 8001 + index;
  assert.deepEqual(await check(port, '/'), { service, status: 'running' });
  assert.deepEqual(await check(port, '/health'), { service, status: 'ok' });
}
assert.equal((await check(3000, '/api/health')).status, 'ok');
assert.ok((await check(3000, '/api/languages')).some(language => language.code === 'fr'));
assert.ok(Array.isArray(await check(3000, '/api/events')));
assert.match(await check(3001, '/', false), /Fluently/);
assert.match(await check(3001, '/register', false), /Fluently/);
assert.match(await check(8080, '/misc/ping', false), /PING/i);

if (process.argv.includes('--preview')) {
  const api = 'http://127.0.0.1:3000';
  const origin = 'https://staging.example.org';
  const health = await fetch(api + '/api/health', { headers: { Origin: origin } });
  assert.equal(health.headers.get('access-control-allow-origin'), origin);
  assert.ok(health.headers.get('strict-transport-security'));
  const docs = await fetch(api + '/docs');
  assert.equal(docs.status, 404);
  console.log('OK staging CORS, HSTS, Swagger disabled');
}
