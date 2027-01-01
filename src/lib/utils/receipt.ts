import type { PDFFont } from 'pdf-lib';

// Fee receipt, drawn as real text on the HTML template's 794 x 1123 page (CSS pixels, scaled to A4 points).

export interface ReceiptData {
  studentId: string;
  date: Date;
  name: string;
  programme: string;
  email: string;
  phone: string;
  // This payment, and the total of the ones before it.
  amount: number;
  paidEarlier: number;
  totalFee: number;
  mode: string;
  // Null prints a dash.
  txn: string | null;
}

export interface ReceiptAssets {
  regular: Uint8Array;
  bold: Uint8Array;
  logo: Uint8Array;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : ''));
const three = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');

/** Indian grouping: crore, lakh, thousand. */
function inWords(amount: number): string {
  let n = amount;
  if (!n) return 'Zero';
  const parts: string[] = [];
  for (const [size, name] of [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']] as const) {
    if (n >= size) parts.push(`${two(Math.floor(n / size) % 100)} ${name}`);
    n %= size;
  }
  if (n) parts.push(three(n));
  return parts.join(' ');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PAGE = { w: 794, h: 1123 };
const X0 = 56;
const X1 = PAGE.w - 56;

// The font has no rupee glyph, so it is stroked: 1000 units to the em, 720 tall, drawn down from the cap line.
const RUPEE = 'M 40 0 H 520 M 40 190 H 520 M 40 0 H 200 C 440 0 440 390 200 390 H 60 L 400 720';

export async function buildReceiptPdf(data: ReceiptData, assets: ReceiptAssets): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default;

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([assets.regular, assets.bold].map((bytes) => pdf.embedFont(bytes, { subset: true })));
  const logo = await pdf.embedPng(assets.logo);
  // A name in a script the font has no glyphs for would abort the whole document.
  const face = fontkit.create(assets.regular) as unknown as { hasGlyphForCodePoint: (code: number) => boolean };
  const clean = (text: string) => [...text].filter((ch) => face.hasGlyphForCodePoint(ch.codePointAt(0)!)).join('');

  const page = pdf.addPage([595.28, 841.89]);
  const k = 595.28 / PAGE.w;
  const hex = (value: string) => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
  const ink = hex('#111111');
  const green = hex('#15602f');
  const grey = hex('#5f6562');
  const label = hex('#4a4a4a');
  const panel = hex('#f6f7f7');
  const edge = hex('#e2e5e3');
  const rule = hex('#e6e9e7');

  const widthOf = (value: string, size: number, font: PDFFont) => font.widthOfTextAtSize(clean(value), size * k) / k;

  const fit = (value: string, font: PDFFont, size: number, max: number) => {
    let s = size;
    while (s > 8 && widthOf(value, s, font) > max) s -= 0.5;
    return s;
  };

  // Text with its vertical middle at `mid`, left or right edge at x. All in template pixels.
  const text = (value: string, x: number, mid: number, size: number, font: PDFFont, color = ink, align: 'l' | 'r' = 'l', spacing = 0) => {
    const str = clean(value);
    const width = widthOf(str, size, font) + spacing * str.length;
    let at = align === 'l' ? x : x - width;
    const y = (PAGE.h - (mid + size * 0.32)) * k;
    for (const part of spacing ? [...str] : [str]) {
      page.drawText(part, { x: at * k, y, size: size * k, font, color });
      at += widthOf(part, size, font) + spacing;
    }
  };

  // A rupee sign and a figure, placed like text().
  const rupees = (value: number, x: number, mid: number, size: number, font: PDFFont, color = ink, sign = color, align: 'l' | 'r' = 'l') => {
    const figure = money(value);
    const left = align === 'l' ? x : x - size * 0.8 - widthOf(figure, size, font);
    page.drawSvgPath(RUPEE, { x: left * k, y: (PAGE.h - (mid + size * 0.32 - size * 0.72)) * k, scale: (size * k) / 1000, borderColor: sign, borderWidth: font === bold ? 105 : 75 });
    text(figure, left + size * 0.8, mid, size, font, color);
  };

  const box = (x: number, top: number, w: number, h: number, color: ReturnType<typeof hex>) =>
    page.drawRectangle({ x: x * k, y: (PAGE.h - top - h) * k, width: w * k, height: h * k, color });
  const rounded = (x: number, top: number, w: number, h: number, r: number, color: ReturnType<typeof hex>, border = color) =>
    page.drawSvgPath(`M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, {
      x: x * k, y: (PAGE.h - top) * k, scale: k, color, borderColor: border, borderWidth: 1,
    });
  const hline = (y: number, thickness = 1, color = rule, x1 = X0, x2 = X1) =>
    page.drawLine({ start: { x: x1 * k, y: (PAGE.h - y) * k }, end: { x: x2 * k, y: (PAGE.h - y) * k }, thickness: thickness * k, color });

  box(0, 0, PAGE.w, 8, green);

  // Header: logo, title and date
  const logoH = 52;
  page.drawImage(logo, { x: X0 * k, y: (PAGE.h - 55 - logoH) * k, width: logoH * (logo.width / logo.height) * k, height: logoH * k });
  text('Fees Receipt', X1, 68, 24, bold, ink, 'r');
  text(`Date ${shortDate(data.date)}`, X1, 99, 13, regular, grey, 'r');

  // Amount panel
  rounded(X0, 146, X1 - X0, 140, 14, panel, edge);
  text('AMOUNT RECEIVED', X0 + 29, 180, 11, bold, grey, 'l', 2);
  rupees(data.amount, X0 + 29, 214, 38, bold, green);
  const paise = Math.round((data.amount % 1) * 100);
  const spoken = `Rupees ${inWords(Math.floor(data.amount))}${paise ? ` and ${two(paise)} Paise` : ''} only`;
  text(spoken, X0 + 29, 250, fit(spoken, regular, 14, X1 - X0 - 58), regular, grey);
  const paidWidth = widthOf('PAID', 12, bold) + 4 + 28;
  rounded(X1 - 25 - paidWidth, 169, paidWidth, 24, 12, green);
  text('PAID', X1 - 25 - paidWidth + 14, 181, 12, bold, hex('#ffffff'), 'l', 1);

  // Who paid
  text('RECEIVED FROM', X0, 331, 11, bold, grey, 'l', 2);
  text(data.name, X0, 360, fit(data.name, bold, 20, X1 - X0), bold);
  const column = (X1 - X0 - 32) / 2;
  const cells: [string, string][] = [
    ['PROGRAM', data.programme], ['STUDENT ID', data.studentId],
    ['EMAIL', data.email], ['PHONE', data.phone],
    ['PAYMENT MODE', data.mode], ['TRANSACTION REF', data.txn ?? '—'],
  ];
  cells.forEach(([name, value], i) => {
    const x = X0 + (i % 2) * (column + 32);
    const top = 392 + Math.floor(i / 2) * 56;
    text(name, x, top + 9, 11, bold, grey, 'l', 2);
    text(value || '—', x, top + 29, fit(value || '—', bold, 14, column), bold);
  });

  // Fee summary
  text('FEE SUMMARY', X0, 589, 11, bold, grey, 'l', 2);
  hline(602.5);
  const rows: [string, number][] = [['Total program fee', data.totalFee], ['Paid earlier', data.paidEarlier], ['This payment', data.amount]];
  rows.forEach(([name, value], i) => {
    const top = 603 + i * 45;
    text(name, X0, top + 22, 15, regular, label);
    rupees(value, X1, top + 22, 15, bold, ink, label, 'r');
    hline(top + 44.5);
  });
  text('Balance due', X0, 762, 18, bold);
  rupees(Math.max(data.totalFee - data.paidEarlier - data.amount, 0), X1, 762, 18, bold, ink, ink, 'r');
  hline(788, 2, green);

  text("Fees once paid are subject to the program's refund terms. Please keep this receipt for your records.", X0, 817, 12, regular, grey);
  const system = 'This is a computer-generated receipt. No signature is required.';
  text(system, (PAGE.w - widthOf(system, 12, regular)) / 2, 997, 12, regular, grey);

  // Footer
  box(0, 1019, PAGE.w, PAGE.h - 1019, panel);
  hline(1019.5, 1, rule, 0, PAGE.w);
  text('Deboistech IT Solutions LLP', X0, 1051.5, 13, bold, green);
  text('Third Floor, Roongta Mall, Uttam Nagar,', X0, 1070.5, 12, regular, grey);
  text('CIDCO, Nashik, Maharashtra 422010', X0, 1089.5, 12, regular, grey);
  ['+91 82751 48197 · +91 82638 30296', 'hello@deboistech.in', 'www.deboistech.in'].forEach((line, i) => text(line, X1, 1051.5 + i * 19, 12, regular, grey, 'r'));

  return pdf.save();
}
