import { describe, expect, it } from 'vitest';
import { findVisionModel, parseVisionResponse, resolveVisionEndpoint } from './vision';

describe('parseVisionResponse', () => {
  it('interpreta JSON com cerca markdown e preço com vírgula', () => {
    const rows = parseVisionResponse('```json\n{"produtos":[{"marca":"BEPPI","designacao":"Sandália bebé","modelo":"JX 25-320","tamanho":"25","cor":"Rosa","quantidade":3,"preco":"29,90"}]}\n```', 'teste');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('teste-1');
    expect(rows[0].marca).toBe('BEPPI');
    expect(rows[0].precoUnitario).toBeCloseTo(29.9);
    expect(rows[0].quantidade).toBe(3);
  });

  it('preenche omissões com valores seguros', () => {
    const rows = parseVisionResponse('{"produtos":[{}]}', 'teste');
    expect(rows).toHaveLength(1);
    expect(rows[0].designacao).toBe('Produto sem designação');
    expect(rows[0].quantidade).toBe(1);
    expect(rows[0].precoUnitario).toBe(0);
  });

  it('devolve lista vazia para respostas inválidas', () => {
    expect(parseVisionResponse('não consegui analisar')).toEqual([]);
    expect(parseVisionResponse('{"produtos": "nada"}')).toEqual([]);
    expect(parseVisionResponse('{"produtos": [')).toEqual([]);
  });
});

describe('findVisionModel', () => {
  it('escolhe o primeiro modelo com capacidade de visão conhecida', async () => {
    const fetcher = (async () => new Response(JSON.stringify({
      models: [{ name: 'qwen2.5-coder:14b' }, { name: 'qwen3.5:9b-q4_K_M' }]
    }))) as typeof fetch;
    await expect(findVisionModel('http://exemplo', fetcher)).resolves.toBe('qwen3.5:9b-q4_K_M');
  });

  it('devolve null quando o serviço não responde', async () => {
    const fetcher = (async () => { throw new Error('offline'); }) as typeof fetch;
    await expect(findVisionModel('http://exemplo', fetcher)).resolves.toBeNull();
  });
});

describe('resolveVisionEndpoint', () => {
  it('prefere o proxy na nuvem quando está configurado e responde', async () => {
    const fetcher = (async (input: RequestInfo | URL) => {
      if (String(input).startsWith('https://proxy.exemplo')) {
        return new Response(JSON.stringify({ models: [{ name: 'gemini-2.5-flash' }] }));
      }
      throw new Error('ollama offline');
    }) as typeof fetch;
    await expect(resolveVisionEndpoint('https://proxy.exemplo/', fetcher)).resolves.toEqual({
      baseUrl: 'https://proxy.exemplo',
      model: 'gemini-2.5-flash',
      remote: true
    });
  });

  it('cai para o Ollama local quando o proxy não responde', async () => {
    const fetcher = (async (input: RequestInfo | URL) => {
      if (String(input).includes('127.0.0.1:11434')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen3.5:9b-q4_K_M' }] }));
      }
      throw new Error('proxy offline');
    }) as typeof fetch;
    await expect(resolveVisionEndpoint('https://proxy.exemplo', fetcher)).resolves.toEqual({
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen3.5:9b-q4_K_M',
      remote: false
    });
  });

  it('devolve null sem proxy configurado nem Ollama disponível', async () => {
    const fetcher = (async () => { throw new Error('offline'); }) as typeof fetch;
    await expect(resolveVisionEndpoint('', fetcher)).resolves.toBeNull();
  });
});
