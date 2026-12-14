// Sela — read mortgage tracks out of a bank statement (Excel / CSV / PDF).
//
// Israeli banks export mortgage balance reports in different layouts, so the
// parser works in two passes:
//   1. Table pass: find a header row by Hebrew/English keywords and map the
//      columns (track, linkage, balance, rate, period, payment).
//   2. Line pass (PDF / free text fallback): every line that mentions a
//      linkage keyword is mined for numbers.
//   3. Principle approval (אישור עקרוני, PDF): the uniform Bank of Israel
//      layout puts every track in a column under "מסלול N", one table per
//      basket (סל). It is read by the position of each column on the page.
// The result is always shown to the user for confirmation before it is used.

import type {
  LinkageType,
  MortgageTrack,
} from '@actual-app/core/shared/mortgage';

export type ParsedTrack = Omit<MortgageTrack, 'id' | 'rateChanges'> & {
  payment?: number;
};

/** Why nothing could be read (shown to the user, translated). */
export type ParseProblem = 'noTracks' | 'oldXls' | 'unsupported';

/** One basket (סל) of a principle approval: its tracks, as offered. */
export type Basket = { name: string; tracks: ParsedTrack[] };

export type ParseResult = {
  tracks: ParsedTrack[];
  prime?: number;
  problem?: ParseProblem;
  /** A principle approval: every basket; `tracks` holds the default one. */
  baskets?: Basket[];
  basketIndex?: number;
};

/** A piece of text on a PDF page: x of its left edge and its width. */
export type PdfItem = { x: number; w: number; str: string };
/** Items that share a line, right to left (Hebrew reading order). */
export type PdfRow = { page: number; items: PdfItem[] };

type Cell = string | number | null;

const COLUMN_KEYWORDS: Record<keyof ColumnMap, RegExp[]> = {
  name: [/שם\s*מסלול|^מסלול|תיאור|track|name/i],
  linkage: [/הצמדה|סוג\s*(ריבית|מסלול|הלוואה)|בסיס|linkage|type/i],
  // prefer the outstanding balance over the original amount
  balance: [/יתרת?\s*(קרן|הלוואה|לסילוק)|יתרה|balance|outstanding/i],
  original: [/סכום\s*(ההלוואה|הלוואה|מקורי)?|קרן\s*מקורית|principal|amount/i],
  rate: [/ריבית|מרווח|rate|interest/i],
  months: [/חודשים|מס'?\s*תשלומים|months|payments\s*left/i],
  years: [/שנים|תקופה|years|term/i],
  endDate: [/מועד\s*(סיום|פירעון)|תאריך\s*(סיום|פירעון)|end\s*date|maturity/i],
  payment: [/תשלום|החזר|payment/i],
};

type ColumnMap = {
  name?: number;
  linkage?: number;
  balance?: number;
  original?: number;
  rate?: number;
  months?: number;
  years?: number;
  endDate?: number;
  payment?: number;
};

export function detectLinkage(text: string): LinkageType | null {
  const t = text.replace(/["'״׳]/g, '');
  if (/פריים|prime/i.test(t)) return 'prime';
  if (/לא\s*צמוד|קלצ|non[-\s]?linked|unlinked/i.test(t)) return 'fixed';
  if (/צמוד|מדד|קצ|cpi|index/i.test(t)) return 'cpi';
  if (/קבוע|fixed/i.test(t)) return 'fixed';
  return null;
}

export function parseNumber(value: Cell): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = value
    .replace(/[₪%\s]/g, '')
    .replace(/,(?=\d{3}(\D|$))/g, '')
    .replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDate(value: Cell): Date | null {
  if (value == null) return null;
  if (typeof value === 'number') {
    // Excel serial date
    if (value > 20000 && value < 80000) {
      return new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    }
    return null;
  }
  const m = value.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + parseInt(m[3]) : parseInt(m[3]);
  return new Date(year, parseInt(m[2]) - 1, parseInt(m[1]));
}

function yearsUntil(date: Date) {
  const ms = date.getTime() - Date.now();
  return Math.max(0, Math.round((ms / (365.25 * 86400000)) * 2) / 2);
}

function findHeader(rows: Cell[][]): { index: number; map: ColumnMap } | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const map: ColumnMap = {};
    rows[r].forEach((cell, c) => {
      if (typeof cell !== 'string' || !cell.trim()) return;
      for (const key of Object.keys(COLUMN_KEYWORDS) as (keyof ColumnMap)[]) {
        if (map[key] != null) continue;
        if (COLUMN_KEYWORDS[key].some(re => re.test(cell.trim()))) {
          map[key] = c;
          break;
        }
      }
    });
    const hasAmount = map.balance != null || map.original != null;
    if (hasAmount && (map.rate != null || map.linkage != null)) {
      return { index: r, map };
    }
  }
  return null;
}

function normalizeRate(
  rawRate: number | null,
  linkage: LinkageType,
  rateText: string,
  prime: number | undefined,
) {
  if (rawRate == null) return linkage === 'prime' ? 0 : 4;
  let r = rawRate;
  // 0.045 style fractions
  if (Math.abs(r) < 0.2 && Math.abs(r) > 0 && !/%/.test(rateText)) r *= 100;
  if (linkage === 'prime') {
    // "P-0.5" / "פריים - 0.5" → spread; an absolute rate → convert to spread
    if (/פריים|p/i.test(rateText)) {
      const spread = rateText.match(/([+-])\s*(\d+(?:\.\d+)?)/);
      if (spread) return parseFloat(spread[1] + spread[2]);
    }
    if (prime != null && r > 2) return Math.round((r - prime) * 100) / 100;
  }
  return r;
}

function trackFromValues({
  name,
  linkageText,
  amount,
  rateValue,
  rateText,
  months,
  years,
  endDate,
  payment,
  prime,
  index,
}: {
  name: string;
  linkageText: string;
  amount: number;
  rateValue: number | null;
  rateText: string;
  months: number | null;
  years: number | null;
  endDate: Date | null;
  payment: number | null;
  prime: number | undefined;
  index: number;
}): ParsedTrack {
  const linkage = detectLinkage(linkageText) ?? detectLinkage(name) ?? 'fixed';
  let term = 20;
  if (months != null && months > 0) term = months / 12;
  else if (years != null && years > 0) term = years > 50 ? years / 12 : years;
  else if (endDate) term = yearsUntil(endDate);
  return {
    name: name || `מסלול ${index + 1}`,
    linkage,
    principal: Math.round(amount),
    annualRate: normalizeRate(rateValue, linkage, rateText, prime),
    years: Math.round(term * 10) / 10,
    payment: payment ?? undefined,
  };
}

/** Parse a grid of cells (Excel / CSV). */
export function parseTable(rows: Cell[][], prime?: number): ParseResult {
  const header = findHeader(rows);
  if (!header) {
    return parseLines(
      rows.map(r => r.filter(c => c != null).join(' ')),
      prime,
    );
  }
  const { index, map } = header;
  const tracks: ParsedTrack[] = [];
  const cellText = (row: Cell[], c?: number) =>
    c == null || row[c] == null ? '' : String(row[c]);

  for (const row of rows.slice(index + 1)) {
    const amount =
      parseNumber(row[map.balance ?? -1] ?? null) ??
      parseNumber(row[map.original ?? -1] ?? null);
    if (amount == null || amount < 1000) continue;
    const rowText = row.map(c => (c == null ? '' : String(c))).join(' ');
    if (/סה"?כ|total/i.test(rowText)) continue;
    tracks.push(
      trackFromValues({
        name: cellText(row, map.name).trim(),
        linkageText: cellText(row, map.linkage) + ' ' + rowText,
        amount,
        rateValue: parseNumber(row[map.rate ?? -1] ?? null),
        rateText: cellText(row, map.rate),
        months: parseNumber(row[map.months ?? -1] ?? null),
        years: parseNumber(row[map.years ?? -1] ?? null),
        endDate: parseDate(row[map.endDate ?? -1] ?? null),
        payment: parseNumber(row[map.payment ?? -1] ?? null),
        prime,
        index: tracks.length,
      }),
    );
  }
  return {
    tracks,
    prime: findPrime(rows.flat().map(String)),
    problem: tracks.length ? undefined : 'noTracks',
  };
}

export function findPrime(texts: string[]) {
  for (const t of texts) {
    const m = t.match(/(?:ריבית\s*)?פריים([^\d]{0,40})(\d+(?:\.\d+)?)\s*%/);
    // "הפריים (ריבית בנק ישראל + 1.5%)" names the margin over the Bank of
    // Israel rate, not the prime itself
    if (m && !/\+|בתוספת|ישראל/.test(m[1])) {
      const v = parseFloat(m[2]);
      if (v > 0 && v < 20) return v;
    }
  }
  return undefined;
}

/** Parse free text lines (PDF). */
export function parseLines(lines: string[], prime?: number): ParseResult {
  const tracks: ParsedTrack[] = [];
  const detectedPrime = findPrime(lines) ?? prime;

  for (const line of lines) {
    const linkage = detectLinkage(line);
    if (!linkage) continue;
    if (/סה"?כ|total/i.test(line)) continue;
    const tokens = line.match(/[+-]?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
    const numbers = tokens
      .map(tok => ({ tok, n: parseNumber(tok) }))
      .filter((x): x is { tok: string; n: number } => x.n != null);
    const amounts = numbers.filter(x => x.n >= 10000).map(x => x.n);
    if (!amounts.length) continue;
    const amount = Math.max(...amounts);
    const payments = numbers.filter(x => x.n >= 100 && x.n < amount * 0.2);
    const rateTok =
      numbers.find(x => x.tok.includes('%')) ??
      numbers.find(x => /\./.test(x.tok) && Math.abs(x.n) < 15);
    const monthsTok = numbers.find(
      x => Number.isInteger(x.n) && x.n >= 12 && x.n <= 480 && x !== rateTok,
    );
    const dates = line.match(/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/g);
    const label =
      line.match(/מסלול\s*\d+/)?.[0] ??
      line
        .replace(/[+-]?\d[\d,./-]*%?/g, ' ')
        .replace(/(^|\s)[A-Za-z](?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
    tracks.push(
      trackFromValues({
        name: label,
        linkageText: line,
        amount,
        rateValue: rateTok?.n ?? null,
        rateText: rateTok ? line : '',
        months: monthsTok && monthsTok.n > 40 ? monthsTok.n : null,
        years: monthsTok && monthsTok.n <= 40 ? monthsTok.n : null,
        endDate: dates ? parseDate(dates[dates.length - 1]) : null,
        payment: payments.length
          ? payments.sort((a, b) => b.n - a.n)[0].n
          : null,
        prime: detectedPrime,
        index: tracks.length,
      }),
    );
  }
  return {
    tracks,
    prime: detectedPrime,
    problem: tracks.length ? undefined : 'noTracks',
  };
}

const itemCenter = (item: PdfItem) => item.x + item.w / 2;

/** Column centers of a "מסלול 1 · מסלול 2 · … · סה"כ" header row. */
function trackColumns(row: PdfRow) {
  const tracks: number[] = [];
  let total: number | null = null;
  row.items.forEach((item, i) => {
    const s = item.str.trim();
    const next = row.items[i + 1];
    if (/^מסלול\s*\d+$/.test(s)) {
      tracks.push(itemCenter(item));
    } else if (s === 'מסלול' && next && /^\d+$/.test(next.str.trim())) {
      tracks.push((next.x + item.x + item.w) / 2);
    } else if (/^סה["״]?כ$/.test(s)) {
      total = itemCenter(item);
    }
  });
  if (!tracks.length) return null;
  tracks.sort((a, b) => b - a);
  const all = total == null ? tracks : [...tracks, total];
  let spacing = Infinity;
  for (let i = 1; i < all.length; i++) {
    spacing = Math.min(spacing, Math.abs(all[i - 1] - all[i]));
  }
  return { tracks, total, spacing: Number.isFinite(spacing) ? spacing : 100 };
}

const BASKET_TITLE = /סל\s*(אחיד\s*\d+|מוצע)/g;
const SPREAD_MARK =
  /(\d+(?:\.\d+)?)\s*([+-])\s*[פצP]|[פצP]\s*([+-])\s*(\d+(?:\.\d+)?)/;

function basketTitle(rows: PdfRow[], headerIndex: number, fallback: string) {
  const page = rows[headerIndex].page;
  for (let r = headerIndex - 1; r >= Math.max(0, headerIndex - 6); r--) {
    if (rows[r].page !== page) break;
    const titles = rowText(rows[r]).match(BASKET_TITLE);
    // the summary page lists all baskets on one line: not a title
    if (titles?.length === 1) return titles[0].replace(/\s+/g, ' ');
  }
  return fallback;
}

function rowText(row: PdfRow) {
  return row.items.map(i => i.str).join(' ');
}

function cleanTrackName(text: string) {
  return text.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * Read the baskets of a principle approval (the uniform layout every Israeli
 * bank uses): each basket is a table whose columns are the tracks.
 */
export function parseApproval(rows: PdfRow[]): Basket[] {
  const baskets: Basket[] = [];
  for (let h = 0; h < rows.length; h++) {
    const columns = trackColumns(rows[h]);
    if (!columns) continue;
    const { tracks: cols, total, spacing } = columns;
    const n = cols.length;
    const names = Array<string>(n).fill('');
    const amounts = Array<number | null>(n).fill(null);
    const months = Array<number | null>(n).fill(null);
    const rates = Array<number | null>(n).fill(null);
    const nominal = Array<number | null>(n).fill(null);
    const base = Array<number | null>(n).fill(null);
    const spread = Array<number | null>(n).fill(null);
    const payments = Array<number | null>(n).fill(null);
    const pending = Array<'base' | 'spread' | 'minus' | null>(n).fill(null);
    let seenAmount = false;
    let seenPayment = false;

    let r = h + 1;
    for (; r < rows.length; r++) {
      const row = rows[r];
      if (row.page !== rows[h].page || trackColumns(row)) break;
      const text = rowText(row);
      if (
        text.match(BASKET_TITLE)?.length === 1 &&
        !/שם\s*ה?הלוואה/.test(text)
      ) {
        break;
      }
      const cells = Array<string>(n).fill('');
      const label: string[] = [];
      for (const item of row.items) {
        const c = itemCenter(item);
        // labels sit right of the first track; with one track and a far
        // total column the spacing says little, so a column is at most
        // ~120pt wide
        if (c > cols[0] + Math.min(spacing, 120) * 0.55) {
          label.push(item.str);
          continue;
        }
        let best = 0;
        cols.forEach((x, k) => {
          if (Math.abs(x - c) < Math.abs(cols[best] - c)) best = k;
        });
        if (total != null && Math.abs(total - c) < Math.abs(cols[best] - c)) {
          continue;
        }
        cells[best] = cells[best] ? `${cells[best]} ${item.str}` : item.str;
      }
      const labelText = label.join(' ');

      if (/סכום\s*ה?הלוואה/.test(labelText)) {
        cells.forEach((cell, k) => (amounts[k] = parseNumber(cell)));
        seenAmount = true;
        continue;
      }
      if (!seenAmount) {
        cells.forEach((cell, k) => (names[k] = `${names[k]} ${cell}`));
        continue;
      }
      if (/תקופ/.test(labelText) && !months.some(m => m != null)) {
        cells.forEach((cell, k) => {
          const value = parseNumber(cell);
          months[k] =
            value != null &&
            Number.isInteger(value) &&
            value > 0 &&
            value <= 600
              ? value
              : null;
        });
        continue;
      }
      if (/החזר/.test(labelText)) {
        if (!seenPayment) {
          cells.forEach((cell, k) => (payments[k] = parseNumber(cell)));
        }
        seenPayment = true;
        continue;
      }
      const isRateRow = /שיעור\s*ה?ריבית/.test(labelText);
      cells.forEach((cell, k) => {
        if (!cell) return;
        const mark = cell.match(SPREAD_MARK);
        if (mark) {
          const sign = mark[2] ?? mark[3];
          spread[k] = parseFloat(sign + (mark[1] ?? mark[4]));
          return;
        }
        if (/נומינלית/.test(cell)) {
          nominal[k] = parseNumber(cell);
          return;
        }
        // "ריבית בסיס: 6%" / "תוספת/הפחתה: -0.8%", or in words:
        // "הריבית הבסיסית (פריים) בניכוי 0.450%"
        if (/ריבית\s*בסיס/.test(cell)) pending[k] = 'base';
        else if (/בניכוי|פחות/.test(cell)) pending[k] = 'minus';
        else if (/תוספת|הפחתה|מרווח/.test(cell)) pending[k] = 'spread';
        const value = parseNumber(cell);
        if (value == null) return;
        if (pending[k] === 'base') base[k] = value;
        else if (pending[k] === 'spread') spread[k] = value;
        else if (pending[k] === 'minus') spread[k] = -Math.abs(value);
        else if (isRateRow && rates[k] == null) rates[k] = value;
        pending[k] = null;
      });
    }

    const tracks: ParsedTrack[] = [];
    cols.forEach((_, k) => {
      const amount = amounts[k];
      if (amount == null || amount < 1000) return;
      const name = cleanTrackName(names[k]);
      const linkage = detectLinkage(name) ?? 'fixed';
      const rate = nominal[k] ?? rates[k];
      let annualRate = rate ?? 0;
      if (linkage === 'prime') {
        annualRate =
          spread[k] ??
          (rate != null && base[k] != null
            ? Math.round((rate - base[k]) * 100) / 100
            : 0);
      }
      const term = months[k];
      tracks.push({
        name: name || `מסלול ${k + 1}`,
        linkage,
        principal: Math.round(amount),
        annualRate,
        years:
          term != null && term > 0 ? Math.round((term / 12) * 10) / 10 : 20,
        payment: payments[k] ?? undefined,
      });
    });
    if (tracks.length) {
      baskets.push({
        name: basketTitle(rows, h, `סל ${baskets.length + 1}`),
        tracks,
      });
    }
    h = r - 1;
  }
  return baskets;
}

/** The basket to offer first: the bank's proposal, else the first one. */
export function defaultBasket(baskets: Basket[]) {
  const proposed = baskets.findIndex(b => /מוצע/.test(b.name));
  return proposed >= 0 ? proposed : 0;
}

async function readPdfRows(file: File): Promise<PdfRow[]> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url'))
    .default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() })
    .promise;
  const rows: PdfRow[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const byY = new Map<number, PdfItem[]>();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5]);
      const key = [...byY.keys()].find(k => Math.abs(k - y) <= 2) ?? y;
      const list = byY.get(key) ?? [];
      list.push({ x: item.transform[4], w: item.width, str: item.str });
      byY.set(key, list);
    }
    [...byY.entries()]
      .sort((a, b) => b[0] - a[0])
      .forEach(([, items]) => {
        // Hebrew reads right-to-left
        rows.push({ page: p, items: items.sort((a, b) => b.x - a.x) });
      });
  }
  return rows;
}

/** A PDF: a principle approval when it has baskets, else free text. */
export function parsePdfRows(rows: PdfRow[], prime?: number): ParseResult {
  const baskets = parseApproval(rows);
  if (baskets.length) {
    const basketIndex = defaultBasket(baskets);
    // an approval's prime is the one on the day it was issued: keep the
    // current prime; prime tracks carry their margin
    return { tracks: baskets[basketIndex].tracks, baskets, basketIndex };
  }
  return parseLines(rows.map(rowText), prime);
}

function parseCsvText(text: string): Cell[][] {
  const delimiter =
    (text.match(/\t/g)?.length ?? 0) > (text.match(/,/g)?.length ?? 0)
      ? '\t'
      : text.includes(';') && !text.includes(',')
        ? ';'
        : ',';
  return text
    .split(/\r?\n/)
    .filter(l => l.trim())
    .map(line => {
      const cells: string[] = [];
      let cur = '';
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (quoted && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            quoted = !quoted;
          }
        } else if (ch === delimiter && !quoted) {
          cells.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur);
      return cells.map(c => c.trim());
    });
}

export async function parseBankFile(
  file: File,
  prime?: number,
): Promise<ParseResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    return parsePdfRows(await readPdfRows(file), prime);
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets = await readXlsxFile(file);
    let best: ParseResult = { tracks: [], problem: 'noTracks' };
    for (const { data } of sheets) {
      const rows: Cell[][] = data.map(row =>
        row.map(c =>
          c instanceof Date
            ? c.toLocaleDateString('he-IL')
            : typeof c === 'boolean'
              ? String(c)
              : c,
        ),
      );
      const result = parseTable(rows, prime);
      if (result.tracks.length > best.tracks.length) best = result;
    }
    return best;
  }
  if (name.endsWith('.csv') || name.endsWith('.txt') || name.endsWith('.tsv')) {
    return parseTable(parseCsvText(await file.text()), prime);
  }
  if (name.endsWith('.xls')) {
    return { tracks: [], problem: 'oldXls' };
  }
  return { tracks: [], problem: 'unsupported' };
}
