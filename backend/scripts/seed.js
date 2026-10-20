// Cria os profissionais DE EXEMPLO do catálogo do site (marcados como demonstração).
// Uso: DATA_KEY=... node scripts/seed.js
// Opcional (só desenvolvimento): SEED_DEMO_PASSWORD=algumaSenha123 cria um login de teste (antonio.souza@demo.servicocerto.invalid).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { makeCrypto, hashPassword } from '../src/security.js';

export const DEMO_DOMAIN = 'demo.servicocerto.invalid';

function makeCpf(n) {
  const base = String(100000000 + n * 7919).slice(0, 9).split('').map(Number);
  const dv = (arr) => {
    const len = arr.length;
    const sum = arr.reduce((a, d, i) => a + d * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(base);
  return [...base, d1, dv([...base, d1])].join('');
}
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');

export function loadCatalog(appJsPath) {
  const src = fs.readFileSync(appJsPath, 'utf8');
  const start = src.indexOf('const categories = [');
  const end = src.indexOf('\n];', start);
  // eslint-disable-next-line no-new-func
  return new Function(`${src.slice(start, end + 3)}; return categories;`)();
}

export function seed(db, dataKey, appJsPath, demoPassword = '') {
  const crypt = makeCrypto(dataKey);
  const catalog = loadCatalog(appJsPath);
  const now = Date.now();
  const randomHash = hashPassword(crypto.randomBytes(24).toString('hex')); // ninguém consegue entrar nessas contas
  let n = 0; let created = 0;
  const insUser = db.prepare(
    `INSERT INTO users (role,name,email,email_idx,phone,phone_idx,cpf_enc,cpf_idx,birth_date,password_hash,email_verified,created_at)
     VALUES ('pro',?,?,?,?,?,?,?,?,?,1,?)`);
  const insProfile = db.prepare('INSERT INTO pro_profiles (user_id,category,specialties,city,state,neighborhood,bio) VALUES (?,?,?,?,?,?,?)');
  const insCat = db.prepare('INSERT INTO pro_categories (user_id,category) VALUES (?,?)');
  for (const cat of catalog) {
    for (const p of cat.pros) {
      n++;
      const email = `${slug(p.name)}@${DEMO_DOMAIN}`;
      const exists = db.prepare('SELECT 1 FROM users WHERE email_idx=? AND role=?').get(crypt.blindIndex(email), 'pro');
      if (exists) continue;
      const phone = `11${String(900000000 + n)}`;
      const cpf = makeCpf(5000 + n);
      const [bairro, cidade = 'São Paulo'] = p.loc.split(',').map((x) => x.trim());
      const pw = demoPassword && p.name === 'Antônio Souza' ? hashPassword(demoPassword) : randomHash;
      const id = Number(insUser.run(
        p.name, email, crypt.blindIndex(email), phone, crypt.blindIndex(phone),
        crypt.encrypt(cpf), crypt.blindIndex(cpf), '1985-01-01', pw, now).lastInsertRowid);
      insProfile.run(id, cat.name, p.tags.join(', '), cidade, 'SP', bairro, p.role);
      insCat.run(id, cat.name);
      created++;
    }
  }
  return created;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataKey = process.env.DATA_KEY;
  if (!dataKey || dataKey.length < 32) { console.error('Defina DATA_KEY (mínimo 32 caracteres).'); process.exit(1); }
  const dbPath = process.env.DB_PATH || './data/servico-certo.db';
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = openDb(dbPath);
  const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/app.js');
  const n = seed(db, dataKey, app, process.env.SEED_DEMO_PASSWORD || '');
  console.log(`${n} profissionais de exemplo criados.`);
}
