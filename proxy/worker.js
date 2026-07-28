/**
 * StockSnap AI proxy — Cloudflare Worker.
 *
 * Expõe uma API compatível com o Ollama (/api/tags e /api/generate) e reencaminha
 * a análise de imagem para o Gemini (free tier), mantendo a chave GEMINI_API_KEY
 * como secret do Worker — nunca chega ao browser.
 *
 * O modelo é resolvido automaticamente: usa o alias "gemini-flash-latest" e, se a
 * Google o rejeitar, descobre via ListModels o modelo flash mais recente disponível
 * para a chave. Pode ser forçado com a variável GEMINI_MODEL.
 *
 * Variáveis (Settings → Variables and Secrets):
 *   GEMINI_API_KEY   (secret, obrigatória) — chave do Google AI Studio.
 *   GEMINI_MODEL     (opcional) — força um modelo específico.
 *   ALLOWED_ORIGINS  (opcional) — lista separada por vírgulas; por omissão permite tudo.
 */

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const FALLBACK_MODEL = 'gemini-flash-latest';
const MAX_IMAGE_BASE64_LENGTH = 14_000_000; // ~10 MB de imagem

let cachedModel = null;

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '*').split(',').map((value) => value.trim()).filter(Boolean);
  const allowOrigin = allowed.includes('*') ? '*' : (allowed.includes(origin) ? origin : allowed[0] ?? '*');
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

function detectMimeType(base64) {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

/** Escolhe o modelo flash mais recente que a chave pode usar com generateContent. */
async function discoverModel(env) {
  const response = await fetch(`${GEMINI_BASE}/models?pageSize=200&key=${env.GEMINI_API_KEY}`);
  if (!response.ok) return null;
  const data = await response.json();
  const names = (data.models ?? [])
    .filter((model) => (model.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((model) => (model.name ?? '').replace('models/', ''))
    .filter((name) => name.includes('flash'))
    .filter((name) => !/(lite|image|tts|audio|live|thinking|exp|8b)/.test(name));
  if (!names.length) return null;
  const stable = names.filter((name) => /^gemini-[\d.]+-flash$/.test(name)).sort().reverse();
  const any = names.sort().reverse();
  return stable[0] ?? any[0];
}

async function callGemini(model, prompt, image, env) {
  return fetch(`${GEMINI_BASE}/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: detectMimeType(image), data: image } }
        ]
      }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    })
  });
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    const currentModel = () => env.GEMINI_MODEL || cachedModel || FALLBACK_MODEL;

    if (url.pathname === '/api/tags' && request.method === 'GET') {
      return json({ models: [{ name: currentModel() }] }, 200, cors);
    }

    if (url.pathname === '/api/generate' && request.method === 'POST') {
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY não configurada no Worker.' }, 500, cors);

      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Pedido inválido: era esperado JSON.' }, 400, cors);
      }

      const image = Array.isArray(body.images) ? body.images[0] : null;
      const prompt = typeof body.prompt === 'string' ? body.prompt : '';
      if (!image || !prompt) return json({ error: 'Pedido inválido: faltam "prompt" e "images".' }, 400, cors);
      if (image.length > MAX_IMAGE_BASE64_LENGTH) return json({ error: 'Imagem demasiado grande.' }, 413, cors);

      let model = currentModel();
      let geminiResponse = await callGemini(model, prompt, image, env);

      if (geminiResponse.status === 404 && !env.GEMINI_MODEL) {
        const discovered = await discoverModel(env);
        if (discovered && discovered !== model) {
          model = discovered;
          cachedModel = discovered;
          geminiResponse = await callGemini(model, prompt, image, env);
        }
      }

      if (!geminiResponse.ok) {
        const detail = await geminiResponse.text();
        return json({ error: `Gemini respondeu com o estado ${geminiResponse.status}.`, detail: detail.slice(0, 500) }, 502, cors);
      }

      const data = await geminiResponse.json();
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((part) => part.text ?? '')
        .join('');
      return json({ model, response: text, done: true }, 200, cors);
    }

    return json({ error: 'Rota desconhecida. Use GET /api/tags ou POST /api/generate.' }, 404, cors);
  }
};
