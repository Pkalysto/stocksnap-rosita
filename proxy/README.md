# Proxy de IA (Cloudflare Worker + Gemini free tier)

Este Worker permite que a versão pública da StockSnap (GitHub Pages) analise fotografias
com IA em qualquer dispositivo — PC ou telemóvel do cliente — sem expor a chave da API.
A app fala com o Worker no mesmo formato do Ollama, por isso o código da app é o mesmo
para IA na nuvem e IA local.

## 1. Obter a chave Gemini (grátis)

1. Abrir https://aistudio.google.com e iniciar sessão com uma conta Google.
2. **Get API key** → criar chave. O free tier chega folgadamente para uma demo de vários dias.

## 2. Criar o Worker (via dashboard, sem instalar nada)

1. Abrir https://dash.cloudflare.com (criar conta gratuita se necessário).
2. **Compute (Workers) → Create → Worker** (template "Hello World") → dar o nome `stocksnap-ai-proxy` → **Deploy**.
3. **Edit code** → apagar o conteúdo e colar o ficheiro `worker.js` desta pasta → **Deploy**.
4. **Settings → Variables and Secrets**:
   - `GEMINI_API_KEY` (tipo **Secret**) = a chave do passo 1;
   - opcional `ALLOWED_ORIGINS` = `https://SEU-UTILIZADOR.github.io,http://127.0.0.1:5174,http://localhost:5174`;
   - opcional `GEMINI_MODEL` (por omissão o Worker resolve automaticamente o flash mais recente).
5. Anotar o URL do Worker, por exemplo `https://stocksnap-ai-proxy.exemplo.workers.dev`.

Alternativa por linha de comandos: `npx wrangler deploy` nesta pasta e depois
`npx wrangler secret put GEMINI_API_KEY`.

## 3. Testar

Abrir `https://<o-seu-worker>.workers.dev/api/tags` no browser — deve responder algo como:

```json
{"models":[{"name":"gemini-flash-latest"}]}
```

## 4. Ligar a app

Duas formas (podem coexistir):

- **Recomendada para o cliente**: colocar o URL do Worker em `src/lib/config.ts`
  (`DEFAULT_REMOTE_AI_URL`), fazer build e push — a versão do GitHub Pages fica com a IA
  ativa para toda a gente que abrir o site.
- **Pontual**: na app, **Definições → Serviço de IA**, colar o URL do Worker (fica guardado
  só nesse browser).

Ordem de análise na app: IA na nuvem (se configurada) → Ollama local (se estiver a correr) → OCR Tesseract.

## Notas

- A chave nunca aparece no site: vive como secret no Worker.
- Os nomes de modelo Gemini mudam com o tempo; o Worker usa o alias `gemini-flash-latest`
  e, se a Google o rejeitar, descobre sozinho o modelo flash mais recente da chave
  (ver `discoverModel` em `worker.js`).
- O free tier do Gemini tem limites de pedidos por minuto/dia; para uma demo são folgados,
  mas se o URL for partilhado publicamente convém definir `ALLOWED_ORIGINS`.
- As fotografias analisadas pela via nuvem passam pelo Google (Gemini); a via Ollama/OCR
  continua 100% local.
