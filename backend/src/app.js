import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { stripMetadata } from './images.js';
import {
  isValidCPF, isAdult, isValidEmail, isValidPhone, passwordProblem, onlyDigits, looksOffPlatform,
} from './validators.js';
import {
  hashPassword, verifyPassword, makeCrypto, newToken, sha256, sixDigitCode, safeEqual, maskCPF,
} from './security.js';

const HOUR = 3600_000;
const SESSION_TTL = 7 * 24 * HOUR;
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60_000;
const PLATFORM_FEE = 0.10;
const SEVERE_REASONS = ['harassment', 'fraud', 'discrimination', 'unsafe'];
const REPORT_REASONS = [...SEVERE_REASONS, 'off_platform', 'other'];
const AUTO_SUSPEND_AT = 3; // denunciantes distintos com motivo grave

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);
const forbidden = (msg = 'Sem permissão.') => new HttpError(403, msg);
const notFound = (msg = 'Não encontrado.') => new HttpError(404, msg);

export function createApp({ db, config }) {
  const {
    dataKey, adminKey = '', isProd = false, allowedOrigin = '',
    echoCodes = false, deliver = () => {}, sendMail = async () => false, rateLimitDisabled = false,
    uploadDir = './data/uploads', siteDir = '',
  } = config;
  fs.mkdirSync(uploadDir, { recursive: true });
  const crypt = makeCrypto(dataKey);
  const now = () => Date.now();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'upgrade-insecure-requests': isProd ? [] : null,
      },
    },
  }));
  app.use(express.json({ limit: '50kb' }));

  // ----- rate limiting -----
  const noop = (_q, _s, n) => n();
  const limiter = (opts) => (rateLimitDisabled ? noop : rateLimit({
    standardHeaders: true, legacyHeaders: false,
    message: { error: 'Muitas tentativas. Tente de novo em alguns minutos.' }, ...opts,
  }));
  app.use('/api', limiter({ windowMs: 60_000, limit: 120 }));
  const authLimiter = limiter({ windowMs: 15 * 60_000, limit: 20 });
  const codeLimiter = limiter({ windowMs: 60 * 60_000, limit: 15 });

  // ----- proteção CSRF: só aceita JSON e confere a origem -----
  app.use('/api', (req, _res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const isUpload = req.path === '/uploads';
      if (!isUpload && (req.method !== 'DELETE' || Object.keys(req.body ?? {}).length)) {
        if (!req.is('application/json')) return next(new HttpError(415, 'Use application/json.'));
      }
      const origin = req.get('origin');
      if (allowedOrigin && origin && origin !== allowedOrigin) return next(forbidden('Origem não permitida.'));
    }
    next();
  });

  // ----- helpers -----
  const audit = (userId, action, detail = '') =>
    db.prepare('INSERT INTO audit_log (user_id, action, detail, created_at) VALUES (?,?,?,?)')
      .run(userId ?? null, action, detail, now());

  function parseCookie(req, name) {
    const raw = req.get('cookie') || '';
    for (const part of raw.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === name) return decodeURIComponent(v.join('='));
    }
    return null;
  }
  function setSession(res, userId) {
    const token = newToken();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)')
      .run(sha256(token), userId, now() + SESSION_TTL);
    const flags = `HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}${isProd ? '; Secure' : ''}`;
    res.setHeader('Set-Cookie', `sid=${token}; ${flags}`);
  }
  function loadUser(req) {
    const token = parseCookie(req, 'sid');
    if (!token) return null;
    const row = db.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), now());
    return row ?? null;
  }
  const optionalAuth = (req, _res, next) => { req.user = loadUser(req); next(); };
  const requireAuth = (req, _res, next) => {
    const u = loadUser(req);
    if (!u) return next(new HttpError(401, 'Faça login para continuar.'));
    if (u.suspended) return next(forbidden('Conta suspensa. Fale com o suporte.'));
    req.user = u; next();
  };
  const requireRole = (role) => (req, _res, next) =>
    (req.user.role === role ? next() : next(forbidden(`Apenas ${role === 'pro' ? 'profissionais' : 'clientes'}.`)));
  const requireAdmin = (req, _res, next) => {
    if (!adminKey) return next(notFound());
    return safeEqual(req.get('x-admin-key') ?? '', adminKey) ? next() : next(forbidden());
  };

  const isBlocked = (a, b) => !!db.prepare(
    'SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)').get(a, b, b, a);

  const publicUser = (u) => ({
    id: u.id, role: u.role, name: u.name,
    emailVerified: !!u.email_verified, phoneVerified: !!u.phone_verified,
    identityVerified: u.identity_status === 'approved', avatarId: u.avatar_upload_id ?? null,
    backgroundVerified: u.background_status === 'approved',
  });
  const privateUser = (u) => ({
    ...publicUser(u), email: u.email, phone: u.phone,
    cpfMasked: maskCPF(crypt.decrypt(u.cpf_enc)), birthDate: u.birth_date,
    identityStatus: u.identity_status, backgroundStatus: u.background_status,
  });
  const str = (v, max, field) => {
    if (typeof v !== 'string') throw bad(`Campo inválido: ${field}.`);
    const s = v.trim();
    if (!s || s.length > max) throw bad(`Campo inválido: ${field}.`);
    return s;
  };
  const intId = (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw bad('Identificador inválido.');
    return n;
  };

  // ================= AUTH =================
  app.post('/api/auth/register', authLimiter, (req, res) => {
    const b = req.body ?? {};
    const role = b.role === 'pro' ? 'pro' : b.role === 'client' ? 'client' : null;
    if (!role) throw bad('Informe o tipo de conta (client ou pro).');
    const name = str(b.name, 120, 'nome');
    if (name.split(/\s+/).length < 2) throw bad('Informe nome e sobrenome.');
    if (!isValidEmail(b.email)) throw bad('E-mail inválido.');
    if (!isValidPhone(b.phone)) throw bad('Telefone inválido.');
    if (!isValidCPF(b.cpf)) throw bad('CPF inválido.');
    if (!isAdult(b.birthDate)) throw bad('É preciso ter 18 anos ou mais para criar uma conta.');
    const pwProblem = passwordProblem(b.password);
    if (pwProblem) throw bad(pwProblem);

    let profile = null;
    if (role === 'pro') {
      const cats = Array.isArray(b.categories) && b.categories.length
        ? b.categories : [b.category];
      if (cats.length > 12) throw bad('Escolha até 12 serviços.');
      profile = {
        categories: cats.map((c) => str(c, 80, 'categoria')),
        category: str(cats[0], 80, 'categoria'),
        neighborhood: typeof b.neighborhood === 'string' ? b.neighborhood.trim().slice(0, 80) : '',
        specialties: typeof b.specialties === 'string' ? b.specialties.trim().slice(0, 300) : '',
        city: str(b.city, 80, 'cidade'),
        state: typeof b.state === 'string' ? b.state.trim().slice(0, 2).toUpperCase() : '',
        bio: typeof b.bio === 'string' ? b.bio.trim().slice(0, 500) : '',
      };
    }

    const cpf = onlyDigits(b.cpf);
    const phone = onlyDigits(b.phone);
    const email = b.email.trim().toLowerCase();
    const emailIdx = crypt.blindIndex(email);
    const phoneIdx = crypt.blindIndex(phone);
    const cpfIdx = crypt.blindIndex(cpf);

    const dup = db.prepare(
      'SELECT 1 FROM users WHERE role=? AND (email_idx=? OR phone_idx=? OR cpf_idx=?)').get(role, emailIdx, phoneIdx, cpfIdx);
    if (dup) throw new HttpError(409, 'Já existe uma conta com esses dados (e-mail, telefone ou CPF).');

    db.exec('BEGIN');
    let id;
    try {
      id = Number(db.prepare(
        `INSERT INTO users (role,name,email,email_idx,phone,phone_idx,cpf_enc,cpf_idx,birth_date,password_hash,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
        role, name, email, emailIdx, phone, phoneIdx, crypt.encrypt(cpf), cpfIdx,
        b.birthDate, hashPassword(b.password), now()).lastInsertRowid);
      if (profile) {
        db.prepare('INSERT INTO pro_profiles (user_id,category,specialties,city,state,neighborhood,bio) VALUES (?,?,?,?,?,?,?)')
          .run(id, profile.category, profile.specialties, profile.city, profile.state, profile.neighborhood, profile.bio);
        for (const c of new Set(profile.categories)) {
          db.prepare('INSERT INTO pro_categories (user_id,category) VALUES (?,?)').run(id, c);
        }
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }

    audit(id, 'register', role);
    setSession(res, id);
    const user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    res.status(201).json({ user: privateUser(user) });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { identifier, password, role } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') throw bad('Informe e-mail/CPF e senha.');
    const id = identifier.trim();
    const digits = onlyDigits(id);
    const GENERIC = new HttpError(401, 'E-mail/CPF ou senha incorretos.');
    const wanted = role === 'pro' || role === 'client' ? role : null;
    let candidates = [];
    if (id.includes('@')) {
      candidates = db.prepare('SELECT * FROM users WHERE email_idx=?').all(crypt.blindIndex(id.toLowerCase()));
    } else if (digits.length === 11) {
      candidates = db.prepare('SELECT * FROM users WHERE cpf_idx=?').all(crypt.blindIndex(digits));
    }
    if (wanted) candidates = candidates.filter((u) => u.role === wanted);
    if (candidates.some((u) => u.locked_until > now())) {
      throw new HttpError(429, 'Conta temporariamente bloqueada por tentativas erradas. Tente mais tarde.');
    }
    let user = null;
    for (const u of candidates) { if (verifyPassword(password, u.password_hash)) { user = u; break; } }
    if (!candidates.length) verifyPassword(password, null); // mesmo tempo de resposta, exista a conta ou não
    if (!user) {
      for (const u of candidates) {
        const fails = u.failed_logins + 1;
        const lock = fails >= MAX_FAILED ? now() + LOCK_MS : 0;
        db.prepare('UPDATE users SET failed_logins=?, locked_until=? WHERE id=?').run(lock ? 0 : fails, lock, u.id);
        audit(u.id, 'login_failed');
      }
      throw GENERIC;
    }
    if (user.suspended) throw forbidden('Conta suspensa. Fale com o suporte.');
    db.prepare('UPDATE users SET failed_logins=0, locked_until=0 WHERE id=?').run(user.id);
    audit(user.id, 'login');
    setSession(res, user.id);
    res.json({ user: privateUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = parseCookie(req, 'sid');
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(token));
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  // Consulta a sessão sem gerar erro 401 no navegador quando ninguém está logado
  app.get('/api/session', optionalAuth, (req, res) => {
    res.json({ user: req.user && !req.user.suspended ? privateUser(req.user) : null });
  });

  app.get('/api/me', requireAuth, (req, res) => res.json({ user: privateUser(req.user) }));

  // Direito de exclusão (LGPD): anonimiza a conta e apaga dados pessoais
  app.delete('/api/me', requireAuth, (req, res) => {
    if (!verifyPassword(String(req.body?.password ?? ''), req.user.password_hash)) throw forbidden('Senha incorreta.');
    const id = req.user.id;
    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE users SET name='Conta removida', email='', email_idx=?, phone='', phone_idx=?, cpf_enc='',
         cpf_idx=?, birth_date='1900-01-01', password_hash='', suspended=1 WHERE id=?`)
        .run(`deleted:${id}`, `deleted:${id}`, `deleted:${id}`, id);
      for (const up of db.prepare('SELECT * FROM uploads WHERE user_id=?').all(id)) {
        try { fs.unlinkSync(path.join(uploadDir, up.file_name)); } catch { /* já apagado */ }
      }
      db.prepare('DELETE FROM pro_photos WHERE user_id=?').run(id);
      db.prepare('DELETE FROM favorites WHERE client_id=? OR pro_id=?').run(id, id);
      for (const t of ['availability', 'password_resets', 'background_submissions']) db.prepare(`DELETE FROM ${t} WHERE user_id=?`).run(id);
      db.prepare('DELETE FROM quote_responses WHERE pro_id=? OR request_id IN (SELECT id FROM quote_requests WHERE client_id=?)').run(id, id);
      db.prepare('DELETE FROM quote_requests WHERE client_id=?').run(id);
      db.prepare('DELETE FROM uploads WHERE user_id=?').run(id);
      db.prepare('UPDATE users SET avatar_upload_id=NULL WHERE id=?').run(id);
      db.prepare('UPDATE reviews SET photo_upload_id=NULL WHERE client_id=?').run(id);
      for (const t of ['sessions', 'verification_codes', 'identity_submissions', 'pro_profiles']) {
        db.prepare(`DELETE FROM ${t} WHERE user_id=?`).run(id);
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(id, 'account_deleted');
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    res.json({ ok: true });
  });

  // ================= VERIFICAÇÃO DE E-MAIL / TELEFONE =================
  app.post('/api/verify/request', requireAuth, codeLimiter, (req, res) => {
    const channel = req.body?.channel;
    if (!['email', 'phone'].includes(channel)) throw bad('Canal inválido.');
    if (req.user[`${channel}_verified`]) throw bad('Já verificado.');
    const recent = db.prepare(
      'SELECT COUNT(*) c FROM verification_codes WHERE user_id=? AND channel=? AND expires_at > ?')
      .get(req.user.id, channel, now() + 10 * 60_000 - HOUR).c;
    if (recent >= 5) throw new HttpError(429, 'Muitos códigos pedidos. Tente mais tarde.');
    db.prepare('UPDATE verification_codes SET used=1 WHERE user_id=? AND channel=?').run(req.user.id, channel);
    const code = sixDigitCode();
    db.prepare('INSERT INTO verification_codes (user_id,channel,code_hash,expires_at) VALUES (?,?,?,?)')
      .run(req.user.id, channel, sha256(`${req.user.id}:${channel}:${code}`), now() + 10 * 60_000);
    deliver(channel, channel === 'email' ? req.user.email : req.user.phone, code);
    res.json({ sent: true, ...(echoCodes ? { devCode: code } : {}) });
  });

  app.post('/api/verify/confirm', requireAuth, (req, res) => {
    const { channel, code } = req.body ?? {};
    if (!['email', 'phone'].includes(channel) || typeof code !== 'string') throw bad('Dados inválidos.');
    const row = db.prepare(
      `SELECT * FROM verification_codes WHERE user_id=? AND channel=? AND used=0 AND expires_at > ?
       ORDER BY id DESC LIMIT 1`).get(req.user.id, channel, now());
    if (!row) throw bad('Código expirado. Peça um novo.');
    if (row.attempts >= 5) throw new HttpError(429, 'Tentativas demais. Peça um novo código.');
    db.prepare('UPDATE verification_codes SET attempts=attempts+1 WHERE id=?').run(row.id);
    if (!safeEqual(sha256(`${req.user.id}:${channel}:${code.trim()}`), row.code_hash)) throw bad('Código incorreto.');
    db.prepare('UPDATE verification_codes SET used=1 WHERE id=?').run(row.id);
    db.prepare(`UPDATE users SET ${channel}_verified=1 WHERE id=?`).run(req.user.id);
    audit(req.user.id, `verified_${channel}`);
    res.json({ verified: true });
  });

  // ================= UPLOAD SEGURO =================
  // Aceita só JPG/PNG/WebP/PDF de até 5 MB; confere os bytes iniciais (não confia na extensão);
  // grava com nome aleatório fora da pasta pública. Só o dono e o admin conseguem ler.
  const MAGIC = {
    'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
    'application/pdf': (b) => b.subarray(0, 5).toString() === '%PDF-',
  };
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
  const uploadLimiter = limiter({ windowMs: 60 * 60_000, limit: 30 });
  app.post('/api/uploads', requireAuth, uploadLimiter,
    express.raw({ type: Object.keys(MAGIC), limit: '5mb' }), (req, res) => {
      const mime = req.get('content-type')?.split(';')[0].trim();
      if (!MAGIC[mime]) throw new HttpError(415, 'Envie JPG, PNG, WebP ou PDF.');
      const kind = req.query.kind ?? 'private';
      if (!['private', 'avatar', 'portfolio', 'review', 'request'].includes(kind)) throw bad('Tipo de upload inválido.');
      if (kind !== 'private' && mime === 'application/pdf') throw bad('Fotos públicas precisam ser JPG, PNG ou WebP.');
      let buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 16) throw bad('Arquivo vazio.');
      if (!MAGIC[mime](buf)) throw bad('O conteúdo do arquivo não corresponde ao tipo informado.');
      if (kind !== 'private') buf = stripMetadata(mime, buf); // tira localização GPS e outros metadados
      const fileName = `${crypto.randomBytes(16).toString('hex')}.${EXT[mime]}`;
      fs.writeFileSync(path.join(uploadDir, fileName), buf, { mode: 0o600 });
      const r = db.prepare('INSERT INTO uploads (user_id,mime,file_name,size,kind,created_at) VALUES (?,?,?,?,?,?)')
        .run(req.user.id, mime, fileName, buf.length, kind, now());
      res.status(201).json({ uploadId: Number(r.lastInsertRowid) });
    });

  // ---- fotos públicas (perfil, portfólio, resultado de avaliação) ----
  const ownUpload = (id, userId, kind) => {
    const up = db.prepare('SELECT * FROM uploads WHERE id=? AND user_id=? AND kind=?').get(intId(id), userId, kind);
    if (!up) throw bad('Foto não encontrada. Envie de novo.');
    return up;
  };
  const removeUploadFile = (up) => {
    try { fs.unlinkSync(path.join(uploadDir, up.file_name)); } catch { /* já apagado */ }
    db.prepare('DELETE FROM uploads WHERE id=?').run(up.id);
  };

  app.get('/api/photos/:id', (req, res) => {
    const up = db.prepare("SELECT * FROM uploads WHERE id=? AND kind IN ('avatar','portfolio','review')").get(intId(req.params.id));
    if (!up) throw notFound();
    const owner = db.prepare('SELECT suspended FROM users WHERE id=?').get(up.user_id);
    if (!owner || owner.suspended) throw notFound();
    res.set({
      'Content-Type': up.mime,
      'Cache-Control': 'public, max-age=86400',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.send(fs.readFileSync(path.join(uploadDir, up.file_name)));
  });

  app.post('/api/me/avatar', requireAuth, (req, res) => {
    const up = ownUpload(req.body?.uploadId, req.user.id, 'avatar');
    const old = req.user.avatar_upload_id && db.prepare('SELECT * FROM uploads WHERE id=?').get(req.user.avatar_upload_id);
    db.prepare('UPDATE users SET avatar_upload_id=? WHERE id=?').run(up.id, req.user.id);
    if (old) removeUploadFile(old);
    res.json({ avatarId: up.id });
  });

  app.post('/api/portfolio', requireAuth, requireRole('pro'), (req, res) => {
    const up = ownUpload(req.body?.uploadId, req.user.id, 'portfolio');
    const n = db.prepare('SELECT COUNT(*) c FROM pro_photos WHERE user_id=?').get(req.user.id).c;
    if (n >= 12) { removeUploadFile(up); throw bad('Você pode ter até 12 fotos no portfólio.'); }
    const r = db.prepare('INSERT INTO pro_photos (user_id,upload_id,created_at) VALUES (?,?,?)').run(req.user.id, up.id, now());
    res.status(201).json({ portfolioId: Number(r.lastInsertRowid), photoId: up.id });
  });

  app.delete('/api/portfolio/:id', requireAuth, requireRole('pro'), (req, res) => {
    const row = db.prepare('SELECT * FROM pro_photos WHERE id=? AND user_id=?').get(intId(req.params.id), req.user.id);
    if (!row) throw notFound();
    const up = db.prepare('SELECT * FROM uploads WHERE id=?').get(row.upload_id);
    db.prepare('DELETE FROM pro_photos WHERE id=?').run(row.id);
    if (up) removeUploadFile(up);
    res.json({ ok: true });
  });

  // portfólio do profissional + fotos de resultado enviadas por clientes nas avaliações
  app.get('/api/professionals/:id/photos', (req, res) => {
    const id = intId(req.params.id);
    const owner = db.prepare('SELECT suspended FROM users WHERE id=?').get(id);
    if (!owner || owner.suspended) return res.json({ photos: [] });
    const own = db.prepare('SELECT id, upload_id FROM pro_photos WHERE user_id=? ORDER BY id DESC').all(id)
      .map((r) => ({ photoId: r.upload_id, portfolioId: r.id, kind: 'portfolio' }));
    const fromReviews = db.prepare(
      'SELECT photo_upload_id FROM reviews WHERE pro_id=? AND photo_upload_id IS NOT NULL ORDER BY id DESC LIMIT 12')
      .all(id).map((r) => ({ photoId: r.photo_upload_id, kind: 'review' }));
    res.json({ photos: [...own, ...fromReviews] });
  });

  // ================= VERIFICAÇÃO DE IDENTIDADE (profissional) =================
  app.post('/api/identity', requireAuth, requireRole('pro'), (req, res) => {
    const docType = req.body?.docType;
    if (!['rg', 'cnh'].includes(docType)) throw bad('Documento deve ser rg ou cnh.');
    const own = (v) => {
      const up = db.prepare('SELECT id FROM uploads WHERE id=? AND user_id=?').get(intId(v), req.user.id);
      if (!up) throw bad('Arquivo não encontrado. Envie o documento e a selfie novamente.');
      return String(up.id);
    };
    const documentRef = own(req.body?.documentUploadId);
    const selfieRef = own(req.body?.selfieUploadId);
    if (req.user.identity_status === 'approved') throw bad('Identidade já verificada.');
    db.prepare(`INSERT INTO identity_submissions (user_id,doc_type,document_ref,selfie_ref,created_at)
                VALUES (?,?,?,?,?)`).run(req.user.id, docType, documentRef, selfieRef, now());
    db.prepare("UPDATE users SET identity_status='pending' WHERE id=?").run(req.user.id);
    audit(req.user.id, 'identity_submitted', docType);
    res.status(201).json({ status: 'pending' });
  });

  // ================= PROFISSIONAIS =================
  app.get('/api/professionals', optionalAuth, (req, res) => {
    const { category = '', city = '', q = '' } = req.query;
    const rows = db.prepare(
      `SELECT u.id, u.name, u.email, u.avatar_upload_id, u.identity_status, u.background_status, u.phone_verified, p.category, p.specialties, p.city, p.state, p.neighborhood, p.bio,
              (SELECT ROUND(AVG(rating),2) FROM reviews r WHERE r.pro_id=u.id) AS rating,
              (SELECT COUNT(*) FROM reviews r WHERE r.pro_id=u.id) AS review_count
       FROM users u JOIN pro_profiles p ON p.user_id=u.id
       WHERE u.role='pro' AND u.suspended=0 AND u.email_verified=1
         AND (? = '' OR EXISTS (SELECT 1 FROM pro_categories pc WHERE pc.user_id=u.id AND pc.category = ?))
         AND (? = '' OR LOWER(p.city) = LOWER(?))
         AND (? = '' OR LOWER(p.specialties || ' ' || p.category || ' ' || u.name) LIKE '%' || LOWER(?) || '%')
       ORDER BY (u.identity_status='approved') DESC, rating DESC, review_count DESC
       LIMIT 500`).all(String(category), String(category), String(city), String(city), String(q), String(q));
    const me = req.user?.id;
    res.json({
      professionals: rows.filter((r) => !me || !isBlocked(me, r.id)).map((r) => ({
        id: r.id, name: r.name, category: r.category, specialties: r.specialties,
        city: r.city, state: r.state, neighborhood: r.neighborhood, bio: r.bio,
        rating: r.rating, reviewCount: r.review_count,
        identityVerified: r.identity_status === 'approved', backgroundVerified: r.background_status === 'approved', phoneVerified: !!r.phone_verified,
        avatarId: r.avatar_upload_id ?? null,
        demo: r.email.endsWith('@demo.servicocerto.invalid'),
      })),
    });
  });

  // ================= CONVERSAS =================
  const loadConversation = (id, userId) => {
    const c = db.prepare('SELECT * FROM conversations WHERE id=?').get(id);
    if (!c || (c.client_id !== userId && c.pro_id !== userId)) throw notFound('Conversa não encontrada.');
    return c;
  };

  app.post('/api/conversations', requireAuth, requireRole('client'), (req, res) => {
    const proId = intId(req.body?.proId);
    const pro = db.prepare("SELECT * FROM users WHERE id=? AND role='pro' AND suspended=0").get(proId);
    if (!pro) throw notFound('Profissional não encontrado.');
    if (isBlocked(req.user.id, proId)) throw forbidden('Não é possível conversar com este usuário.');
    db.prepare('INSERT OR IGNORE INTO conversations (client_id,pro_id,created_at) VALUES (?,?,?)')
      .run(req.user.id, proId, now());
    const c = db.prepare('SELECT * FROM conversations WHERE client_id=? AND pro_id=?').get(req.user.id, proId);
    res.status(201).json({ conversationId: c.id });
  });

  app.get('/api/conversations', requireAuth, (req, res) => {
    const rows = db.prepare(
      `SELECT c.id, c.client_id, c.pro_id, uc.name AS client_name, up.name AS pro_name, uc.avatar_upload_id AS client_av, up.avatar_upload_id AS pro_av,
        (SELECT body FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
        (SELECT created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
        (SELECT sender_id FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_sender
       FROM conversations c JOIN users uc ON uc.id=c.client_id JOIN users up ON up.id=c.pro_id
       WHERE c.client_id=? OR c.pro_id=? ORDER BY COALESCE(last_at, c.created_at) DESC`)
      .all(req.user.id, req.user.id);
    res.json({
      conversations: rows.map((r) => {
        const otherId = r.client_id === req.user.id ? r.pro_id : r.client_id;
        return {
          id: r.id, otherId, otherName: r.client_id === req.user.id ? r.pro_name : r.client_name,
          otherAvatarId: (r.client_id === req.user.id ? r.pro_av : r.client_av) ?? null,
          lastMessage: r.last_message, lastAt: r.last_at, lastMine: r.last_sender === req.user.id, blocked: isBlocked(req.user.id, otherId),
        };
      }),
    });
  });

  app.get('/api/conversations/:id', requireAuth, (req, res) => {
    const c = loadConversation(intId(req.params.id), req.user.id);
    const otherId = c.client_id === req.user.id ? c.pro_id : c.client_id;
    const o = db.prepare('SELECT id,name,role,identity_status,suspended,avatar_upload_id FROM users WHERE id=?').get(otherId);
    const ap = db.prepare(
      "SELECT * FROM appointments WHERE conversation_id=? AND status!='cancelled' ORDER BY id DESC LIMIT 1").get(c.id);
    res.json({
      id: c.id,
      other: { id: o.id, name: o.name, role: o.role, identityVerified: o.identity_status === 'approved', avatarId: o.avatar_upload_id ?? null },
      blocked: isBlocked(req.user.id, otherId),
      appointment: ap ? apptView({ ...ap, client_id: c.client_id, pro_id: c.pro_id }) : null,
    });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
    const c = loadConversation(intId(req.params.id), req.user.id);
    const msgs = db.prepare(
      'SELECT id, sender_id, body, flagged, created_at FROM messages WHERE conversation_id=? ORDER BY id').all(c.id);
    res.json({
      messages: msgs.map((m) => ({
        id: m.id, mine: m.sender_id === req.user.id, body: m.body, flagged: !!m.flagged, at: m.created_at,
      })),
    });
  });

  app.post('/api/conversations/:id/messages', requireAuth, (req, res) => {
    const c = loadConversation(intId(req.params.id), req.user.id);
    const otherId = c.client_id === req.user.id ? c.pro_id : c.client_id;
    if (isBlocked(req.user.id, otherId)) throw forbidden('Não é possível enviar mensagens para este usuário.');
    const body = str(req.body?.body, 2000, 'mensagem');
    const flagged = looksOffPlatform(body) ? 1 : 0;
    const r = db.prepare('INSERT INTO messages (conversation_id,sender_id,body,flagged,created_at) VALUES (?,?,?,?,?)')
      .run(c.id, req.user.id, body, flagged, now());
    res.status(201).json({
      id: Number(r.lastInsertRowid),
      ...(flagged ? { warning: 'Para sua segurança, combine e pague pela plataforma. Pagamentos por fora não têm proteção.' } : {}),
    });
  });

  // ================= AGENDAMENTO + PAGAMENTO COM RETENÇÃO =================
  const loadAppointment = (id, userId) => {
    const a = db.prepare(
      `SELECT a.*, c.client_id, c.pro_id FROM appointments a JOIN conversations c ON c.id=a.conversation_id
       WHERE a.id=?`).get(id);
    if (!a || (a.client_id !== userId && a.pro_id !== userId)) throw notFound('Agendamento não encontrado.');
    return a;
  };
  const apptView = (a) => {
    const p = db.prepare('SELECT status, amount_cents, fee_cents FROM payments WHERE appointment_id=?').get(a.id);
    const reviewed = !!db.prepare('SELECT 1 FROM reviews WHERE appointment_id=?').get(a.id);
    return {
      id: a.id, conversationId: a.conversation_id, startsAt: a.starts_at, priceCents: a.price_cents,
      status: a.status, createdBy: a.created_by, proId: a.pro_id, clientId: a.client_id, reviewed,
      payment: p ? { status: p.status, amountCents: p.amount_cents, feeCents: p.fee_cents } : null,
    };
  };

  app.post('/api/appointments', requireAuth, (req, res) => {
    const c = loadConversation(intId(req.body?.conversationId), req.user.id);
    const otherId = c.client_id === req.user.id ? c.pro_id : c.client_id;
    if (isBlocked(req.user.id, otherId)) throw forbidden('Não é possível agendar com este usuário.');
    const startsAt = Date.parse(req.body?.startsAt);
    if (!Number.isFinite(startsAt) || startsAt < now()) throw bad('Escolha uma data e hora futuras.');
    const price = Number(req.body?.priceCents);
    if (!Number.isInteger(price) || price < 1000 || price > 100_000_00) throw bad('Valor inválido.');
    const r = db.prepare(
      'INSERT INTO appointments (conversation_id,starts_at,price_cents,created_by,created_at) VALUES (?,?,?,?,?)')
      .run(c.id, startsAt, price, req.user.id, now());
    res.status(201).json({ appointment: apptView(loadAppointment(Number(r.lastInsertRowid), req.user.id)) });
  });

  app.get('/api/appointments', requireAuth, (req, res) => {
    const rows = db.prepare(
      `SELECT a.*, c.client_id, c.pro_id, uc.name AS client_name, up.name AS pro_name
       FROM appointments a JOIN conversations c ON c.id=a.conversation_id
       JOIN users uc ON uc.id=c.client_id JOIN users up ON up.id=c.pro_id
       WHERE c.client_id=? OR c.pro_id=? ORDER BY a.starts_at DESC LIMIT 100`).all(req.user.id, req.user.id);
    res.json({
      appointments: rows.map((r) => ({
        ...apptView(r), otherName: r.client_id === req.user.id ? r.pro_name : r.client_name,
      })),
    });
  });

  app.get('/api/appointments/:id', requireAuth, (req, res) => {
    res.json({ appointment: apptView(loadAppointment(intId(req.params.id), req.user.id)) });
  });

  app.post('/api/appointments/:id/confirm', requireAuth, (req, res) => {
    const a = loadAppointment(intId(req.params.id), req.user.id);
    if (a.status !== 'proposed') throw bad('Este agendamento não está aguardando confirmação.');
    if (a.created_by === req.user.id) throw forbidden('A outra parte precisa confirmar.');
    db.prepare("UPDATE appointments SET status='confirmed' WHERE id=?").run(a.id);
    res.json({ appointment: apptView({ ...a, status: 'confirmed' }) });
  });

  // O cliente paga; o dinheiro fica RETIDO pela plataforma até a conclusão.
  // (Simulado: em produção, integrar um gateway com split, ex.: Pagar.me, Stripe Connect, Mercado Pago.)
  app.post('/api/appointments/:id/pay', requireAuth, requireRole('client'), (req, res) => {
    const a = loadAppointment(intId(req.params.id), req.user.id);
    if (a.status !== 'confirmed') throw bad('Só é possível pagar um agendamento confirmado.');
    if (!req.user.email_verified) throw forbidden('Verifique seu e-mail antes de pagar.');
    if (db.prepare('SELECT 1 FROM payments WHERE appointment_id=?').get(a.id)) throw bad('Pagamento já realizado.');
    db.prepare('INSERT INTO payments (appointment_id,amount_cents,fee_cents,status,created_at) VALUES (?,?,?,?,?)')
      .run(a.id, a.price_cents, Math.round(a.price_cents * PLATFORM_FEE), 'held', now());
    audit(req.user.id, 'payment_held', String(a.id));
    res.status(201).json({ appointment: apptView(a) });
  });

  app.post('/api/appointments/:id/complete', requireAuth, requireRole('client'), (req, res) => {
    const a = loadAppointment(intId(req.params.id), req.user.id);
    const p = db.prepare('SELECT * FROM payments WHERE appointment_id=?').get(a.id);
    if (a.status !== 'confirmed' || !p || p.status !== 'held') throw bad('Não há pagamento retido para liberar.');
    if (a.starts_at > now()) throw bad('O serviço ainda não aconteceu.');
    db.exec('BEGIN');
    try {
      db.prepare("UPDATE appointments SET status='completed' WHERE id=?").run(a.id);
      db.prepare("UPDATE payments SET status='released', settled_at=? WHERE id=?").run(now(), p.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(req.user.id, 'payment_released', String(a.id));
    res.json({ appointment: apptView({ ...a, status: 'completed' }) });
  });

  app.post('/api/appointments/:id/dispute', requireAuth, requireRole('client'), (req, res) => {
    const a = loadAppointment(intId(req.params.id), req.user.id);
    const p = db.prepare('SELECT * FROM payments WHERE appointment_id=?').get(a.id);
    if (a.status !== 'confirmed' || !p || p.status !== 'held') throw bad('Só dá para abrir disputa com pagamento retido.');
    db.prepare("UPDATE appointments SET status='disputed' WHERE id=?").run(a.id);
    audit(req.user.id, 'dispute_opened', String(a.id));
    res.json({ appointment: apptView({ ...a, status: 'disputed' }) });
  });

  app.post('/api/appointments/:id/cancel', requireAuth, (req, res) => {
    const a = loadAppointment(intId(req.params.id), req.user.id);
    if (!['proposed', 'confirmed'].includes(a.status)) throw bad('Este agendamento não pode ser cancelado.');
    db.exec('BEGIN');
    try {
      db.prepare("UPDATE appointments SET status='cancelled' WHERE id=?").run(a.id);
      db.prepare("UPDATE payments SET status='refunded', settled_at=? WHERE appointment_id=? AND status='held'")
        .run(now(), a.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    res.json({ appointment: apptView({ ...a, status: 'cancelled' }) });
  });

  // ================= AVALIAÇÕES (só de serviço concluído) =================
  app.post('/api/reviews', requireAuth, requireRole('client'), (req, res) => {
    const a = loadAppointment(intId(req.body?.appointmentId), req.user.id);
    if (a.status !== 'completed') throw forbidden('Só é possível avaliar serviços concluídos.');
    let criteria = '';
    let rating = Number(req.body?.rating);
    if (req.body?.criteria && typeof req.body.criteria === 'object') {
      const keys = ['pontualidade', 'qualidade', 'custoBeneficio'];
      const vals = keys.map((k) => Number(req.body.criteria[k]));
      if (vals.some((v) => !Number.isInteger(v) || v < 1 || v > 5)) throw bad('Dê uma nota de 1 a 5 para cada critério.');
      criteria = JSON.stringify(Object.fromEntries(keys.map((k, i) => [k, vals[i]])));
      rating = Math.round(vals.reduce((x, y) => x + y, 0) / vals.length);
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad('A nota deve ser de 1 a 5.');
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 1000) : '';
    const photoId = req.body?.photoUploadId ? ownUpload(req.body.photoUploadId, req.user.id, 'review').id : null;
    try {
      db.prepare('INSERT INTO reviews (appointment_id,client_id,pro_id,rating,comment,criteria,photo_upload_id,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(a.id, a.client_id, a.pro_id, rating, comment, criteria, photoId, now());
    } catch { throw new HttpError(409, 'Este serviço já foi avaliado.'); }
    res.status(201).json({ ok: true });
  });

  app.get('/api/professionals/:id/reviews', (req, res) => {
    const rows = db.prepare(
      `SELECT r.rating, r.comment, r.created_at, u.name FROM reviews r JOIN users u ON u.id=r.client_id
       WHERE r.pro_id=? ORDER BY r.id DESC LIMIT 50`).all(intId(req.params.id));
    res.json({
      reviews: rows.map((r) => ({
        rating: r.rating, comment: r.comment, at: r.created_at,
        author: `${r.name.split(' ')[0]} ${r.name.split(' ').slice(-1)[0][0] ?? ''}.`, // "Maria S."
      })),
    });
  });

  // ================= PERFIL PÚBLICO =================
  app.get('/api/professionals/:id', optionalAuth, (req, res) => {
    const id = intId(req.params.id);
    const r = db.prepare(
      `SELECT u.id, u.name, u.email, u.avatar_upload_id, u.identity_status, u.background_status, u.created_at, p.category, p.specialties, p.city, p.state, p.neighborhood, p.bio,
              (SELECT ROUND(AVG(rating),2) FROM reviews x WHERE x.pro_id=u.id) AS rating,
              (SELECT COUNT(*) FROM reviews x WHERE x.pro_id=u.id) AS review_count,
              (SELECT COUNT(*) FROM appointments a JOIN conversations cv ON cv.id=a.conversation_id WHERE cv.pro_id=u.id AND a.status='completed') AS done
       FROM users u JOIN pro_profiles p ON p.user_id=u.id
       WHERE u.id=? AND u.role='pro' AND u.suspended=0 AND u.email_verified=1`).get(id);
    if (!r || (req.user && isBlocked(req.user.id, id))) throw notFound('Profissional não encontrado.');
    const cats = db.prepare('SELECT category FROM pro_categories WHERE user_id=?').all(id).map((c) => c.category);
    res.json({ professional: {
      id: r.id, name: r.name, categories: cats, category: r.category, specialties: r.specialties, bio: r.bio,
      city: r.city, state: r.state, neighborhood: r.neighborhood, rating: r.rating, reviewCount: r.review_count,
      completedServices: r.done, memberSince: r.created_at, avatarId: r.avatar_upload_id ?? null,
      identityVerified: r.identity_status === 'approved', backgroundVerified: r.background_status === 'approved', demo: r.email.endsWith('@demo.servicocerto.invalid'),
      favorite: req.user?.role === 'client' ? !!db.prepare('SELECT 1 FROM favorites WHERE client_id=? AND pro_id=?').get(req.user.id, id) : false,
    } });
  });

  // ================= FAVORITOS =================
  app.get('/api/favorites', requireAuth, requireRole('client'), (req, res) => {
    const rows = db.prepare(
      `SELECT u.id, u.name, u.avatar_upload_id, p.category, p.city, p.neighborhood,
              (SELECT ROUND(AVG(rating),2) FROM reviews x WHERE x.pro_id=u.id) AS rating
       FROM favorites f JOIN users u ON u.id=f.pro_id JOIN pro_profiles p ON p.user_id=u.id
       WHERE f.client_id=? AND u.suspended=0 ORDER BY f.created_at DESC`).all(req.user.id);
    res.json({ favorites: rows.filter((r) => !isBlocked(req.user.id, r.id)).map((r) => ({
      id: r.id, name: r.name, category: r.category, city: r.city, neighborhood: r.neighborhood, rating: r.rating, avatarId: r.avatar_upload_id ?? null })) });
  });
  app.post('/api/favorites/:proId', requireAuth, requireRole('client'), (req, res) => {
    const proId = intId(req.params.proId);
    if (!db.prepare("SELECT 1 FROM users WHERE id=? AND role='pro' AND suspended=0").get(proId)) throw notFound('Profissional não encontrado.');
    db.prepare('INSERT OR IGNORE INTO favorites (client_id,pro_id,created_at) VALUES (?,?,?)').run(req.user.id, proId, now());
    res.status(201).json({ favorite: true });
  });
  app.delete('/api/favorites/:proId', requireAuth, requireRole('client'), (req, res) => {
    db.prepare('DELETE FROM favorites WHERE client_id=? AND pro_id=?').run(req.user.id, intId(req.params.proId));
    res.json({ favorite: false });
  });

  // ================= PEDIDOS DE ORÇAMENTO =================
  const requestLimiter = limiter({ windowMs: 60 * 60_000, limit: 10 });
  const REQUEST_TTL = 14 * 24 * 3600 * 1000;
  app.post('/api/requests', requireAuth, requireRole('client'), requestLimiter, (req, res) => {
    const category = str(req.body?.category, 80, 'categoria');
    const description = str(req.body?.description, 1000, 'descrição');
    if (description.length < 15) throw bad('Descreva melhor o que você precisa (pelo menos 15 caracteres).');
    if (!req.user.email_verified) throw forbidden('Confirme seu e-mail para pedir orçamentos.');
    let photoId = null;
    if (req.body?.photoUploadId != null) photoId = ownUpload(req.body.photoUploadId, req.user.id, 'request').id;
    const city = String(req.body?.city ?? '').trim().slice(0, 80);
    const neighborhood = String(req.body?.neighborhood ?? '').trim().slice(0, 80);
    const open = db.prepare("SELECT COUNT(*) c FROM quote_requests WHERE client_id=? AND status='open'").get(req.user.id).c;
    if (open >= 5) throw bad('Você já tem 5 pedidos abertos. Feche algum antes de criar outro.');
    const r = db.prepare('INSERT INTO quote_requests (client_id,category,description,city,neighborhood,photo_upload_id,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(req.user.id, category, description, city, neighborhood, photoId, now());
    audit(req.user.id, 'quote_request', category);
    res.status(201).json({ requestId: Number(r.lastInsertRowid) });
  });
  app.get('/api/requests/mine', requireAuth, requireRole('client'), (req, res) => {
    const rows = db.prepare(
      `SELECT q.*, (SELECT COUNT(*) FROM quote_responses r WHERE r.request_id=q.id) AS responses
       FROM quote_requests q WHERE q.client_id=? ORDER BY q.id DESC LIMIT 50`).all(req.user.id);
    res.json({ requests: rows.map((q) => ({
      id: q.id, category: q.category, description: q.description, city: q.city, neighborhood: q.neighborhood,
      status: q.status === 'open' && now() - q.created_at > REQUEST_TTL ? 'expired' : q.status, responses: q.responses, hasPhoto: !!q.photo_upload_id, at: q.created_at })) });
  });
  app.get('/api/requests/:id/photo', requireAuth, (req, res) => {
    const q = db.prepare('SELECT * FROM quote_requests WHERE id=? AND photo_upload_id IS NOT NULL').get(intId(req.params.id));
    if (!q) throw notFound();
    const isOwner = q.client_id === req.user.id;
    const isPro = req.user.role === 'pro' && q.status === 'open'
      && !!db.prepare('SELECT 1 FROM pro_categories WHERE user_id=? AND category=?').get(req.user.id, q.category)
      && !isBlocked(req.user.id, q.client_id);
    if (!isOwner && !isPro) throw notFound();
    const up = db.prepare('SELECT * FROM uploads WHERE id=?').get(q.photo_upload_id);
    if (!up) throw notFound();
    res.set({ 'Content-Type': up.mime, 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin' });
    res.send(fs.readFileSync(path.join(uploadDir, up.file_name)));
  });
  app.post('/api/requests/:id/close', requireAuth, requireRole('client'), (req, res) => {
    const r = db.prepare("UPDATE quote_requests SET status='closed' WHERE id=? AND client_id=?").run(intId(req.params.id), req.user.id);
    if (!r.changes) throw notFound('Pedido não encontrado.');
    res.json({ closed: true });
  });
  app.get('/api/requests/open', requireAuth, requireRole('pro'), (req, res) => {
    const prof = db.prepare('SELECT city FROM pro_profiles WHERE user_id=?').get(req.user.id);
    const rows = db.prepare(
      `SELECT q.id, q.client_id, q.category, q.description, q.city, q.neighborhood, q.created_at, q.photo_upload_id, u.name,
              EXISTS(SELECT 1 FROM quote_responses r WHERE r.request_id=q.id AND r.pro_id=?) AS answered
       FROM quote_requests q JOIN users u ON u.id=q.client_id
       WHERE q.status='open' AND q.created_at > ? AND u.suspended=0
         AND q.category IN (SELECT category FROM pro_categories WHERE user_id=?)
       ORDER BY q.id DESC LIMIT 60`).all(req.user.id, now() - REQUEST_TTL, req.user.id);
    const mine = String(prof?.city ?? '').toLowerCase();
    const list = rows.filter((q) => !isBlocked(req.user.id, q.client_id)).map((q) => ({
      id: q.id, category: q.category, description: q.description, city: q.city, neighborhood: q.neighborhood,
      client: q.name.split(' ')[0], at: q.created_at, answered: !!q.answered, hasPhoto: !!q.photo_upload_id,
      sameCity: !!mine && q.city.toLowerCase() === mine }));
    list.sort((a, b) => Number(b.sameCity) - Number(a.sameCity));
    res.json({ requests: list });
  });
  app.post('/api/requests/:id/respond', requireAuth, requireRole('pro'), requestLimiter, (req, res) => {
    const id = intId(req.params.id);
    const message = str(req.body?.message, 500, 'mensagem');
    if (message.length < 5) throw bad('Escreva uma mensagem curta para o cliente.');
    const price = req.body?.price == null || req.body.price === '' ? null : Number(req.body.price);
    if (price !== null && (!Number.isFinite(price) || price <= 0 || price > 1_000_000)) throw bad('Valor inválido.');
    if (!req.user.email_verified) throw forbidden('Confirme seu e-mail para responder pedidos.');
    const q = db.prepare("SELECT * FROM quote_requests WHERE id=? AND status='open' AND created_at > ?").get(id, now() - REQUEST_TTL);
    if (!q) throw notFound('Pedido não encontrado ou já encerrado.');
    if (!db.prepare('SELECT 1 FROM pro_categories WHERE user_id=? AND category=?').get(req.user.id, q.category)) throw forbidden('Este pedido não é da sua área.');
    if (isBlocked(req.user.id, q.client_id)) throw forbidden('Não é possível responder este pedido.');
    if (db.prepare('SELECT 1 FROM quote_responses WHERE request_id=? AND pro_id=?').get(id, req.user.id)) throw bad('Você já respondeu este pedido.');
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO quote_responses (request_id,pro_id,created_at) VALUES (?,?,?)').run(id, req.user.id, now());
      db.prepare('INSERT OR IGNORE INTO conversations (client_id,pro_id,created_at) VALUES (?,?,?)').run(q.client_id, req.user.id, now());
      const c = db.prepare('SELECT id FROM conversations WHERE client_id=? AND pro_id=?').get(q.client_id, req.user.id);
      const body = `📋 Proposta para seu pedido de ${q.category}: ${message}` + (price !== null ? ` — Valor sugerido: R$ ${price.toFixed(2).replace('.', ',')}` : '');
      db.prepare('INSERT INTO messages (conversation_id,sender_id,body,flagged,created_at) VALUES (?,?,?,?,?)')
        .run(c.id, req.user.id, body, looksOffPlatform(message) ? 1 : 0, now());
      db.exec('COMMIT');
      audit(req.user.id, 'quote_response', String(id));
      res.status(201).json({ conversationId: c.id });
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  });

  // ================= DISPONIBILIDADE DO PROFISSIONAL =================
  app.get('/api/professionals/:id/availability', (req, res) => {
    const rows = db.prepare('SELECT weekday, from_hour, to_hour FROM availability WHERE user_id=? ORDER BY weekday').all(intId(req.params.id));
    res.json({ days: rows.map((r) => ({ weekday: r.weekday, from: r.from_hour, to: r.to_hour })) });
  });
  app.put('/api/me/availability', requireAuth, requireRole('pro'), (req, res) => {
    const days = req.body?.days;
    if (!Array.isArray(days) || days.length > 7) throw bad('Disponibilidade inválida.');
    const seen = new Set();
    for (const d of days) {
      if (!Number.isInteger(d?.weekday) || d.weekday < 0 || d.weekday > 6 || seen.has(d.weekday)) throw bad('Dia da semana inválido.');
      if (!Number.isInteger(d.from) || !Number.isInteger(d.to) || d.from < 0 || d.to > 24 || d.from >= d.to) throw bad('Horário inválido.');
      seen.add(d.weekday);
    }
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM availability WHERE user_id=?').run(req.user.id);
      for (const d of days) db.prepare('INSERT INTO availability (user_id,weekday,from_hour,to_hour) VALUES (?,?,?,?)').run(req.user.id, d.weekday, d.from, d.to);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    res.json({ saved: true });
  });

  // ================= GANHOS DO PROFISSIONAL =================
  app.get('/api/me/earnings', requireAuth, requireRole('pro'), (req, res) => {
    const rows = db.prepare(
      `SELECT p.amount_cents, p.fee_cents, p.status, p.created_at, p.settled_at, a.id AS appt, uc.name AS client_name
       FROM payments p JOIN appointments a ON a.id=p.appointment_id JOIN conversations c ON c.id=a.conversation_id
       JOIN users uc ON uc.id=c.client_id WHERE c.pro_id=? ORDER BY p.id DESC LIMIT 200`).all(req.user.id);
    const net = (r) => r.amount_cents - r.fee_cents;
    const sum = (st) => rows.filter((r) => r.status === st).reduce((t, r) => t + net(r), 0);
    res.json({
      releasedCents: sum('released'), heldCents: sum('held'),
      completedCount: rows.filter((r) => r.status === 'released').length,
      feeCents: rows.filter((r) => r.status === 'released').reduce((t, r) => t + r.fee_cents, 0),
      items: rows.slice(0, 30).map((r) => ({ appointmentId: r.appt, client: r.client_name.split(' ')[0], netCents: net(r), status: r.status, at: r.settled_at ?? r.created_at })),
    });
  });

  // ================= ANTECEDENTES CRIMINAIS (profissional) =================
  app.post('/api/background', requireAuth, requireRole('pro'), (req, res) => {
    const up = db.prepare("SELECT id FROM uploads WHERE id=? AND user_id=? AND kind='private'").get(intId(req.body?.documentUploadId), req.user.id);
    if (!up) throw bad('Arquivo não encontrado. Envie a certidão novamente.');
    if (req.user.background_status === 'approved') throw bad('Antecedentes já verificados.');
    db.prepare('INSERT INTO background_submissions (user_id,document_ref,created_at) VALUES (?,?,?)').run(req.user.id, String(up.id), now());
    db.prepare("UPDATE users SET background_status='pending' WHERE id=?").run(req.user.id);
    audit(req.user.id, 'background_submitted');
    res.status(201).json({ status: 'pending' });
  });

  // ================= RECUPERAR SENHA =================
  const resetLimiter = limiter({ windowMs: 60 * 60_000, limit: 8 });
  app.post('/api/auth/forgot', resetLimiter, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    let devCode;
    if (isValidEmail(email)) {
      const users = db.prepare('SELECT * FROM users WHERE email_idx=? AND suspended=0').all(crypt.blindIndex(email));
      if (users.length) {
        const code = sixDigitCode();
        for (const u of users) {
          db.prepare('UPDATE password_resets SET used=1 WHERE user_id=?').run(u.id);
          db.prepare('INSERT INTO password_resets (user_id,code_hash,expires_at) VALUES (?,?,?)')
            .run(u.id, sha256(`reset:${u.id}:${code}`), now() + 15 * 60_000);
          audit(u.id, 'password_reset_requested');
        }
        devCode = code;
        sendMail({ to: users[0].email, subject: 'Recuperar senha do Serviço Certo',
          text: `Seu código para criar uma nova senha é ${code}. Ele vale por 15 minutos. Se não foi você, ignore este e-mail: sua senha continua a mesma.` });
      }
    }
    res.json({ sent: true, ...(echoCodes && devCode ? { devCode } : {}) }); // resposta igual exista a conta ou não
  });
  app.post('/api/auth/reset', resetLimiter, (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const problem = passwordProblem(req.body?.newPassword);
    if (problem) throw bad(problem);
    const INVALID = bad('Código inválido ou expirado.');
    if (!isValidEmail(email) || !code) throw INVALID;
    const users = db.prepare('SELECT * FROM users WHERE email_idx=? AND suspended=0').all(crypt.blindIndex(email));
    let ok = false;
    for (const u of users) {
      const row = db.prepare('SELECT * FROM password_resets WHERE user_id=? AND used=0 AND expires_at > ? ORDER BY id DESC LIMIT 1').get(u.id, now());
      if (!row || row.attempts >= 5) continue;
      db.prepare('UPDATE password_resets SET attempts=attempts+1 WHERE id=?').run(row.id);
      if (!safeEqual(sha256(`reset:${u.id}:${code}`), row.code_hash)) continue;
      db.prepare('UPDATE password_resets SET used=1 WHERE id=?').run(row.id);
      db.prepare('UPDATE users SET password_hash=?, failed_logins=0, locked_until=0 WHERE id=?').run(hashPassword(req.body.newPassword), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
      audit(u.id, 'password_reset_done');
      ok = true;
    }
    if (!ok) throw INVALID;
    res.json({ reset: true });
  });

  // ================= BLOQUEIO E DENÚNCIA =================
  app.post('/api/blocks', requireAuth, (req, res) => {
    const target = intId(req.body?.userId);
    if (target === req.user.id) throw bad('Você não pode bloquear a si mesmo.');
    if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(target)) throw notFound('Usuário não encontrado.');
    db.prepare('INSERT OR IGNORE INTO blocks (blocker_id,blocked_id,created_at) VALUES (?,?,?)')
      .run(req.user.id, target, now());
    res.status(201).json({ blocked: true });
  });

  app.delete('/api/blocks/:userId', requireAuth, (req, res) => {
    db.prepare('DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?').run(req.user.id, intId(req.params.userId));
    res.json({ blocked: false });
  });

  app.post('/api/reports', requireAuth, (req, res) => {
    const target = intId(req.body?.userId);
    const reason = req.body?.reason;
    if (!REPORT_REASONS.includes(reason)) throw bad(`Motivo inválido. Use: ${REPORT_REASONS.join(', ')}.`);
    if (target === req.user.id) throw bad('Você não pode denunciar a si mesmo.');
    if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(target)) throw notFound('Usuário não encontrado.');
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 1000) : '';
    db.prepare('INSERT INTO reports (reporter_id,reported_id,reason,details,created_at) VALUES (?,?,?,?,?)')
      .run(req.user.id, target, reason, details, now());
    // Suspensão automática preventiva até revisão humana: vários denunciantes DIFERENTES com motivo grave
    const n = db.prepare(
      `SELECT COUNT(DISTINCT reporter_id) c FROM reports
       WHERE reported_id=? AND status='open' AND reason IN (${SEVERE_REASONS.map(() => '?').join(',')})`)
      .get(target, ...SEVERE_REASONS).c;
    if (n >= AUTO_SUSPEND_AT) {
      db.prepare('UPDATE users SET suspended=1 WHERE id=?').run(target);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(target);
      audit(target, 'auto_suspended', `${n} denúncias graves`);
    }
    // Quem denuncia também fica protegido: bloqueio automático
    db.prepare('INSERT OR IGNORE INTO blocks (blocker_id,blocked_id,created_at) VALUES (?,?,?)')
      .run(req.user.id, target, now());
    res.status(201).json({ ok: true });
  });

  // ================= ADMIN (fila de moderação humana) =================
  app.get('/api/admin/reports', requireAdmin, (_req, res) => {
    res.json({ reports: db.prepare(
      `SELECT r.id, r.reason, r.details, r.status, r.created_at, r.reporter_id, r.reported_id, u.name AS reported_name, u.suspended
       FROM reports r JOIN users u ON u.id=r.reported_id WHERE r.status='open' ORDER BY r.id`).all() });
  });
  app.post('/api/admin/reports/:id/resolve', requireAdmin, (req, res) => {
    const status = req.body?.status;
    if (!['reviewed', 'dismissed'].includes(status)) throw bad('Status inválido.');
    const r = db.prepare('SELECT * FROM reports WHERE id=?').get(intId(req.params.id));
    if (!r) throw notFound();
    db.prepare('UPDATE reports SET status=? WHERE id=?').run(status, r.id);
    if (req.body?.suspend === true) db.prepare('UPDATE users SET suspended=1 WHERE id=?').run(r.reported_id);
    if (req.body?.suspend === false) db.prepare('UPDATE users SET suspended=0 WHERE id=?').run(r.reported_id);
    res.json({ ok: true });
  });
  app.get('/api/admin/uploads/:id', requireAdmin, (req, res) => {
    const up = db.prepare('SELECT * FROM uploads WHERE id=?').get(intId(req.params.id));
    if (!up) throw notFound();
    res.type(up.mime).set('Content-Disposition', 'attachment').send(fs.readFileSync(path.join(uploadDir, up.file_name)));
  });
  app.get('/api/admin/identity', requireAdmin, (_req, res) => {
    res.json({ submissions: db.prepare(
      `SELECT s.id, s.user_id, s.doc_type, s.document_ref, s.selfie_ref, u.name FROM identity_submissions s
       JOIN users u ON u.id=s.user_id WHERE s.status='pending' ORDER BY s.id`).all() });
  });
  app.post('/api/admin/identity/:id/decide', requireAdmin, (req, res) => {
    const s = db.prepare('SELECT * FROM identity_submissions WHERE id=?').get(intId(req.params.id));
    if (!s) throw notFound();
    const approve = req.body?.approve === true;
    db.prepare('UPDATE identity_submissions SET status=?, reviewed_at=? WHERE id=?')
      .run(approve ? 'approved' : 'rejected', now(), s.id);
    db.prepare('UPDATE users SET identity_status=? WHERE id=?').run(approve ? 'approved' : 'rejected', s.user_id);
    res.json({ ok: true });
  });
  app.get('/api/admin/background', requireAdmin, (_req, res) => {
    res.json({ submissions: db.prepare(
      `SELECT s.id, s.user_id, s.document_ref, u.name FROM background_submissions s
       JOIN users u ON u.id=s.user_id WHERE s.status='pending' ORDER BY s.id`).all() });
  });
  app.post('/api/admin/background/:id/decide', requireAdmin, (req, res) => {
    const s = db.prepare('SELECT * FROM background_submissions WHERE id=?').get(intId(req.params.id));
    if (!s) throw notFound();
    const approve = req.body?.approve === true;
    db.prepare('UPDATE background_submissions SET status=?, reviewed_at=? WHERE id=?').run(approve ? 'approved' : 'rejected', now(), s.id);
    db.prepare('UPDATE users SET background_status=? WHERE id=?').run(approve ? 'approved' : 'rejected', s.user_id);
    res.json({ ok: true });
  });
  app.get('/api/admin/disputes', requireAdmin, (_req, res) => {
    res.json({ disputes: db.prepare(
      `SELECT a.id, a.price_cents, a.starts_at, uc.name AS client_name, up.name AS pro_name
       FROM appointments a JOIN conversations c ON c.id=a.conversation_id
       JOIN users uc ON uc.id=c.client_id JOIN users up ON up.id=c.pro_id
       WHERE a.status='disputed' ORDER BY a.id`).all() });
  });
  app.post('/api/admin/payments/:appointmentId/settle', requireAdmin, (req, res) => {
    const action = req.body?.action;
    if (!['release', 'refund'].includes(action)) throw bad('Ação inválida.');
    const id = intId(req.params.appointmentId);
    const a = db.prepare('SELECT * FROM appointments WHERE id=?').get(id);
    const p = db.prepare('SELECT * FROM payments WHERE appointment_id=?').get(id);
    if (!a || !p || a.status !== 'disputed' || p.status !== 'held') throw bad('Não há disputa aberta neste agendamento.');
    db.prepare('UPDATE payments SET status=?, settled_at=? WHERE id=?')
      .run(action === 'release' ? 'released' : 'refunded', now(), p.id);
    db.prepare('UPDATE appointments SET status=? WHERE id=?').run(action === 'release' ? 'completed' : 'cancelled', id);
    res.json({ ok: true });
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // ----- site (arquivos estáticos) -----
  if (siteDir) app.use(express.static(siteDir, { index: 'index.html', maxAge: isProd ? '1h' : 0 }));

  // ----- erros -----
  app.use('/api', (_req, _res, next) => next(notFound('Rota não encontrada.')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Requisição muito grande.' });
    console.error(err); // detalhes só no log do servidor
    res.status(500).json({ error: 'Erro interno.' });
  });

  return app;
}
