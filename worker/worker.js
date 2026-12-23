// Cloudflare Worker — playlist proxy with multi-source fallback.
// Real upstream URL + secret live HERE (not in the frontend).
// Deploy:  wrangler deploy   (from inside ./worker)

export default {
  async fetch(request, env) {
    const headers = new Headers({
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
    });
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const sources = [
      // Source 1: primary upstream (fresh auth embedded)
      {
        url: env.UPSTREAM_URL || 'https://littlecoder.dev/Web/pl.php',
        headers: {
          'X-SF-Worker-Auth': env.UPSTREAM_AUTH || 'sfx_w0rk3r_s3cr3t_2024',
          'User-Agent': 'Mozilla/5.0',
        },
        format: 'm3u',
      },
      // Source 2: fallback — agar primary down ho to yahan alternate daalo
      // {
      //   url: env.FALLBACK_URL || '',
      //   headers: { 'User-Agent': 'Mozilla/5.0' },
      //   format: 'm3u',
      // },
    ];

    for (const s of sources) {
      if (!s.url) continue;
      try {
        const r = await fetch(s.url, {
          headers: s.headers,
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) {
          console.warn('Source failed:', s.url, r.status);
          continue;
        }
        const text = await r.text();
        if (text && text.length > 100) {
          return new Response(text, { status: 200, headers });
        }
      } catch (e) {
        console.warn('Source error:', s.url, e.message);
      }
    }

    return new Response(
      JSON.stringify({ error: 'All playlist sources failed' }),
      { status: 503, headers }
    );
  },
};
