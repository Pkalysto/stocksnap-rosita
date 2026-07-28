export function resolveGitHubPagesBase(isGitHubActions: boolean, repository?: string): string {
  if (!isGitHubActions || !repository) return '/';

  const [owner, name] = repository.split('/');
  if (!owner || !name || name.toLowerCase() === `${owner.toLowerCase()}.github.io`) return '/';

  return `/${name}/`;
}
