import crypto from 'node:crypto';

// ---------- Senhas (scrypt, nativo do Node; sem texto puro) ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

const DUMMY = hashPassword('dummy-password-for-timing');

export function verifyPassword(password, stored) {
  const target = stored && stored.startsWith('scrypt$') ? stored : DUMMY;
  const [, saltB64, hashB64] = target.split('$');
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(hashB64, 'base64');
  const got = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  const ok = crypto.timingSafeEqual(got, expected);
  return ok && target === stored;
}

// ---------- Dados sensíveis (CPF) ----------
// Aceita 64 caracteres hexadecimais OU qualquer segredo longo (mín. 32 caracteres, ex.: gerado pela hospedagem).
export function makeCrypto(secret) {
  const text = String(secret ?? '');
  let key;
  if (/^[0-9a-fA-F]{64}$/.test(text)) key = Buffer.from(text, 'hex');
  else if (text.length >= 32) key = crypto.createHash('sha256').update(text).digest();
  else throw new Error('DATA_KEY precisa ter pelo menos 32 caracteres (ou 64 hexadecimais).');
  return {
    // criptografa (AES-256-GCM) para guardar no banco
    encrypt(plain) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
    },
    decrypt(blob) {
      const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
    },
    // hash determinístico só para detectar CPF/e-mail duplicado sem expor o valor
    blindIndex(value) {
      return crypto.createHmac('sha256', key).update(String(value)).digest('hex');
    },
  };
}

// ---------- Tokens ----------
export function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}
export function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}
export function sixDigitCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}
export function safeEqual(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

// ---------- Máscaras (nunca expor CPF completo) ----------
export function maskCPF(cpf) {
  const d = String(cpf).replace(/\D/g, '');
  return `***.***.${d.slice(6, 9)}-${d.slice(9)}`;
}
