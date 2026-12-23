import type { LinkItem } from '@/lib/types';

/** A link as typed into the form. */
export type LinkDraft = { url: string; name: string };

/** The stored form of an https link, or undefined. */
export function cleanUrl(value: string): string | undefined {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Blank rows are dropped; null if any other row is not a usable link. */
export function parseLinks(drafts: LinkDraft[]): LinkItem[] | null {
  const links: LinkItem[] = [];
  for (const draft of drafts) {
    if (!draft.url.trim() && !draft.name.trim()) continue;
    const url = cleanUrl(draft.url);
    if (!url) return null;
    links.push({ url, name: draft.name.trim() || null });
  }
  return links;
}

const DOC_KINDS: Record<string, string> = {
  presentation: 'Google Slides',
  document: 'Google Docs',
  spreadsheets: 'Google Sheets',
  forms: 'Google Forms',
};

export function linkLabel(value: string): string {
  const { hostname, pathname } = new URL(value);
  const host = hostname.replace(/^www\./, '');
  if (host === 'docs.google.com') return DOC_KINDS[pathname.split('/')[1]] ?? 'Google Drive';
  if (host === 'drive.google.com') return 'Google Drive';
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') return 'YouTube';
  if (host === 'github.com') return 'GitHub';
  return host;
}

/** A small preview picture for Google files, YouTube and GitHub repos. Other sites offer none a browser can read. */
export function linkImage(value: string): string | undefined {
  const { hostname, pathname, searchParams } = new URL(value);
  const host = hostname.replace(/^(www|m)\./, '');
  if (host === 'github.com') {
    const [owner, repo] = pathname.split('/').filter(Boolean);
    return repo && `https://opengraph.githubassets.com/1/${owner}/${repo.replace(/\.git$/, '')}`;
  }
  if (host === 'docs.google.com' || host === 'drive.google.com') {
    // /d/e/ is a "publish to web" address, whose id is not the file's.
    const id = /\/d\/(?!e\/)([\w-]+)/.exec(pathname)?.[1];
    return id && `https://drive.google.com/thumbnail?id=${id}&sz=w400`;
  }
  const video =
    host === 'youtu.be' ? pathname.slice(1)
    : host === 'youtube.com' ? searchParams.get('v') ?? /^\/(?:shorts|live|embed)\/([\w-]+)/.exec(pathname)?.[1]
    : undefined;
  return video && /^[\w-]+$/.test(video) ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : undefined;
}
