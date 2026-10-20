// Validações feitas NO SERVIDOR (o navegador pode ser burlado).

export function onlyDigits(s) {
  return String(s ?? '').replace(/\D/g, '');
}

export function isValidCPF(raw) {
  const cpf = onlyDigits(raw);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

// birthDate no formato AAAA-MM-DD
export function ageFrom(birthDate, today = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate ?? ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  let age = today.getUTCFullYear() - y;
  const had = today.getUTCMonth() > mo - 1 || (today.getUTCMonth() === mo - 1 && today.getUTCDate() >= d);
  if (!had) age--;
  return age;
}

export function isAdult(birthDate, today = new Date()) {
  const a = ageFrom(birthDate, today);
  return a !== null && a >= 18 && a <= 120;
}

export function isValidEmail(e) {
  return typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

export function isValidPhone(p) {
  const d = onlyDigits(p);
  return d.length === 10 || d.length === 11;
}

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (pw.length > 128) return 'Senha muito longa.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'A senha precisa ter letras e números.';
  return null;
}

// Detecta tentativa de levar a conversa para fora da plataforma (telefone, whatsapp, e-mail).
export function looksOffPlatform(text) {
  const t = String(text ?? '');
  const digits = t.replace(/[^\d]/g, '');
  return /\d{4,5}[\s.-]?\d{4}/.test(t) && digits.length >= 8
    || /whats|zap|telegram|@\w+\.\w+|pix fora|por fora/i.test(t);
}
