import type { ProductRow } from './extractor';

export const OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

const VISION_MODEL_HINTS = ['qwen3.5', 'qwen3-vl', 'qwen2.5vl', 'llava', 'minicpm-v', 'moondream', 'gemma3'];

export const VISION_PROMPT = [
  'És um assistente de inventário de uma loja portuguesa.',
  'Analisa a imagem (fotografia de produtos, etiqueta, caixa, prateleira ou lista) e identifica cada produto distinto.',
  'Responde APENAS com JSON válido, sem comentários nem markdown, neste formato:',
  '{"produtos":[{"referencia":"","designacao":"","categoria":"","marca":"","modelo":"","tamanho":"","cor":"","quantidade":1,"preco":0}]}',
  'Regras: designacao é o nome curto do produto em português; preco é o preço unitário em euros como número (usa ponto decimal); quantidade é o número de unidades visíveis dessa variante (1 se não for claro); deixa "" nos campos que não conseguires ler.'
].join('\n');

type OllamaTagsResponse = { models?: { name: string }[] };
type OllamaGenerateResponse = { response?: string };

export type VisionEndpoint = { baseUrl: string; model: string; remote: boolean };

async function listModels(baseUrl: string, fetcher: typeof fetch): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetcher(`${baseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return [];
    const data = await response.json() as OllamaTagsResponse;
    return (data.models ?? []).map((model) => model.name).filter(Boolean);
  } catch {
    return [];
  }
}

export async function findVisionModel(baseUrl = OLLAMA_BASE_URL, fetcher: typeof fetch = fetch): Promise<string | null> {
  const names = await listModels(baseUrl, fetcher);
  return names.find((name) => VISION_MODEL_HINTS.some((hint) => name.toLowerCase().includes(hint))) ?? null;
}

/**
 * Cascata: proxy na nuvem (se configurado) → Ollama local.
 * No proxy aceita-se o primeiro modelo anunciado (só expõe modelos de visão);
 * no Ollama filtra-se por famílias de modelos com visão conhecidas.
 */
export async function resolveVisionEndpoint(remoteUrl: string | null | undefined, fetcher: typeof fetch = fetch): Promise<VisionEndpoint | null> {
  const remote = (remoteUrl ?? '').trim().replace(/\/+$/, '');
  if (remote) {
    const [firstModel] = await listModels(remote, fetcher);
    if (firstModel) return { baseUrl: remote, model: firstModel, remote: true };
  }
  const localModel = await findVisionModel(OLLAMA_BASE_URL, fetcher);
  if (localModel) return { baseUrl: OLLAMA_BASE_URL, model: localModel, remote: false };
  return null;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace('€', '').replace(',', '.').trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function parseVisionResponse(text: string, idSeed = `vision-${Date.now()}`): ProductRow[] {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return [];
  }

  const produtos = (parsed as { produtos?: unknown }).produtos;
  if (!Array.isArray(produtos)) return [];

  return produtos
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item, index) => {
      const designacao = toText(item.designacao) || 'Produto sem designação';
      return {
        id: `${idSeed}-${index + 1}`,
        referencia: toText(item.referencia),
        designacao,
        categoria: toText(item.categoria),
        marca: toText(item.marca),
        modelo: toText(item.modelo),
        tamanho: toText(item.tamanho),
        cor: toText(item.cor),
        quantidade: Math.max(1, Math.round(toNumber(item.quantidade) || 1)),
        precoUnitario: toNumber(item.preco ?? item.precoUnitario),
        confianca: 0.85,
        observacoes: 'Extraído por IA de visão local (Ollama); rever antes de confirmar.'
      };
    });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(blob);
  });
}

export async function analyzeImageWithVision(
  imageBase64: string,
  model: string,
  baseUrl = OLLAMA_BASE_URL,
  fetcher: typeof fetch = fetch
): Promise<ProductRow[]> {
  const response = await fetcher(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      prompt: VISION_PROMPT,
      images: [imageBase64]
    })
  });
  if (!response.ok) throw new Error(`O serviço de IA local respondeu com o estado ${response.status}.`);
  const data = await response.json() as OllamaGenerateResponse;
  return parseVisionResponse(data.response ?? '');
}
