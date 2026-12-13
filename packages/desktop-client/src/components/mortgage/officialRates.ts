/**
 * Sela - the official Israeli figures for the mortgage assumptions.
 *
 *  - Prime: Bank of Israel interest rate + 1.5% (Bank of Israel statistics,
 *    series MNT_RIB_BOI_D).
 *  - CPI: Central Bureau of Statistics, general consumer price index (120010).
 *
 * The Bank of Israel rejects browser requests, so both sources are read
 * through the same-origin `/sela-rates/*` proxy (dev server, sync server and
 * scripts/serve-static.ps1). Without the proxy the CPI is still read directly,
 * because the CBS API allows cross-origin requests.
 */

export const PRIME_SPREAD = 1.5;

const CBS_DIRECT_URL =
  'https://api.cbs.gov.il/index/data/price?id=120010&format=json&download=false&last=13';

export type BoiRate = { boiRate: number; prime: number; date: string };

export type CpiReading = {
  value: number | null;
  monthlyChange: number | null;
  yearlyChange: number | null;
  year: number;
  month: number;
};

export type OfficialRates = {
  fetchedAt: string;
  boi: BoiRate | { error: string };
  cpi: CpiReading | { error: string };
};

export function parseBoiCsv(csv: string): BoiRate {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines[0]?.split(',') ?? [];
  const valueIdx = header.indexOf('OBS_VALUE');
  const dateIdx = header.indexOf('TIME_PERIOD');
  const last = lines[lines.length - 1].split(',');
  const boiRate = parseFloat(last[valueIdx]);
  if (valueIdx < 0 || lines.length < 2 || !Number.isFinite(boiRate)) {
    throw new Error('Unexpected Bank of Israel response');
  }
  return {
    boiRate,
    prime: Math.round((boiRate + PRIME_SPREAD) * 100) / 100,
    date: last[dateIdx] ?? '',
  };
}

type CbsResponse = {
  month?: {
    date?: {
      year: number;
      month: number;
      percent?: number | null;
      percentYear?: number | null;
      currBase?: { value?: number | null } | null;
    }[];
  }[];
};

export function parseCbsJson(json: CbsResponse): CpiReading {
  const latest = json?.month?.[0]?.date?.[0];
  if (!latest) throw new Error('Unexpected CBS response');
  return {
    value: latest.currBase?.value ?? null,
    monthlyChange: latest.percent ?? null,
    yearlyChange: latest.percentYear ?? null,
    year: latest.year,
    month: latest.month,
  };
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

async function viaProxy(source: 'boi' | 'cbs'): Promise<string> {
  const res = await fetch(`/sela-rates/${source}`, { cache: 'no-store' });
  const type = res.headers.get('content-type') ?? '';
  // without a proxy the app's index.html comes back instead
  if (!res.ok || type.includes('text/html')) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}

export async function fetchOfficialRates(): Promise<OfficialRates> {
  const [boi, cpi] = await Promise.all([
    viaProxy('boi')
      .then(parseBoiCsv)
      .catch((err: unknown) => ({ error: errorText(err) })),
    viaProxy('cbs')
      .then(text => parseCbsJson(JSON.parse(text)))
      .catch(() =>
        fetch(CBS_DIRECT_URL, { mode: 'cors' })
          .then(res => res.json())
          .then(parseCbsJson),
      )
      .catch((err: unknown) => ({ error: errorText(err) })),
  ]);
  return { fetchedAt: new Date().toISOString(), boi, cpi };
}
