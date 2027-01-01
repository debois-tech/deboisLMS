// The three mails: login (send-credentials), offer and completion (send-document). Bodies are strings, so every value is escaped.

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const SUPPORT_EMAIL = 'hello@deboistech.in';
const ASSETS = 'https://res.cloudinary.com/uxbtmcpx/image/upload';
const FONT = "font-family:'Manrope', Arial, sans-serif;";
const SIGN_OFF = 'Warm regards,<br><strong style="color:#15602F;">Team Deboistech</strong>';

// Most roles already end in "Intern"; add it only when missing.
export const internRole = (role: string) => (/\bintern$/i.test(role.trim()) ? role.trim() : `${role.trim()} Intern`);

// "2027-01-02" as the documents print it: 02 January 2027.
export const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });

interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const social = (url: string, icon: string, alt: string) => `<td style="padding:0 6px;">
            <a href="${url}" target="_blank">
              <img src="${ASSETS}/${icon}" alt="${alt}" width="28" height="28" style="display:block; width:28px; height:28px;">
            </a>
          </td>`;

const paragraph = (html: string, margin = '0') =>
  `<p style="margin:${margin}; ${FONT} font-size:15px; line-height:24px; color:#4a4a4a;">${html}</p>`;

const message = (heading: string, name: string, body: string) => `<tr>
    <td align="left" class="mobile-padding" style="padding:34px 40px 24px 40px;">
      <h1 class="heading" style="margin:0 0 18px 0; ${FONT} font-size:26px; line-height:34px; color:#111111; font-weight:800;">${heading}</h1>
      ${paragraph(`Hi <strong style="color:#111111;">${name}</strong>,`, '0 0 14px 0')}
      ${paragraph(body)}
    </td>
  </tr>`;

const box = (align: 'left' | 'center', padding: string, content: string) => `<tr>
    <td align="left" class="mobile-padding" style="padding:0 30px 24px 30px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f7f7" style="background-color:#f6f7f7; border:1px solid #e2e5e3; border-radius:14px;">
        <tr><td align="${align}" style="padding:${padding};">
          ${content}
        </td></tr>
      </table>
    </td>
  </tr>`;

const label = (text: string, margin: string) =>
  `<p style="margin:${margin}; ${FONT} font-size:11px; line-height:18px; color:#5f6562; letter-spacing:2px; text-transform:uppercase; font-weight:700;">${text}</p>`;

const value = (text: string, size: number, line: number) =>
  `<div style="${FONT} font-size:${size}px; line-height:${line}px; font-weight:800; color:#15602F; word-break:break-word;">${text}</div>`;

// Label and value pairs; a pair with no value is left out.
const details = (rows: [string, string][]) =>
  box('left', '18px 22px', rows.filter(([, v]) => v).map(([name, v], i) => label(name, i ? '12px 0 2px 0' : '0 0 2px 0') + value(v, 16, 24)).join('\n'));

const steps = (items: string[]) => `<tr>
    <td align="left" class="mobile-padding" style="padding:0 40px 14px 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${items.map((item, i) => `<tr>
          <td valign="top" width="40" style="padding:0 0 12px 0; ${FONT} font-size:15px; line-height:22px; font-weight:800; color:#15602F;">0${i + 1}</td>
          <td valign="top" style="padding:0 0 12px 0; ${FONT} font-size:14px; line-height:22px; color:#4a4a4a;">${item}</td>
        </tr>`).join('\n')}
      </table>
    </td>
  </tr>`;

const signOff = (text: string) => `<tr>
    <td align="left" class="mobile-padding" style="padding:0 40px 32px 40px;">
      <p style="margin:0; ${FONT} font-size:14px; line-height:22px; color:#4a4a4a;">${text}</p>
    </td>
  </tr>`;

const layout = (title: string, preheader: string, rows: string[]) => `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${title}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap');
  body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
  body { margin: 0; padding: 0; width: 100% !important; height: 100% !important; background-color: #f2f4f3; font-family: 'Manrope', Helvetica, Arial, sans-serif; }
  .btn-primary a { background-color: #409B51; }

  .fluid-img { display:block; width:100%; max-width:100%; height:auto; }
  .cred-value { font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, Courier, monospace; }
  .header-logo { display:block; border:0; height:auto; width:160px; max-width:180px; }
  .badge-img { display:block; width:260px; max-width:80%; height:auto; }

  @media screen and (max-width: 600px) {
    .email-container { width: 100% !important; min-width: 0 !important; }
    .fluid-img { width: 100% !important; height: auto !important; max-width: 600px !important; }
    .stack-column { display: block !important; width: 100% !important; }
    .mobile-padding { padding-left: 16px !important; padding-right: 16px !important; padding-top: 12px !important; padding-bottom: 12px !important; }
    .heading { font-size: 22px !important; line-height: 30px !important; }
    .cred-value { font-size: 15px !important; }
    .badge-img { width: 220px !important; max-width: 100% !important; height: auto !important; }
    .cta-stack td { display: block !important; width: 100% !important; }
    .cta-stack a { display: block !important; width: 100% !important; box-sizing: border-box; text-align: center !important; padding: 12px 18px !important; }
    .cta-stack td + td { height: 8px !important; line-height: 8px !important; font-size: 1px !important; }
    .support-note { font-size: 13px !important; padding: 12px 18px !important; }
    .header-logo { width: 140px !important; max-width: 60% !important; }
  }
</style>
</head>
<body style="margin:0; padding:0; background-color:#f2f4f3;">

<div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">
  ${preheader}
</div>

<center style="width:100%; background-color:#f2f4f3;">
<table role="presentation" class="email-container" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px; margin:0 auto; background-color:#ffffff;">

  <tr>
    <td style="background-color:#135f2e; height:6px; line-height:6px; font-size:1px;">&nbsp;</td>
  </tr>

  <tr>
    <td align="center" class="mobile-padding" style="padding:32px 10px 10px 10px;">
      <img src="${ASSETS}/v1786885876/deboistech_email_id.png" alt="deboistech" width="450" class="fluid-img" style="display:block; width:100%; max-width:450px; height:auto;">
    </td>
  </tr>

  <tr>
    <td style="padding:0 30px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="border-top:1px solid #e6e9e7; font-size:1px; line-height:1px;">&nbsp;</td></tr>
      </table>
    </td>
  </tr>

  ${rows.join('\n\n  ')}

  <tr>
    <td align="center" class="mobile-padding" style="border-top:1px solid #e6e9e7; background-color:#f6f7f7; padding:28px 30px 30px 30px;">
      <img src="${ASSETS}/v1786611065/deboistech_assets.png" alt="deboistech" width="130" style="display:block; margin:0 auto 18px auto; width:130px; height:auto;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
        <tr>
          ${social('https://www.linkedin.com/company/deboistech', 'v1786610393/9.png', 'LinkedIn')}
          ${social('https://www.instagram.com/deboistech.in', 'v1786610393/6.png', 'Instagram')}
          ${social('https://www.facebook.com/profile.php?id=61592931560315', 'v1786610392/8.png', 'Facebook')}
          ${social('https://www.x.com/deboistech', 'v1786610393/7.png', 'X')}
        </tr>
      </table>
      <p style="margin:18px 0 14px 0; ${FONT} font-size:13px; line-height:20px; color:#4a4a4a;">
        <a href="https://www.deboistech.in/privacy" style="color:#15602F; font-weight:700; text-decoration:underline;">Privacy Policy</a> &nbsp;|&nbsp; <a href="mailto:${SUPPORT_EMAIL}" style="color:#15602F; font-weight:700; text-decoration:underline;">Contact Us</a>
      </p>
      <p style="margin:0; ${FONT} font-size:12px; line-height:18px; color:#5f6562;">
        &copy; ${new Date().getFullYear()} Deboistech IT Solutions LLP. All rights reserved.<br>
        Third Floor, Roongta Mall, Uttam Nagar, CIDCO,<br>Nashik, Maharashtra 422010
      </p>
    </td>
  </tr>

</table>
</center>
</body>
</html>`;

// A text part goes with every HTML body, or some spam filters mark the mail down.
const plain = (lines: string[]) => [...lines, '', 'Warm regards,', 'Team Deboistech'].join('\n');

export function loginEmail(input: { name: string; email: string; password: string; portalUrl: string; courseName?: string }): RenderedEmail {
  const { name, email, password, portalUrl } = input;
  const course = (input.courseName ?? '').trim();
  const url = escapeHtml(portalUrl);
  const host = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const intro = course ? `You've been enrolled in <strong>${escapeHtml(course)}</strong>. ` : '';
  const phone = (number: string) =>
    `<a href="tel:${number.replace(/ /g, '')}" style="color:#15602F; text-decoration:none; white-space:nowrap;">${number}</a>`;

  const html = layout('Your LMS login - Deboistech', 'Your Deboistech LMS account is ready.', [
    message('Your LMS account is ready', escapeHtml(name), `${intro}Sign in to see your modules, assignments and session recordings.`),
    box('center', '24px 16px', [
      label('Username', '0 0 8px 0'),
      value(escapeHtml(email), 24, 32),
      label('Password', '18px 0 8px 0'),
      value(escapeHtml(password), 24, 32),
      `<p style="margin:8px 0 0 0; ${FONT} font-size:13px; line-height:20px; color:#5f6562;">Please do not share your login details with anyone.</p>`,
    ].join('\n')),
    steps([
      `Sign in at ${host} with the login above.`,
      'Check your profile and enrollment details.',
      `Open ${course ? `<strong>${escapeHtml(course)}</strong>` : 'your batch'} and begin with Module 1.`,
    ]),
    `<tr>
    <td align="center" class="mobile-padding" style="padding:0 40px 28px 40px;">
      <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr><td align="center" bgcolor="#15602F" style="border-radius:6px; background-color:#15602F;"><a href="${url}" target="_blank" style="display:inline-block; padding:14px 30px; ${FONT} font-size:14px; font-weight:700; color:#ffffff; text-decoration:none;">Sign in to LMS</a></td></tr></table>
    </td>
  </tr>`,
    `<tr>
    <td align="center" class="mobile-padding" style="padding:0 40px 26px 40px;">
      <p style="margin:0; ${FONT} font-size:13px; line-height:22px; color:#4a4a4a;"><strong style="color:#111111;">Need help?</strong><br>Email <a href="mailto:${SUPPORT_EMAIL}" style="color:#15602F; font-weight:700;">${SUPPORT_EMAIL}</a><br>Call ${phone('+91 82751 48197')} or ${phone('+91 82638 30296')}</p>
    </td>
  </tr>`,
    signOff(SIGN_OFF),
  ]);

  const text = plain([
    `Hi ${name},`,
    '',
    course ? `You've been enrolled in ${course}.` : 'Your Deboistech LMS account is ready.',
    '',
    `Portal:   ${portalUrl}`,
    `Username: ${email}`,
    `Password: ${password}`,
    '',
    'Please do not share your login details with anyone.',
    '',
    `Need help? ${SUPPORT_EMAIL} or +91 82751 48197 / +91 82638 30296`,
  ]);

  return { subject: 'Your Deboistech LMS login', html, text };
}

export function offerEmail(input: { name: string; role: string; startOn: string | null; manager: string }): RenderedEmail {
  const role = internRole(input.role);
  const start = input.startOn ? longDate(input.startOn) : '';
  const name = escapeHtml(input.name);

  const html = layout('Your offer letter and joining details - Deboistech', 'Welcome aboard! Your offer letter is attached.', [
    message(`Welcome Aboard, ${name}`, name, `We're pleased to offer you the position of <strong>${escapeHtml(role)}</strong> at Deboistech IT Solutions LLP. We're excited to welcome you to the team.<br><br>Your <strong>offer letter is attached</strong> to this email. Please read it carefully, as it sets out the details of your internship.`),
    details([['Internship role', escapeHtml(role)], ['Start date', start], ['Reporting manager', escapeHtml(input.manager)]]),
    steps([
      '<strong>Accept your offer</strong> by replying to this email.',
      '<strong>Join us</strong> on your start date.',
      '<strong>Get started</strong> with an introduction to the team, our policies and your work.',
    ]),
    signOff(`We look forward to having you with us.<br><br>${SIGN_OFF}`),
  ]);

  const text = plain([
    `Hi ${input.name},`,
    '',
    `We're pleased to offer you the position of ${role} at Deboistech IT Solutions LLP. Your offer letter is attached.`,
    '',
    ...(start ? [`Start date: ${start}`] : []),
    `Reporting manager: ${input.manager}`,
    '',
    'Accept your offer by replying to this email.',
  ]);

  return { subject: 'Your offer letter and joining details - Deboistech', html, text };
}

export function completionEmail(input: { name: string; role: string; startOn: string | null; endOn: string | null }): RenderedEmail {
  const role = internRole(input.role);
  const start = input.startOn ? longDate(input.startOn) : '';
  const end = input.endOn ? longDate(input.endOn) : '';
  const name = escapeHtml(input.name);

  const html = layout('Your internship completion certificate - Deboistech', 'Your completion certificate is attached.', [
    message(`Congratulations, ${name}`, name, 'You have successfully completed your internship at Deboistech IT Solutions LLP. Thank you for your contribution.<br><br>Your <strong>completion certificate is attached</strong> to this email.'),
    details([['Internship role', escapeHtml(role)], ['Start date', start], ['End date', end]]),
    signOff(`We wish you the very best for the future.<br><br>${SIGN_OFF}`),
  ]);

  const text = plain([
    `Hi ${input.name},`,
    '',
    'You have successfully completed your internship at Deboistech IT Solutions LLP. Your completion certificate is attached.',
    '',
    `Internship role: ${role}`,
    ...(start ? [`Start date: ${start}`] : []),
    ...(end ? [`End date: ${end}`] : []),
  ]);

  return { subject: 'Your internship completion certificate - Deboistech', html, text };
}
