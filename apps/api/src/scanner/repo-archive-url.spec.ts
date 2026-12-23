import { buildArchiveUrl } from './repo-archive-url';

const sha = 'a'.repeat(40);

describe('buildArchiveUrl', () => {
  it('construit l’URL sur un hôte fixe', () => {
    expect(
      buildArchiveUrl({
        owner: 'octocat',
        repo: 'Hello-World',
        commitSha: sha,
      }),
    ).toBe(`https://codeload.github.com/octocat/Hello-World/tar.gz/${sha}`);
  });

  it.each([
    [{ owner: 'a/../b', repo: 'x', commitSha: sha }],
    [{ owner: 'a b', repo: 'x', commitSha: sha }],
    [{ owner: 'a', repo: '..', commitSha: sha }],
    [{ owner: 'a', repo: 'x/y', commitSha: sha }],
    [{ owner: 'a', repo: 'x', commitSha: 'abc' }],
    [{ owner: 'a', repo: 'x', commitSha: 'A'.repeat(40) }],
    [{ owner: 'a', repo: 'x', commitSha: `${sha}?x=1` }],
  ])('refuse %j', (ref) => {
    expect(() => buildArchiveUrl(ref)).toThrow();
  });
});
