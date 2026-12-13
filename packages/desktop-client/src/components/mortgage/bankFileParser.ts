// Sela — read mortgage tracks out of a bank statement (Excel / CSV / PDF).
//
// Israeli banks export mortgage balance reports in different layouts, so the
// parser works in two passes:
//   1. Table pass: find a header row by Hebrew/English keywords and map the
//      columns (track, linkage, balance, rate, period, payment).
//   2. Line pass (PDF / free text fallback): every line that mentions a
//      linkage keyword is mined for numbers.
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

export type ParseResult = {
  tracks: ParsedTrack[];
  prime?: number;
  problem?: ParseProblem;
};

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

function findPrime(texts: string[]) {
  for (const t of texts) {
    const m = t.match(/(?:ריבית\s*)?פריים[^\d]{0,40}(\d+(?:\.\d+)?)\s*%/);
    if (m) {
      const v = parseFloat(m[1]);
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

async function readPdfLines(file: File): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url'))
    .default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() })
    .promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const byY = new Map<number, { x: number; str: string }[]>();
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5]);
      const key = [...byY.keys()].find(k => Math.abs(k - y) <= 2) ?? y;
      const list = byY.get(key) ?? [];
      list.push({ x: item.transform[4], str: item.str });
      byY.set(key, list);
    }
    [...byY.entries()]
      .sort((a, b) => b[0] - a[0])
      .forEach(([, items]) => {
        // Hebrew reads right-to-left
        lines.push(
          items
            .sort((a, b) => b.x - a.x)
            .map(i => i.str)
            .join(' '),
        );
      });
  }
  return lines;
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
    return parseLines(await readPdfLines(file), prime);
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
