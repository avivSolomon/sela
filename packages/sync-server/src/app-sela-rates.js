// Sela — proxy for the official Israeli rates.
//
// The Bank of Israel statistics server rejects browser requests (anything
// with an `Origin` header), so the mortgage page asks this same-origin
// endpoint instead. It only forwards the raw answer; parsing happens in the
// app (packages/desktop-client/src/components/mortgage/officialRates.ts).
// The same proxy exists in the Vite dev server (vite.config.mts) and in the
// PowerShell static server (scripts/serve-static.ps1).
//
//   GET /sela-rates/boi  -> Bank of Israel rate, SDMX CSV (last observation)
//   GET /sela-rates/cbs  -> CBS consumer price index, JSON (last 13 months)

export const SELA_RATE_SOURCES = {
  boi: {
    url: 'https://edge.boi.org.il/FusionEdgeServer/sdmx/v2/data/dataflow/BOI.STATISTICS/BR/1.0/MNT_RIB_BOI_D?format=csv&lastNObservations=1',
    type: 'text/csv; charset=utf-8',
  },
  cbs: {
    url: 'https://api.cbs.gov.il/index/data/price?id=120010&format=json&download=false&last=13',
    type: 'application/json; charset=utf-8',
  },
};

export async function handleOfficialRates(req, res) {
  const key = (req.params?.source ?? (req.url ?? '').split('?')[0])
    .replace(/^\/+/, '')
    .split('/')
    .pop();
  const source = SELA_RATE_SOURCES[key];
  if (!source) {
    res.statusCode = 404;
    res.end('Unknown rate source');
    return;
  }
  try {
    const upstream = await fetch(source.url, {
      headers: { Accept: '*/*', 'User-Agent': 'sela-budget' },
      signal: AbortSignal.timeout(15000),
    });
    const body = await upstream.text();
    res.statusCode = upstream.ok ? 200 : 502;
    res.setHeader('Content-Type', source.type);
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(String(err?.message ?? err));
  }
}
