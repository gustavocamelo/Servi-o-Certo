// Envio de e-mail. Com RESEND_API_KEY usa o Resend (https://resend.com); sem a chave, só registra no log.
export function makeMailer({ apiKey = '', from = '', isProd = false } = {}) {
  let warned = false;
  return async function sendMail({ to, subject, text }) {
    if (!apiKey || !from) {
      if (!isProd) console.log(`[dev] e-mail para ${to}: ${subject}\n${text}`);
      else if (!warned) { warned = true; console.warn('RESEND_API_KEY/MAIL_FROM não configurados: e-mails NÃO estão sendo enviados.'); }
      return false;
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      if (!res.ok) console.error('Falha ao enviar e-mail:', res.status);
      return res.ok;
    } catch (e) {
      console.error('Falha ao enviar e-mail:', e.message);
      return false;
    }
  };
}
