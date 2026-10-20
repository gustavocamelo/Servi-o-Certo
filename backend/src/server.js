import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const dataKey = process.env.DATA_KEY;
if (!dataKey || dataKey.length !== 64) {
  console.error('Defina DATA_KEY (64 caracteres hexadecimais). Gere com: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  process.exit(1);
}

const db = openDb(process.env.DB_PATH || './data/servico-certo.db');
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
    echoCodes: !isProd && process.env.DEV_ECHO_CODES === '1',
    deliver: (channel, to, code) => {
      if (!isProd) console.log(`[dev] código de ${channel} para ${to}: ${code}`);
      // Produção: integrar provedor de e-mail (ex.: Resend, SES) e SMS (ex.: Twilio, Zenvia)
    },
  },
});
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Serviço Certo API em http://localhost:${port}`));
