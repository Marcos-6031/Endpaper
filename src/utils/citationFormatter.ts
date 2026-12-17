import { CitationStyle, PaperReference } from '../types/library';

function splitAuthorName(fullName: string): { first: string; last: string; isCjk: boolean } {
  const clean = fullName.trim();
  const isCjk = /[\u4e00-\u9fff]/.test(clean);
  if (isCjk) {
    return { first: '', last: clean, isCjk: true };
  }
  if (clean.includes(',')) {
    const [last, first] = clean.split(',').map((s) => s.trim());
    return { first: first || '', last: last || clean, isCjk: false };
  }
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0], isCjk: false };
  const last = parts[parts.length - 1];
  const first = parts.slice(0, -1).join(' ');
  return { first, last, isCjk: false };
}

function toInitials(first: string): string {
  return first
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');
}

function formatApaAuthor(name: string): string {
  const { first, last, isCjk } = splitAuthorName(name);
  if (isCjk || !first) return last;
  return `${last}, ${toInitials(first)}`;
}

function formatIeeeAuthor(name: string): string {
  const { first, last, isCjk } = splitAuthorName(name);
  if (isCjk || !first) return last;
  return `${toInitials(first)} ${last}`;
}

function formatMlaFirstAuthor(name: string): string {
  const { first, last, isCjk } = splitAuthorName(name);
  if (isCjk || !first) return last;
  return `${last}, ${first}`;
}

export function formatShortAuthors(authors: string[]): string {
  if (!authors.length) return '未知作者';
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]} & ${authors[1]}`;
  const first = splitAuthorName(authors[0]);
  return `${first.last} et al.`;
}

export function formatInTextCitation(paper: PaperReference, style: CitationStyle): string {
  const year = paper.year > 0 ? String(paper.year) : 'n.d.';
  const authors = paper.authors;

  if (style === 'ieee') {
    return '[1]';
  }

  if (!authors.length) {
    const shortTitle = paper.title.split(/\s+/).slice(0, 3).join(' ');
    return style === 'mla9' ? `("${shortTitle}")` : `(${shortTitle}, ${year})`;
  }

  const firstLast = splitAuthorName(authors[0]).last;
  if (style === 'mla9') {
    if (authors.length === 1) return `(${firstLast})`;
    if (authors.length === 2) return `(${firstLast} and ${splitAuthorName(authors[1]).last})`;
    return `(${firstLast} et al.)`;
  }

  if (style === 'gbt7714') {
    return `[1] (${firstLast}${authors.length > 1 ? ' 等' : ''}, ${year})`;
  }

  // APA 7th & Chicago 17th
  if (authors.length === 1) return `(${firstLast}, ${year})`;
  if (authors.length === 2) {
    const sep = style === 'apa7' ? '&' : 'and';
    return `(${firstLast} ${sep} ${splitAuthorName(authors[1]).last}, ${year})`;
  }
  return `(${firstLast} et al., ${year})`;
}

export function formatCitation(paper: PaperReference, style: CitationStyle): string {
  const yearStr = paper.year > 0 ? String(paper.year) : 'n.d.';
  const doiUrl = paper.doi ? `https://doi.org/${paper.doi}` : paper.url;

  switch (style) {
    case 'apa7': {
      let authorStr = '';
      if (paper.authors.length === 1) {
        authorStr = formatApaAuthor(paper.authors[0]);
      } else if (paper.authors.length > 1 && paper.authors.length <= 20) {
        const formatted = paper.authors.map(formatApaAuthor);
        authorStr = `${formatted.slice(0, -1).join(', ')}, & ${formatted[formatted.length - 1]}`;
      } else if (paper.authors.length > 20) {
        const first19 = paper.authors.slice(0, 19).map(formatApaAuthor).join(', ');
        authorStr = `${first19}, ... ${formatApaAuthor(paper.authors[paper.authors.length - 1])}`;
      }
      const volIssue = paper.volume
        ? paper.issue
          ? `${paper.volume}(${paper.issue})`
          : paper.volume
        : '';
      const venuePart = [paper.journal, volIssue, paper.pages].filter(Boolean).join(', ');
      return [
        authorStr ? `${authorStr} (${yearStr}).` : `(${yearStr}).`,
        `${paper.title}.`,
        venuePart ? `${venuePart}.` : '',
        doiUrl,
      ]
        .filter(Boolean)
        .join(' ');
    }

    case 'ieee': {
      let authorStr = '';
      if (paper.authors.length === 1) {
        authorStr = formatIeeeAuthor(paper.authors[0]);
      } else if (paper.authors.length <= 6) {
        const formatted = paper.authors.map(formatIeeeAuthor);
        authorStr = `${formatted.slice(0, -1).join(', ')}, and ${formatted[formatted.length - 1]}`;
      } else {
        authorStr = `${formatIeeeAuthor(paper.authors[0])} et al.`;
      }
      const parts: string[] = [];
      if (authorStr) parts.push(`${authorStr},`);
      parts.push(`"${paper.title},"`);
      if (paper.journal) parts.push(`${paper.journal},`);
      if (paper.volume) parts.push(`vol. ${paper.volume},`);
      if (paper.issue) parts.push(`no. ${paper.issue},`);
      if (paper.pages) parts.push(`pp. ${paper.pages},`);
      if (paper.year > 0) parts.push(`${paper.year}.`);
      if (paper.doi) parts.push(`doi: ${paper.doi}.`);
      return parts.join(' ');
    }

    case 'mla9': {
      let authorStr = '';
      if (paper.authors.length === 1) {
        authorStr = `${formatMlaFirstAuthor(paper.authors[0])}.`;
      } else if (paper.authors.length === 2) {
        authorStr = `${formatMlaFirstAuthor(paper.authors[0])}, and ${paper.authors[1]}.`;
      } else if (paper.authors.length > 2) {
        authorStr = `${formatMlaFirstAuthor(paper.authors[0])}, et al.`;
      }
      const venueBits = [
        paper.journal,
        paper.volume ? `vol. ${paper.volume}` : '',
        paper.issue ? `no. ${paper.issue}` : '',
        paper.year > 0 ? String(paper.year) : '',
        paper.pages ? `pp. ${paper.pages}` : '',
      ].filter(Boolean);
      return [authorStr, `"${paper.title}."`, venueBits.length ? `${venueBits.join(', ')}.` : '', doiUrl]
        .filter(Boolean)
        .join(' ');
    }

    case 'chicago17': {
      let authorStr = '';
      if (paper.authors.length === 1) {
        authorStr = `${formatMlaFirstAuthor(paper.authors[0])}.`;
      } else if (paper.authors.length === 2) {
        authorStr = `${formatMlaFirstAuthor(paper.authors[0])}, and ${paper.authors[1]}.`;
      } else if (paper.authors.length > 2) {
        const first = formatMlaFirstAuthor(paper.authors[0]);
        const rest = paper.authors.slice(1, 3);
        authorStr =
          paper.authors.length <= 3
            ? `${first}, ${rest.slice(0, -1).join(', ')}${rest.length > 1 ? ', and ' : 'and '}${rest[rest.length - 1]}.`
            : `${first}, et al.`;
      }
      const volIssue = paper.volume
        ? paper.issue
          ? `${paper.volume}, no. ${paper.issue}`
          : paper.volume
        : '';
      const details = [
        paper.journal,
        volIssue,
        paper.year > 0 ? `(${paper.year})` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const withPages = paper.pages ? `${details}: ${paper.pages}.` : details ? `${details}.` : '';
      return [authorStr, `"${paper.title}."`, withPages, doiUrl].filter(Boolean).join(' ');
    }

    case 'gbt7714': {
      const typeCode =
        paper.referenceType === 'conference'
          ? 'C'
          : paper.referenceType === 'thesis'
            ? 'D'
            : paper.referenceType === 'book'
              ? 'M'
              : paper.referenceType === 'report'
                ? 'R'
                : 'J';
      const authorStr =
        paper.authors.length > 3
          ? `${paper.authors.slice(0, 3).join(', ')}, 等`
          : paper.authors.join(', ');
      const volIssue = paper.volume
        ? paper.issue
          ? `${paper.volume}(${paper.issue})`
          : paper.volume
        : '';
      const loc = [
        paper.journal,
        paper.year > 0 ? String(paper.year) : '',
        volIssue,
      ]
        .filter(Boolean)
        .join(', ');
      const pagePart = paper.pages ? `: ${paper.pages}` : '';
      return [
        authorStr ? `${authorStr}.` : '',
        `${paper.title}[${typeCode}].`,
        loc ? `${loc}${pagePart}.` : '',
        paper.doi ? `DOI:${paper.doi}.` : '',
      ]
        .filter(Boolean)
        .join(' ');
    }
  }
}

export interface DuplicateCluster {
  reason: string;
  papers: PaperReference[];
}

export function findDuplicateGroups(papers: PaperReference[]): DuplicateCluster[] {
  const active = papers.filter((p) => !p.trashed);
  const byDoi = new Map<string, PaperReference[]>();
  const byTitle = new Map<string, PaperReference[]>();

  for (const p of active) {
    const cleanDoi = p.doi.trim().toLowerCase();
    if (cleanDoi) {
      const arr = byDoi.get(cleanDoi) || [];
      arr.push(p);
      byDoi.set(cleanDoi, arr);
    }
    const normTitle = p.title
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    if (normTitle.length >= 6) {
      const arr = byTitle.get(normTitle) || [];
      arr.push(p);
      byTitle.set(normTitle, arr);
    }
  }

  const seenIds = new Set<string>();
  const clusters: DuplicateCluster[] = [];

  for (const [doi, list] of byDoi.entries()) {
    if (list.length > 1) {
      clusters.push({ reason: `相同 DOI（${doi}）`, papers: list });
      list.forEach((p) => seenIds.add(p.id));
    }
  }

  for (const [, list] of byTitle.entries()) {
    const remaining = list.filter((p) => !seenIds.has(p.id));
    if (remaining.length > 1) {
      clusters.push({ reason: '標題完全相同', papers: remaining });
    }
  }

  return clusters;
}
