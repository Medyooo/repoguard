const OWNER = /^[A-Za-z0-9-]{1,39}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{40}$/;

export function buildArchiveUrl(ref: {
  owner: string;
  repo: string;
  commitSha: string;
}): string {
  const valid =
    OWNER.test(ref.owner) &&
    REPO.test(ref.repo) &&
    ref.repo !== '.' &&
    ref.repo !== '..' &&
    SHA.test(ref.commitSha);
  if (!valid) throw new Error('Référence de dépôt invalide');
  return `https://codeload.github.com/${ref.owner}/${ref.repo}/tar.gz/${ref.commitSha}`;
}
