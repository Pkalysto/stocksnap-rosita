import { describe, expect, it } from 'vitest';
import { resolveGitHubPagesBase } from './deployment';

describe('resolveGitHubPagesBase', () => {
  it('uses the repository path during a GitHub Pages project build', () => {
    expect(resolveGitHubPagesBase(true, 'paulo/stocksnap-rosita')).toBe('/stocksnap-rosita/');
  });

  it('uses the root path for an account Pages repository', () => {
    expect(resolveGitHubPagesBase(true, 'paulo/paulo.github.io')).toBe('/');
  });

  it('keeps local builds at the root path', () => {
    expect(resolveGitHubPagesBase(false, 'paulo/stocksnap-rosita')).toBe('/');
  });
});