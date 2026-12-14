export default async function handler(request, response) {
  const { url } = request.query;
  if (!url) {
    return response.status(400).json({ error: 'Missing url parameter' });
  }

  const allowed = ['allinonereborn2.online'];
  try {
    const host = new URL(url).hostname;
    if (!allowed.includes(host)) {
      return response.status(403).json({ error: 'Domain not allowed' });
    }
  } catch (e) {
    return response.status(400).json({ error: 'Invalid URL' });
  }

  try {
    const fetchRes = await fetch(url, {
      headers: {
        'User-Agent': 'plaYtv/7.1.5',
        'Referer': 'https://www.jiotv.com/'
      }
    });
    const data = await fetchRes.text();
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Content-Type', 'application/json');
    return response.status(200).send(data);
  } catch (error) {
    return response.status(500).json({ error: error.message });
  }
}
