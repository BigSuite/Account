/**
 * Template email ufficiali in italiano per Big Account (Verifica email e Recupero password).
 * Configurabili direttamente in Firebase Console (Authentication → Templates) senza servizi esterni.
 */

export interface BrandedEmailTemplateSpec {
  id: 'verification' | 'recovery';
  title: string;
  senderName: string;
  subject: string;
  firebaseConsoleBody: string;
  htmlBody: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBigEmailTemplates(baseUrl = 'https://bigsuite.github.io/account'): {
  verification: BrandedEmailTemplateSpec;
  recovery: BrandedEmailTemplateSpec;
} {
  const cleanBase = escapeHtml(baseUrl.replace(/\/index\.html$/i, '').replace(/\/+$/, ''));
  const wordmarkUrl = `${cleanBase}/assets/aistudio/c3e85040-d9eb-11f1-ad62-3dc7dd841d7b_79e21640.png`;

  const wrapHtml = (params: {
    badgeText: string;
    heading: string;
    intro: string;
    platformExplain: string;
    buttonLabel: string;
    actionHref: string;
    outro: string;
  }) => `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${params.heading} · Big Account</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#eef3fb;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141923;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background-color:#ffffff;border-radius:24px;border:1px solid #d7e3f7;box-shadow:0 12px 32px rgba(15,35,70,0.08);overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 18px 28px;background:linear-gradient(135deg,#eef4ff 0%,#ffffff 100%);border-bottom:1px solid #e6eefb;">
        <div style="display:inline-block;background-color:#e3eeff;border:1px solid rgba(0,102,255,0.18);border-radius:999px;padding:7px 14px;">
          <img src="${wordmarkUrl}" alt="Big" height="24" style="display:inline-block;height:24px;width:auto;vertical-align:middle;mix-blend-mode:multiply;border:0;" />
          <span style="vertical-align:middle;font-size:17px;font-weight:500;color:#062b63;margin-left:7px;">account</span>
        </div>
        <p style="margin:14px 0 0 0;font-size:12px;font-weight:600;color:#0066ff;">
          ${params.badgeText}
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px 28px 28px;">
        <h1 style="margin:0 0 12px 0;font-size:21px;line-height:1.3;color:#141923;">
          ${params.heading}
        </h1>
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3b4658;">
          ${params.intro}
        </p>
        <div style="margin:0 0 22px 0;padding:14px 16px;background-color:#f4f8ff;border:1px solid #d9e7ff;border-radius:14px;font-size:13px;line-height:1.55;color:#062b63;">
          <strong>Cos’è Big Account?</strong><br />
          ${params.platformExplain}
        </div>
        <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;">
          <tr>
            <td style="border-radius:12px;background-color:#0066ff;">
              <a href="${params.actionHref}" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;">
                ${params.buttonLabel}
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#647185;">
          ${params.outro}
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:#f8fafe;border-top:1px solid #edf2fa;font-size:11px;line-height:1.5;color:#738094;">
        <strong>Big Account</strong> · by The Big Project
      </td>
    </tr>
  </table>
</body>
</html>`;

  const verification: BrandedEmailTemplateSpec = {
    id: 'verification',
    title: 'Verifica email di recupero',
    senderName: 'Big Account',
    subject: 'Conferma la tua email di recupero per Big Account',
    firebaseConsoleBody: `Ciao!

Hai associato questo indirizzo email come recapito di sicurezza per il tuo Big Account, la piattaforma di accesso unico per i siti web e le app dell'ecosistema Big.

Apri il link qui sotto per confermare che l'indirizzo ti appartiene:
%LINK%

Se non hai creato un Big Account o non hai richiesto questa verifica, puoi ignorare tranquillamente questo messaggio.

by The Big Project`,
    htmlBody: wrapHtml({
      badgeText: 'Sicurezza · Verifica email di recupero',
      heading: 'Conferma la tua email di recupero',
      intro:
        'Ciao! Hai associato questo indirizzo email come recapito di sicurezza del tuo <strong>Big Account</strong>. Confermandolo potrai recuperare il profilo in qualsiasi momento.',
      platformExplain:
        'Big Account è il servizio di identità unica che ti permette di accedere con un solo profilo alle piattaforme web e alle app dell’ecosistema Big senza condividere la tua email se non lo desideri.',
      buttonLabel: 'Conferma indirizzo email',
      actionHref: '%LINK%',
      outro:
        'Se non hai creato un Big Account di recente, puoi ignorare tranquillamente questa email: non verrà collegato alcun account senza la tua conferma.',
    }),
  };

  const recovery: BrandedEmailTemplateSpec = {
    id: 'recovery',
    title: 'Recupero password',
    senderName: 'Big Account',
    subject: 'Reimposta la password del tuo Big Account',
    firebaseConsoleBody: `Ciao!

Abbiamo ricevuto una richiesta di ripristino della password per il tuo Big Account, la piattaforma di accesso unico per i siti web e le app dell'ecosistema Big.

Clicca sul link seguente per scegliere una nuova password personale:
%LINK%

Se non hai richiesto tu il ripristino della password, puoi ignorare questa email: il tuo Big Account resterà al sicuro.

by The Big Project`,
    htmlBody: wrapHtml({
      badgeText: 'Sicurezza · Recupero accesso',
      heading: 'Reimposta la tua password',
      intro:
        'Ciao! Abbiamo ricevuto una richiesta per impostare una nuova password sul tuo <strong>Big Account</strong> collegato a questa email di recupero.',
      platformExplain:
        'Big Account protegge il tuo accesso unico verso le piattaforme web e le app Android dell’ecosistema Big. Una volta cambiata la password, potrai rientrare subito su tutti i tuoi dispositivi.',
      buttonLabel: 'Imposta nuova password',
      actionHref: '%LINK%',
      outro:
        'Se non sei stato tu a richiedere il ripristino, non preoccuparti: puoi ignorare questa email e la tua password attuale continuerà a funzionare.',
    }),
  };

  return { verification, recovery };
}
