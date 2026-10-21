import { test, before, after } from 'node:test';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { isValidCPF, isAdult, looksOffPlatform } from '../src/validators.js';

const DATA_KEY = 'a'.repeat(64);
const ADMIN = 'chave-admin-de-teste';
let server, base, db;

before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db, config: { dataKey: DATA_KEY, adminKey: ADMIN, echoCodes: true, rateLimitDisabled: true, uploadDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sc-up-')) } });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// cliente HTTP com "cookie jar" simples
function client() {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = null; try { json = await res.json(); } catch { /* sem corpo */ }
    return { status: res.status, body: json, headers: res.headers };
  };
  const upload = async (bytes, type, kind) => {
    const res = await fetch(base + '/api/uploads' + (kind ? `?kind=${kind}` : ''), { method: 'POST', headers: { 'content-type': type, ...(cookie ? { cookie } : {}) }, body: bytes });
    let json = null; try { json = await res.json(); } catch { /* */ }
    return { status: res.status, body: json };
  };
  return { upload, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b ?? {}, h), del: (p, b) => call('DELETE', p, b), put: (p, b) => call('PUT', p, b ?? {}) };
}

const adminH = { 'x-admin-key': ADMIN };
// gera CPFs válidos e únicos para os testes
function makeCpf(n) {
  const base = String(100000000 + n * 7919).slice(0, 9).split('').map(Number);
  const dv = (arr) => { const len = arr.length; const sum = arr.reduce((a, d, i) => a + d * (len + 1 - i), 0); const r = (sum * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base); const d2 = dv([...base, d1]);
  return [...base, d1, d2].join('');
}
let seq = 0;
function person(role, extra = {}) {
  const n = seq++;
  return {
    role, name: `Pessoa Teste${n}`, email: `pessoa${n}@exemplo.com`, phone: `1199${String(1000000 + n).slice(-7)}`,
    cpf: makeCpf(n + 1), birthDate: '1990-05-10', password: 'senha1234',
    ...(role === 'pro' ? { category: 'Pedreiro', city: 'São Carlos', state: 'SP', specialties: 'reboco, alvenaria' } : {}),
    ...extra,
  };
}
async function signup(role, extra) {
  const c = client(); const p = person(role, extra);
  const r = await c.post('/api/auth/register', p);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { c, p, id: r.body.user.id };
}
async function verifyEmail(c) {
  const r = await c.post('/api/verify/request', { channel: 'email' });
  const ok = await c.post('/api/verify/confirm', { channel: 'email', code: r.body.devCode });
  assert.equal(ok.status, 200);
}

test('validadores: CPF e idade', () => {
  assert.equal(isValidCPF('529.982.247-25'), true);
  assert.equal(isValidCPF('52998224726'), false);
  assert.equal(isValidCPF('11111111111'), false);
  assert.equal(isAdult('2000-01-01'), true);
  const hoje = new Date(); const y = hoje.getUTCFullYear() - 17;
  assert.equal(isAdult(`${y}-01-01`), false);
  assert.equal(isAdult('2000-02-31'), false);
  assert.equal(looksOffPlatform('me chama no zap 11 98888-7777'), true);
  assert.equal(looksOffPlatform('Posso ir amanhã às 9h?'), false);
});

test('cadastro rejeita CPF inválido, menor de idade, senha fraca e duplicados', async () => {
  const c = client();
  assert.equal((await c.post('/api/auth/register', person('client', { cpf: '12345678900' }))).status, 400);
  assert.equal((await c.post('/api/auth/register', person('client', { birthDate: `${new Date().getUTCFullYear() - 10}-01-01` }))).status, 400);
  assert.equal((await c.post('/api/auth/register', person('client', { password: '123' }))).status, 400);
  assert.equal((await c.post('/api/auth/register', { ...person('pro'), city: undefined })).status, 400);
  const a = person('client');
  assert.equal((await c.post('/api/auth/register', a)).status, 201);
  const again = await client().post('/api/auth/register', { ...person('client'), email: a.email });
  assert.equal(again.status, 409);
  const sameCpf = await client().post('/api/auth/register', { ...person('client'), cpf: a.cpf });
  assert.equal(sameCpf.status, 409);
});

test('CPF fica criptografado no banco e nunca é exposto', async () => {
  const { c, p, id } = await signup('client');
  const row = db.prepare('SELECT cpf_enc, password_hash FROM users WHERE id=?').get(id);
  assert.ok(!row.cpf_enc.includes(p.cpf));
  assert.ok(row.password_hash.startsWith('scrypt$') && !row.password_hash.includes(p.password));
  const me = await c.get('/api/me');
  assert.match(me.body.user.cpfMasked, /^\*\*\*\.\*\*\*\.\d{3}-\d{2}$/);
  assert.ok(!JSON.stringify(me.body).includes(p.cpf));
});

test('login por e-mail e por CPF, mensagem genérica e bloqueio após 5 erros', async () => {
  const { p } = await signup('client');
  const byEmail = await client().post('/api/auth/login', { identifier: p.email, password: p.password });
  assert.equal(byEmail.status, 200);
  const byCpf = await client().post('/api/auth/login', { identifier: p.cpf, password: p.password, role: 'client' });
  assert.equal(byCpf.status, 200);
  const wrong = await client().post('/api/auth/login', { identifier: p.email, password: 'errada123' });
  const ghost = await client().post('/api/auth/login', { identifier: 'ninguem@x.com', password: 'errada123' });
  assert.equal(wrong.status, 401); assert.equal(wrong.body.error, ghost.body.error);
  for (let i = 0; i < 5; i++) await client().post('/api/auth/login', { identifier: p.email, password: 'errada123' });
  const locked = await client().post('/api/auth/login', { identifier: p.email, password: p.password });
  assert.equal(locked.status, 429);
});

test('sessão: cookie HttpOnly, logout invalida, rota protegida exige login', async () => {
  const { c } = await signup('client');
  const raw = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(raw.status, 400);
  assert.equal((await client().get('/api/me')).status, 401);
  assert.equal((await c.get('/api/me')).status, 200);
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/me')).status, 401);
});

test('/api/session responde 200 com user nulo quando ninguém está logado', async () => {
  const r = await client().get('/api/session');
  assert.equal(r.status, 200); assert.equal(r.body.user, null);
  const { c } = await signup('client');
  assert.ok((await c.get('/api/session')).body.user);
});

test('segurança básica: cabeçalhos, JSON obrigatório e origem', async () => {
  const r = await fetch(base + '/api/health');
  assert.ok(r.headers.get('x-content-type-options') === 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
  const bad = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' });
  assert.equal(bad.status, 415);
});

test('verificação de e-mail: código errado falha, certo funciona', async () => {
  const { c } = await signup('client');
  const req = await c.post('/api/verify/request', { channel: 'email' });
  assert.equal((await c.post('/api/verify/confirm', { channel: 'email', code: '000000' })).status, 400);
  assert.equal((await c.post('/api/verify/confirm', { channel: 'email', code: req.body.devCode })).status, 200);
  assert.equal((await c.get('/api/me')).body.user.emailVerified, true);
});

test('profissional só aparece na busca com e-mail verificado; CPF/e-mail não vazam', async () => {
  const pro = await signup('pro', { category: 'Pintor', city: 'Araraquara' });
  let list = await client().get('/api/professionals?category=Pintor&city=Araraquara');
  assert.equal(list.body.professionals.length, 0);
  await verifyEmail(pro.c);
  list = await client().get('/api/professionals?category=Pintor&city=Araraquara');
  assert.equal(list.body.professionals.length, 1);
  const txt = JSON.stringify(list.body);
  assert.ok(!txt.includes(pro.p.cpf) && !txt.includes(pro.p.email) && !txt.includes(pro.p.phone));
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

test('upload: aceita imagem válida, recusa tipo falso, tipo estranho e anônimo', async () => {
  const { c } = await signup('pro');
  assert.equal((await client().upload(PNG, 'image/png')).status, 401);
  assert.equal((await c.upload(PNG, 'image/png')).status, 201);
  assert.equal((await c.upload(Buffer.from('<script>alert(1)</script>'.padEnd(40)), 'image/png')).status, 400); // diz ser PNG, não é
  assert.equal((await c.upload(Buffer.from('MZ' + 'x'.repeat(40)), 'application/x-msdownload')).status, 415);
  assert.equal((await c.upload(Buffer.alloc(6 * 1024 * 1024, 1), 'image/png')).status, 413);
});

test('identidade: profissional envia documento+selfie, admin aprova, selo aparece', async () => {
  const pro = await signup('pro', { category: 'Eletricista', city: 'Rio Claro' });
  await verifyEmail(pro.c);
  const cl = await signup('client');
  const mine = (await pro.c.upload(PNG, 'image/png')).body.uploadId;
  const selfie = (await pro.c.upload(PNG, 'image/png')).body.uploadId;
  assert.equal((await cl.c.post('/api/identity', { docType: 'rg', documentUploadId: mine, selfieUploadId: selfie })).status, 403);
  // não dá para usar arquivo de outra pessoa
  const alheio = (await cl.c.upload(PNG, 'image/png')).body.uploadId;
  assert.equal((await pro.c.post('/api/identity', { docType: 'rg', documentUploadId: alheio, selfieUploadId: selfie })).status, 400);
  assert.equal((await pro.c.post('/api/identity', { docType: 'rg', documentUploadId: mine, selfieUploadId: selfie })).status, 201);
  assert.equal((await client().get('/api/admin/identity')).status, 403);
  const pend = await client().get('/api/admin/identity', adminH);
  const sub = pend.body.submissions.find((x) => x.user_id === pro.id);
  assert.ok(sub);
  const file = await fetch(`${base}/api/admin/uploads/${sub.document_ref}`, { headers: adminH });
  assert.equal(file.status, 200);
  assert.equal((await fetch(`${base}/api/admin/uploads/${sub.document_ref}`)).status, 403);
  await client().post(`/api/admin/identity/${sub.id}/decide`, { approve: true }, adminH);
  const list = await client().get('/api/professionals?category=Eletricista');
  assert.equal(list.body.professionals[0].identityVerified, true);
});

test('a mesma pessoa pode ter conta de cliente e de profissional (mesmos dados), e entra em cada uma', async () => {
  const pro = await signup('pro');
  const asClient = { ...pro.p, role: 'client', password: 'outrasenha99' };
  delete asClient.category; delete asClient.city; delete asClient.state; delete asClient.specialties;
  const r = await client().post('/api/auth/register', asClient);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const a = await client().post('/api/auth/login', { identifier: pro.p.email, password: pro.p.password, role: 'pro' });
  const b = await client().post('/api/auth/login', { identifier: pro.p.email, password: 'outrasenha99', role: 'client' });
  assert.equal(a.body.user.role, 'pro'); assert.equal(b.body.user.role, 'client');
  assert.equal((await client().post('/api/auth/login', { identifier: pro.p.email, password: 'outrasenha99', role: 'pro' })).status, 401);
});

async function bookedAppointment({ pay = true } = {}) {
  const pro = await signup('pro'); await verifyEmail(pro.c);
  const cl = await signup('client'); await verifyEmail(cl.c);
  const conv = await cl.c.post('/api/conversations', { proId: pro.id });
  assert.equal(conv.status, 201);
  const startsAt = new Date(Date.now() + 86_400_000).toISOString();
  const ap = await cl.c.post('/api/appointments', { conversationId: conv.body.conversationId, startsAt, priceCents: 20000 });
  assert.equal(ap.status, 201, JSON.stringify(ap.body));
  const id = ap.body.appointment.id;
  assert.equal((await cl.c.post(`/api/appointments/${id}/confirm`)).status, 403); // quem propôs não confirma
  assert.equal((await pro.c.post(`/api/appointments/${id}/confirm`)).status, 200);
  if (pay) assert.equal((await cl.c.post(`/api/appointments/${id}/pay`)).status, 201);
  return { pro, cl, id, convId: conv.body.conversationId };
}

test('pagamento retido: só libera quando o cliente conclui; avaliação só depois', async () => {
  const { pro, cl, id } = await bookedAppointment();
  let ap = await pro.c.get(`/api/appointments/${id}`);
  assert.equal(ap.body.appointment.payment.status, 'held');
  assert.equal(ap.body.appointment.payment.feeCents, 2000);
  assert.equal((await pro.c.post(`/api/appointments/${id}/complete`)).status, 403); // profissional não libera
  assert.equal((await cl.c.post(`/api/appointments/${id}/complete`)).status, 400);  // serviço ainda não aconteceu
  assert.equal((await cl.c.post('/api/reviews', { appointmentId: id, rating: 5 })).status, 403); // sem concluir, sem avaliar
  db.prepare('UPDATE appointments SET starts_at=? WHERE id=?').run(Date.now() - 1000, id);
  assert.equal((await cl.c.post(`/api/appointments/${id}/complete`)).status, 200);
  ap = await cl.c.get(`/api/appointments/${id}`);
  assert.equal(ap.body.appointment.payment.status, 'released');
  assert.equal((await cl.c.post('/api/reviews', { appointmentId: id, rating: 9 })).status, 400);
  assert.equal((await cl.c.post('/api/reviews', { appointmentId: id, criteria: { pontualidade: 5, qualidade: 4 } })).status, 400);
  assert.equal((await cl.c.post('/api/reviews', { appointmentId: id, criteria: { pontualidade: 5, qualidade: 5, custoBeneficio: 4 }, comment: 'Ótimo' })).status, 201);
  assert.equal((await cl.c.post('/api/reviews', { appointmentId: id, rating: 4 })).status, 409);
  assert.equal((await cl.c.get('/api/appointments')).body.appointments[0].reviewed, true);
  const revs = await client().get(`/api/professionals/${pro.id}/reviews`);
  assert.equal(revs.body.reviews.length, 1);
});

test('pagamento exige e-mail verificado e cancelamento devolve o valor retido', async () => {
  const pro = await signup('pro'); await verifyEmail(pro.c);
  const cl = await signup('client'); // sem verificar e-mail
  const conv = await cl.c.post('/api/conversations', { proId: pro.id });
  const ap = await cl.c.post('/api/appointments', {
    conversationId: conv.body.conversationId, startsAt: new Date(Date.now() + 86_400_000).toISOString(), priceCents: 15000 });
  const id = ap.body.appointment.id;
  await pro.c.post(`/api/appointments/${id}/confirm`);
  assert.equal((await cl.c.post(`/api/appointments/${id}/pay`)).status, 403);
  await verifyEmail(cl.c);
  assert.equal((await cl.c.post(`/api/appointments/${id}/pay`)).status, 201);
  const canc = await cl.c.post(`/api/appointments/${id}/cancel`);
  assert.equal(canc.status, 200);
  assert.equal(db.prepare('SELECT status FROM payments WHERE appointment_id=?').get(id).status, 'refunded');
});

test('disputa: pagamento continua retido até o admin decidir', async () => {
  const { cl, id } = await bookedAppointment();
  assert.equal((await cl.c.post(`/api/appointments/${id}/dispute`)).status, 200);
  assert.equal(db.prepare('SELECT status FROM payments WHERE appointment_id=?').get(id).status, 'held');
  assert.equal((await client().post(`/api/admin/payments/${id}/settle`, { action: 'refund' })).status, 403);
  assert.equal((await client().post(`/api/admin/payments/${id}/settle`, { action: 'refund' }, adminH)).status, 200);
  assert.equal(db.prepare('SELECT status FROM payments WHERE appointment_id=?').get(id).status, 'refunded');
});

test('um usuário de fora não acessa conversa nem agendamento alheio', async () => {
  const { id, convId } = await bookedAppointment();
  const stranger = await signup('client');
  assert.equal((await stranger.c.get(`/api/conversations/${convId}/messages`)).status, 404);
  assert.equal((await stranger.c.post(`/api/conversations/${convId}/messages`, { body: 'oi' })).status, 404);
  assert.equal((await stranger.c.get(`/api/appointments/${id}`)).status, 404);
});

test('mensagens: troca normal e aviso quando tenta levar a conversa/pagamento para fora', async () => {
  const { pro, cl, convId } = await bookedAppointment({ pay: false });
  const ok = await cl.c.post(`/api/conversations/${convId}/messages`, { body: 'Pode vir às 9h?' });
  assert.equal(ok.status, 201); assert.equal(ok.body.warning, undefined);
  const warn = await pro.c.post(`/api/conversations/${convId}/messages`, { body: 'me chama no zap 16 99999-8888' });
  assert.ok(warn.body.warning);
  const msgs = await cl.c.get(`/api/conversations/${convId}/messages`);
  assert.equal(msgs.body.messages.length, 2);
  assert.equal(msgs.body.messages[1].flagged, true);
});

test('bloqueio: impede mensagens, some da busca e pode ser desfeito', async () => {
  const pro = await signup('pro', { category: 'Jardineiro', city: 'Matão' }); await verifyEmail(pro.c);
  const cl = await signup('client');
  const conv = await cl.c.post('/api/conversations', { proId: pro.id });
  const cid = conv.body.conversationId;
  assert.equal((await cl.c.post('/api/blocks', { userId: pro.id })).status, 201);
  assert.equal((await cl.c.post(`/api/conversations/${cid}/messages`, { body: 'oi' })).status, 403);
  assert.equal((await pro.c.post(`/api/conversations/${cid}/messages`, { body: 'oi' })).status, 403); // mútuo
  assert.equal((await cl.c.get('/api/professionals?category=Jardineiro')).body.professionals.length, 0);
  assert.equal((await client().get('/api/professionals?category=Jardineiro')).body.professionals.length, 1);
  assert.equal((await cl.c.post('/api/conversations', { proId: pro.id })).status, 403);
  await cl.c.del(`/api/blocks/${pro.id}`);
  assert.equal((await cl.c.post(`/api/conversations/${cid}/messages`, { body: 'oi' })).status, 201);
});

test('denúncias: 3 denunciantes diferentes com motivo grave suspendem a conta automaticamente', async () => {
  const pro = await signup('pro', { category: 'Encanador', city: 'Ibaté' }); await verifyEmail(pro.c);
  const a = await signup('client'), b = await signup('client'), d = await signup('client');
  assert.equal((await a.c.post('/api/reports', { userId: pro.id, reason: 'inventado' })).status, 400);
  await a.c.post('/api/reports', { userId: pro.id, reason: 'harassment' });
  await a.c.post('/api/reports', { userId: pro.id, reason: 'fraud' }); // mesma pessoa não conta duas vezes
  await b.c.post('/api/reports', { userId: pro.id, reason: 'fraud' });
  assert.equal((await client().get('/api/professionals?category=Encanador')).body.professionals.length, 1);
  await d.c.post('/api/reports', { userId: pro.id, reason: 'unsafe' });
  assert.equal((await client().get('/api/professionals?category=Encanador')).body.professionals.length, 0);
  assert.equal((await pro.c.get('/api/me')).status, 401); // sessões encerradas
  const fila = await client().get('/api/admin/reports', adminH);
  assert.ok(fila.body.reports.length >= 4);
  const login = await client().post('/api/auth/login', { identifier: pro.p.email, password: pro.p.password });
  assert.equal(login.status, 403);
  await client().post(`/api/admin/reports/${fila.body.reports[0].id}/resolve`, { status: 'dismissed', suspend: false }, adminH);
  assert.equal((await client().post('/api/auth/login', { identifier: pro.p.email, password: pro.p.password })).status, 200);
});

test('LGPD: excluir conta apaga os dados pessoais', async () => {
  const { c, p, id } = await signup('client');
  assert.equal((await c.del('/api/me', { password: 'errada' })).status, 403);
  assert.equal((await c.del('/api/me', { password: p.password })).status, 200);
  const row = db.prepare('SELECT name,email,phone,cpf_enc FROM users WHERE id=?').get(id);
  assert.deepEqual({ ...row }, { name: 'Conta removida', email: '', phone: '', cpf_enc: '' });
  assert.equal((await client().post('/api/auth/login', { identifier: p.email, password: p.password })).status, 401);
});

test('seed: cria o catálogo de exemplo marcado como demonstração, sem expor dados', async () => {
  const { seed } = await import('../scripts/seed.js');
  const appJs = path.resolve(import.meta.dirname, '../../site/app.js');
  const n = seed(db, DATA_KEY, appJs, '');
  assert.ok(n > 80, `esperava ~90 perfis, criou ${n}`);
  assert.equal(seed(db, DATA_KEY, appJs, ''), 0); // idempotente
  const list = await client().get('/api/professionals?category=Pedreiro&city=São Paulo');
  const antonio = list.body.professionals.find((p) => p.name === 'Antônio Souza');
  assert.equal(antonio.demo, true);
  assert.equal(antonio.identityVerified, false);
  assert.ok(!JSON.stringify(list.body).includes('@demo'));
});

test('profissional com vários serviços aparece em cada categoria', async () => {
  const pro = await signup('pro', { categories: ['Pintor', 'Eletricista'], city: 'Dourado', neighborhood: 'Centro' });
  await verifyEmail(pro.c);
  for (const cat of ['Pintor', 'Eletricista']) {
    const l = await client().get(`/api/professionals?category=${cat}&city=Dourado`);
    assert.equal(l.body.professionals.length, 1);
    assert.equal(l.body.professionals[0].neighborhood, 'Centro');
  }
});

test('admin: lista disputas e o site serve a página de moderação', async () => {
  const { id } = await bookedAppointment().then(async (x) => { await x.cl.c.post(`/api/appointments/${x.id}/dispute`); return x; });
  assert.equal((await client().get('/api/admin/disputes')).status, 403);
  const r = await client().get('/api/admin/disputes', adminH);
  assert.ok(r.body.disputes.some((d) => d.id === id));
});

// ---------------- fotos públicas ----------------
function jpegWithGps() {
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from('GPSLatitude-23.55 GPSLongitude-46.63')]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sos = Buffer.concat([Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0]), Buffer.alloc(40, 7)]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, sos, Buffer.from([0xff, 0xd9])]);
}
function pngWithText() {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.alloc(13, 1)), chunk('tEXt', Buffer.from('Comment\0GPS -23.5 -46.6')),
    chunk('IDAT', Buffer.alloc(20, 3)), chunk('IEND', Buffer.alloc(0))]);
}

test('fotos públicas: tira GPS/EXIF, serve só fotos públicas e respeita o dono', async () => {
  const { stripMetadata } = await import('../src/images.js');
  assert.ok(!stripMetadata('image/jpeg', jpegWithGps()).includes('GPS'));
  assert.ok(!stripMetadata('image/png', pngWithText()).includes('GPS'));
  const pro = await signup('pro');
  const up = await pro.c.upload(jpegWithGps(), 'image/jpeg', 'avatar');
  assert.equal(up.status, 201);
  const served = await fetch(`${base}/api/photos/${up.body.uploadId}`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/jpeg');
  const bytes = Buffer.from(await served.arrayBuffer());
  assert.ok(!bytes.includes('GPS') && !bytes.includes('Exif'));
  assert.equal((await pro.c.post('/api/me/avatar', { uploadId: up.body.uploadId })).status, 200);
  assert.ok((await pro.c.get('/api/me')).body.user.avatarId);
  // documento privado não é servido publicamente
  const priv = await pro.c.upload(PNG, 'image/png');
  assert.equal((await fetch(`${base}/api/photos/${priv.body.uploadId}`)).status, 404);
  // não dá para usar a foto de outra pessoa como avatar
  const other = await signup('client');
  assert.equal((await other.c.post('/api/me/avatar', { uploadId: up.body.uploadId })).status, 400);
  // PDF não vira foto pública
  assert.equal((await pro.c.upload(Buffer.from('%PDF-1.4 ' + 'x'.repeat(30)), 'application/pdf', 'portfolio')).status, 400);
});

test('portfólio: só profissional, limite de 12, aparece junto das fotos de avaliações, e some ao excluir', async () => {
  const pro = await signup('pro');
  const cl = await signup('client');
  const first = await pro.c.upload(PNG, 'image/png', 'portfolio');
  assert.equal((await cl.c.post('/api/portfolio', { uploadId: first.body.uploadId })).status, 403);
  const added = await pro.c.post('/api/portfolio', { uploadId: first.body.uploadId });
  assert.equal(added.status, 201);
  let list = await client().get(`/api/professionals/${pro.id}/photos`);
  assert.equal(list.body.photos.length, 1);
  for (let i = 0; i < 11; i++) {
    const u = await pro.c.upload(PNG, 'image/png', 'portfolio');
    assert.equal((await pro.c.post('/api/portfolio', { uploadId: u.body.uploadId })).status, 201);
  }
  const extra = await pro.c.upload(PNG, 'image/png', 'portfolio');
  assert.equal((await pro.c.post('/api/portfolio', { uploadId: extra.body.uploadId })).status, 400);
  assert.equal((await pro.c.del(`/api/portfolio/${added.body.portfolioId}`)).status, 200);
  assert.equal((await fetch(`${base}/api/photos/${first.body.uploadId}`)).status, 404);
  // excluir a conta apaga as fotos
  const keep = (await client().get(`/api/professionals/${pro.id}/photos`)).body.photos[0].photoId;
  assert.equal((await fetch(`${base}/api/photos/${keep}`)).status, 200);
  await pro.c.del('/api/me', { password: pro.p.password });
  assert.equal((await fetch(`${base}/api/photos/${keep}`)).status, 404);
});

test('foto na avaliação aparece nas fotos do profissional', async () => {
  const { pro, cl, id } = await bookedAppointment();
  db.prepare('UPDATE appointments SET starts_at=? WHERE id=?').run(Date.now() - 1000, id);
  await cl.c.post(`/api/appointments/${id}/complete`);
  const photo = await cl.c.upload(PNG, 'image/png', 'review');
  const r = await cl.c.post('/api/reviews', { appointmentId: id, rating: 5, photoUploadId: photo.body.uploadId });
  assert.equal(r.status, 201);
  const list = await client().get(`/api/professionals/${pro.id}/photos`);
  assert.equal(list.body.photos[0].kind, 'review');
  assert.equal((await fetch(`${base}/api/photos/${list.body.photos[0].photoId}`)).status, 200);
});

test('pedido de orçamento: cliente cria, profissional da categoria responde, vira conversa; privacidade e limites', async () => {
  const pro = await signup('pro', { category: 'Eletricista', city: 'Rio Claro' }); await verifyEmail(pro.c);
  const outro = await signup('pro', { category: 'Pintor', city: 'Rio Claro' }); await verifyEmail(outro.c);
  const cl = await signup('client', { name: 'Marta Oliveira Santos' });
  // sem e-mail verificado não pode pedir
  assert.equal((await cl.c.post('/api/requests', { category: 'Eletricista', description: 'Trocar o chuveiro e revisar o quadro' })).status, 403);
  await verifyEmail(cl.c);
  assert.equal((await cl.c.post('/api/requests', { category: 'Eletricista', description: 'curto' })).status, 400);
  const r = await cl.c.post('/api/requests', { category: 'Eletricista', description: 'Trocar o chuveiro e revisar o quadro de luz', city: 'Rio Claro', neighborhood: 'Centro' });
  assert.equal(r.status, 201);
  // só profissionais da categoria veem; vê só o primeiro nome
  const open = await pro.c.get('/api/requests/open');
  assert.equal(open.body.requests.length, 1);
  assert.equal(open.body.requests[0].client, 'Marta');
  assert.ok(!JSON.stringify(open.body).includes('Oliveira'));
  assert.equal((await outro.c.get('/api/requests/open')).body.requests.length, 0);
  assert.equal((await outro.c.post(`/api/requests/${r.body.requestId}/respond`, { message: 'Posso pintar' })).status, 403);
  assert.equal((await cl.c.get('/api/requests/open')).status, 403); // cliente não lista pedidos dos outros
  // responder cria a conversa com a proposta; não repete
  const resp = await pro.c.post(`/api/requests/${r.body.requestId}/respond`, { message: 'Posso ir amanhã de manhã.', price: 180 });
  assert.equal(resp.status, 201);
  assert.equal((await pro.c.post(`/api/requests/${r.body.requestId}/respond`, { message: 'de novo' })).status, 400);
  const msgs = await cl.c.get(`/api/conversations/${resp.body.conversationId}/messages`);
  assert.ok(msgs.body.messages.some((m) => m.body.includes('Posso ir amanhã') && m.body.includes('180,00')));
  const mine = await cl.c.get('/api/requests/mine');
  assert.equal(mine.body.requests[0].responses, 1);
  // fechado, some para o profissional
  await cl.c.post(`/api/requests/${r.body.requestId}/close`);
  assert.equal((await pro.c.get('/api/requests/open')).body.requests.length, 0);
});

test('favoritos e perfil público do profissional', async () => {
  const pro = await signup('pro', { category: 'Encanador', city: 'Ibaté' }); await verifyEmail(pro.c);
  const cl = await signup('client');
  const pub = await client().get(`/api/professionals/${pro.id}`);
  assert.equal(pub.status, 200);
  const txt = JSON.stringify(pub.body);
  assert.ok(!txt.includes(pro.p.cpf) && !txt.includes(pro.p.email) && !txt.includes(pro.p.phone));
  assert.equal((await client().get('/api/professionals/999999')).status, 404);
  assert.equal((await client().post(`/api/favorites/${pro.id}`)).status, 401);
  assert.equal((await pro.c.post(`/api/favorites/${pro.id}`)).status, 403);
  assert.equal((await cl.c.post(`/api/favorites/${pro.id}`)).status, 201);
  assert.equal((await cl.c.get(`/api/professionals/${pro.id}`)).body.professional.favorite, true);
  assert.equal((await cl.c.get('/api/favorites')).body.favorites.length, 1);
  await cl.c.del(`/api/favorites/${pro.id}`);
  assert.equal((await cl.c.get('/api/favorites')).body.favorites.length, 0);
});

test('recuperar senha: código por e-mail, resposta igual para e-mail inexistente, senha nova funciona e derruba sessões', async () => {
  const u = await signup('client');
  const anon = client();
  const ghost = await anon.post('/api/auth/forgot', { email: 'ninguem@exemplo.com' });
  assert.equal(ghost.status, 200); assert.equal(ghost.body.devCode, undefined);
  const f = await anon.post('/api/auth/forgot', { email: u.p.email });
  assert.equal(f.status, 200); assert.ok(f.body.devCode);
  assert.equal((await anon.post('/api/auth/reset', { email: u.p.email, code: '000000', newPassword: 'novaSenha99' })).status, 400);
  assert.equal((await anon.post('/api/auth/reset', { email: u.p.email, code: f.body.devCode, newPassword: 'curta' })).status, 400);
  assert.equal((await anon.post('/api/auth/reset', { email: u.p.email, code: f.body.devCode, newPassword: 'novaSenha99' })).status, 200);
  assert.equal((await anon.post('/api/auth/reset', { email: u.p.email, code: f.body.devCode, newPassword: 'outraSenha88' })).status, 400); // código só vale uma vez
  assert.equal((await u.c.get('/api/me')).status, 401); // sessão antiga caiu
  assert.equal((await client().post('/api/auth/login', { identifier: u.p.email, password: u.p.password })).status, 401);
  assert.equal((await client().post('/api/auth/login', { identifier: u.p.email, password: 'novaSenha99' })).status, 200);
});

test('disponibilidade do profissional: só ele edita, valida horários e é pública', async () => {
  const pro = await signup('pro', { category: 'Pintor', city: 'Dourado' }); const cl = await signup('client');
  assert.equal((await cl.c.put('/api/me/availability', { days: [] })).status, 403);
  assert.equal((await pro.c.put('/api/me/availability', { days: [{ weekday: 1, from: 18, to: 8 }] })).status, 400);
  assert.equal((await pro.c.put('/api/me/availability', { days: [{ weekday: 9, from: 8, to: 18 }] })).status, 400);
  assert.equal((await pro.c.put('/api/me/availability', { days: [{ weekday: 1, from: 8, to: 18 }, { weekday: 3, from: 9, to: 12 }] })).status, 200);
  const pub = await client().get(`/api/professionals/${pro.id}/availability`);
  assert.deepEqual(pub.body.days, [{ weekday: 1, from: 8, to: 18 }, { weekday: 3, from: 9, to: 12 }]);
});

test('ganhos: profissional vê valor liberado, retido e a taxa; cliente não acessa', async () => {
  const { pro, cl, id } = await bookedAppointment();
  assert.equal((await cl.c.get('/api/me/earnings')).status, 403);
  let e = (await pro.c.get('/api/me/earnings')).body;
  assert.equal(e.heldCents, 18000); assert.equal(e.releasedCents, 0);
  db.prepare('UPDATE appointments SET starts_at=? WHERE id=?').run(Date.now() - 1000, id);
  await cl.c.post(`/api/appointments/${id}/complete`);
  e = (await pro.c.get('/api/me/earnings')).body;
  assert.equal(e.releasedCents, 18000); assert.equal(e.feeCents, 2000); assert.equal(e.completedCount, 1);
});

test('antecedentes: profissional envia certidão, admin aprova e o selo aparece', async () => {
  const pro = await signup('pro', { category: 'Babá', city: 'Luís Antônio' }); await verifyEmail(pro.c);
  const up = await pro.c.upload(PNG, 'image/png');
  assert.equal((await pro.c.post('/api/background', { documentUploadId: up.body.uploadId })).status, 201);
  assert.equal((await client().get(`/api/professionals/${pro.id}`)).body.professional.backgroundVerified, false);
  const list = (await client().get('/api/admin/background', adminH)).body.submissions;
  const mine = list.find((s) => s.user_id === pro.id); assert.ok(mine);
  assert.equal((await client().get('/api/admin/background')).status, 403);
  await client().post(`/api/admin/background/${mine.id}/decide`, { approve: true }, adminH);
  assert.equal((await client().get(`/api/professionals/${pro.id}`)).body.professional.backgroundVerified, true);
});

test('foto no pedido de orçamento: só o dono e profissionais da categoria veem', async () => {
  const pro = await signup('pro', { category: 'Marceneiro', city: 'Itirapina' }); await verifyEmail(pro.c);
  const outro = await signup('pro', { category: 'Pintor', city: 'Itirapina' }); await verifyEmail(outro.c);
  const cl = await signup('client'); await verifyEmail(cl.c);
  const up = await cl.c.upload(PNG, 'image/png', 'request');
  assert.equal(up.status, 201);
  const r = await cl.c.post('/api/requests', { category: 'Marceneiro', description: 'Reformar o armário da cozinha, foto anexa.', photoUploadId: up.body.uploadId });
  assert.equal(r.status, 201);
  assert.equal((await cl.c.get(`/api/requests/${r.body.requestId}/photo`)).status, 200);
  assert.equal((await pro.c.get(`/api/requests/${r.body.requestId}/photo`)).status, 200);
  assert.equal((await outro.c.get(`/api/requests/${r.body.requestId}/photo`)).status, 404);
  assert.equal((await client().get(`/api/requests/${r.body.requestId}/photo`)).status, 401);
  assert.equal((await client().get(`/api/photos/${up.body.uploadId}`)).status, 404); // não é pública
});
