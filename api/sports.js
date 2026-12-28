// api/sports.js — Vercel serverless proxy, pages.dev yahan chhupa hai
export default async function handler(req, res) {
  try {
    const r = await fetch('https://allrounder3-0.pages.dev/api/sports.json', {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!r.ok) return res.status(502).json({ error: 'upstream fail' });

    const data = await r.json();
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json(data);
  } catch (e) {
    res.status(500).json({ error: 'proxy error' });
  }
}