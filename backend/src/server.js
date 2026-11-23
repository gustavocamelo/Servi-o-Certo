import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import fs from 'node:fs';
import { openDb } from './db.js';
import { seed } from '../scripts/seed.js';
import { makeMailer } from './mailer.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const dataKey = process.env.DATA_KEY;
if (!dataKey || dataKey.length < 32) {
  console.error('Defina DATA_KEY (mínimo 32 caracteres). Gere com: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  process.exit(1);
}

const dbPath = process.env.DB_PATH || './data/servico-certo.db';
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
const db = openDb(dbPath);

// Opcional: cria os perfis de exemplo (marcados como "demonstração") se ainda não existirem
if (process.env.SEED_DEMO === '1') {
  const demoMode = process.env.DEMO_MODE === '1';
  const n = seed(db, dataKey, path.resolve(here, '../../site/app.js'), demoMode ? (process.env.DEMO_PASSWORD || '') : '');
  if (n) console.log(`${n} perfis de demonstração criados.`);
}
const sendMail = makeMailer({ apiKey: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM, isProd });
const app = createApp({
  db,
  config: {
    dataKey,
    isProd,
    adminKey: process.env.ADMIN_KEY || '',
    allowedOrigin: process.env.ALLOWED_ORIGIN || '',
    uploadDir: process.env.UPLOAD_DIR || './data/uploads',
    siteDir: process.env.SITE_DIR || path.resolve(here, '../../site'),
    // Só em desenvolvimento: devolve o código de verificação na resposta (não há SMS/e-mail real ainda)
    // DEMO_MODE=1 (apresentação/protótipo): mostra o código na tela mesmo em produção. Desligue quando o e-mail real estiver configurado.
    echoCodes: (!isProd && process.env.DEV_ECHO_CODES === '1') || process.env.DEMO_MODE === '1',
    sendMail,
    deliver: (channel, to, code) => {
      if (channel === 'email') {
        sendMail({ to, subject: 'Seu código do Serviço Certo', text: `Seu código de verificação é ${code}. Ele vale por 10 minutos. Se não foi você, ignore este e-mail.` });
      } else if (!isProd) {
        console.log(`[dev] código de ${channel} para ${to}: ${code}`);
      } // SMS: integrar provedor (ex.: Twilio, Zenvia)
    },
  },
});
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Serviço Certo API em http://localhost:${port}`));
