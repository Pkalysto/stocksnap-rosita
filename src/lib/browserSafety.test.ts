import { afterEach, describe, expect, it, vi } from 'vitest';
import { raceWithTimeout, validateImageFile } from './browserSafety';

describe('validateImageFile', () => {
  it('accepts supported browser images up to 15 MB', () => {
    const file = new File(['photo'], 'produto.jpg', { type: 'image/jpeg' });

    expect(validateImageFile(file)).toBeNull();
  });

  it('rejects unsupported image formats', () => {
    const file = new File(['photo'], 'produto.gif', { type: 'image/gif' });

    expect(validateImageFile(file)).toContain('PNG, JPG ou WEBP');
  });

  it('rejects files larger than 15 MB', () => {
    const file = new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'produto.png', { type: 'image/png' });

    expect(validateImageFile(file)).toContain('15 MB');
  });
});

describe('raceWithTimeout', () => {
  afterEach(() => vi.useRealTimers());

  it('rejects an operation that exceeds the configured limit', async () => {
    vi.useFakeTimers();
    const result = raceWithTimeout(new Promise<string>(() => undefined), 1_000, 'OCR demorou demasiado tempo.');
    const expectation = expect(result).rejects.toThrow('OCR demorou demasiado tempo.');

    await vi.advanceTimersByTimeAsync(1_000);
    await expectation;
  });
});