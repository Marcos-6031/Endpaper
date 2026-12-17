import {
  createEmptyPaperDraft,
  PaperDraft,
  ReferenceType,
  sanitizePaperDraft,
} from '../types/library';

export interface OnlineSearchResult {
  id: string;
  draft: PaperDraft;
  citedByCount?: number;
  source: 'crossref' | 'openalex';
}

export function extractDoiFromInput(raw: string): string | null {
  const cleaned = raw.trim();
  const match = cleaned.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
  if (!match) return null;
  return match[1].replace(/[.,;)\]]+$/, '');
}

export function extractArxivFromInput(raw: string): string | null {
  const cleaned = raw.trim();
  const match = cleaned.match(/(?:arxiv\.org\/(?:abs|pdf)\/|arXiv:|\b)(\d{4}\.\d{4,5}(?:v\d+)?)\b/i);
  if (!match) return null;
  return match[1].replace(/\.pdf$/i, '');
}

function stripXmlTags(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapCrossrefType(typeStr?: string): ReferenceType {
  if (!typeStr) return 'journal';
  const t = typeStr.toLowerCase();
  if (t.includes('proceedings') || t.includes('conference')) return 'conference';
  if (t.includes('posted-content') || t.includes('preprint')) return 'preprint';
  if (t.includes('dissertation') || t.includes('thesis')) return 'thesis';
  if (t.includes('book') || t.includes('monograph')) return 'book';
  if (t.includes('report')) return 'report';
  return 'journal';
}

function mapOpenAlexType(typeStr?: string): ReferenceType {
  if (!typeStr) return 'journal';
  const t = typeStr.toLowerCase();
  if (t.includes('proceeding')) return 'conference';
  if (t.includes('preprint')) return 'preprint';
  if (t.includes('dissertation')) return 'thesis';
  if (t.includes('book')) return 'book';
  if (t.includes('report')) return 'report';
  return 'journal';
}

function reconstructAbstract(invertedIndex?: Record<string, number[]> | null): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 5000) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

export async function lookupByDoi(doiInput: string): Promise<OnlineSearchResult> {
  const doi = extractDoiFromInput(doiInput);
  if (!doi) {
    throw new Error('無法辨識有效的 DOI 格式（例如：10.1038/s41586-021-03819-2）');
  }

  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`在 Crossref 資料庫中找不到 DOI：${doi}`);
    }
    throw new Error(`DOI 查詢失敗（HTTP ${res.status}）`);
  }

  const json = await res.json();
  const msg = json?.message;
  if (!msg) {
    throw new Error('Crossref 回傳格式異常');
  }

  const title = Array.isArray(msg.title) && msg.title[0] ? stripXmlTags(String(msg.title[0])) : doi;
  const authors: string[] = Array.isArray(msg.author)
    ? msg.author
        .map((a: { given?: string; family?: string; name?: string }) => {
          if (a.given && a.family) return `${a.given} ${a.family}`.trim();
          if (a.family) return a.family.trim();
          if (a.name) return a.name.trim();
          return '';
        })
        .filter(Boolean)
    : [];

  const dateParts =
    msg.published?.['date-parts']?.[0] ||
    msg['published-print']?.['date-parts']?.[0] ||
    msg['published-online']?.['date-parts']?.[0] ||
    msg.issued?.['date-parts']?.[0];
  const year = Array.isArray(dateParts) && typeof dateParts[0] === 'number' ? dateParts[0] : 0;

  const journal =
    (Array.isArray(msg['container-title']) && msg['container-title'][0]
      ? String(msg['container-title'][0])
      : '') ||
    (typeof msg.publisher === 'string' ? msg.publisher : '');

  const abstract = typeof msg.abstract === 'string' ? stripXmlTags(msg.abstract) : '';
  const url = typeof msg.URL === 'string' ? msg.URL : `https://doi.org/${doi}`;
  const pdfLink = Array.isArray(msg.link)
    ? msg.link.find(
        (l: { 'content-type'?: string; URL?: string }) =>
          l['content-type']?.includes('pdf') && typeof l.URL === 'string',
      )?.URL || ''
    : '';

  const draft = sanitizePaperDraft(
    createEmptyPaperDraft({
      title,
      authors,
      year,
      journal,
      volume: typeof msg.volume === 'string' ? msg.volume : '',
      issue: typeof msg.issue === 'string' ? msg.issue : '',
      pages: typeof msg.page === 'string' ? msg.page : '',
      doi,
      url,
      pdfUrl: pdfLink,
      referenceType: mapCrossrefType(msg.type),
      abstract,
      tags: Array.isArray(msg.subject) ? msg.subject.slice(0, 6).map(String) : [],
    }),
  );

  return {
    id: `crossref_${doi}`,
    draft,
    citedByCount: typeof msg['is-referenced-by-count'] === 'number' ? msg['is-referenced-by-count'] : undefined,
    source: 'crossref',
  };
}

function parseOpenAlexWork(work: Record<string, any>, fallbackArxiv = ''): OnlineSearchResult {
  const title = typeof work.title === 'string' && work.title.trim() ? stripXmlTags(work.title) : '未命名文獻';
  const authors: string[] = Array.isArray(work.authorships)
    ? work.authorships
        .map((a: { author?: { display_name?: string } }) => a?.author?.display_name || '')
        .filter(Boolean)
    : [];

  const year = typeof work.publication_year === 'number' ? work.publication_year : 0;
  const primaryLoc = work.primary_location || {};
  const source = primaryLoc.source || {};
  const journal = typeof source.display_name === 'string' ? source.display_name : '';
  const biblio = work.biblio || {};
  const pages =
    biblio.first_page && biblio.last_page
      ? `${biblio.first_page}-${biblio.last_page}`
      : biblio.first_page || '';

  const rawDoi = typeof work.doi === 'string' ? work.doi : '';
  const doi = rawDoi.replace(/^https?:\/\/doi\.org\//i, '').trim();
  const arxivId =
    fallbackArxiv ||
    extractArxivFromInput(primaryLoc.landing_page_url || '') ||
    extractArxivFromInput(doi) ||
    '';

  const url =
    (typeof primaryLoc.landing_page_url === 'string' && primaryLoc.landing_page_url) ||
    (doi ? `https://doi.org/${doi}` : '') ||
    (arxivId ? `https://arxiv.org/abs/${arxivId}` : '');

  const pdfUrl =
    (typeof work.open_access?.oa_url === 'string' && work.open_access.oa_url.toLowerCase().includes('pdf')
      ? work.open_access.oa_url
      : '') ||
    (typeof primaryLoc.pdf_url === 'string' ? primaryLoc.pdf_url : '') ||
    (arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : '');

  const abstract = reconstructAbstract(work.abstract_inverted_index);

  const tags: string[] = Array.isArray(work.concepts)
    ? work.concepts
        .slice(0, 5)
        .map((c: { display_name?: string }) => c?.display_name || '')
        .filter(Boolean)
    : [];

  const draft = sanitizePaperDraft(
    createEmptyPaperDraft({
      title,
      authors,
      year,
      journal: journal || (arxivId ? 'arXiv Preprint' : ''),
      volume: typeof biblio.volume === 'string' ? biblio.volume : '',
      issue: typeof biblio.issue === 'string' ? biblio.issue : '',
      pages,
      doi,
      arxivId,
      url,
      pdfUrl,
      referenceType: arxivId && !journal ? 'preprint' : mapOpenAlexType(work.type),
      abstract,
      tags,
    }),
  );

  return {
    id: String(work.id || `oa_${Date.now()}_${Math.random()}`),
    draft,
    citedByCount: typeof work.cited_by_count === 'number' ? work.cited_by_count : undefined,
    source: 'openalex',
  };
}

export async function lookupByArxiv(arxivInput: string): Promise<OnlineSearchResult> {
  const arxivId = extractArxivFromInput(arxivInput);
  if (!arxivId) {
    throw new Error('無法辨識有效的 arXiv 編號（例如：1706.03762）');
  }
  const cleanBaseId = arxivId.replace(/v\d+$/i, '');

  // First try Crossref via arXiv's canonical DOI 10.48550/arXiv.<id>
  try {
    const cr = await lookupByDoi(`10.48550/arXiv.${cleanBaseId}`);
    return {
      ...cr,
      draft: sanitizePaperDraft({
        ...cr.draft,
        arxivId,
        pdfUrl: cr.draft.pdfUrl || `https://arxiv.org/pdf/${arxivId}.pdf`,
        url: cr.draft.url || `https://arxiv.org/abs/${arxivId}`,
        referenceType: cr.draft.journal ? cr.draft.referenceType : 'preprint',
        journal: cr.draft.journal || 'arXiv Preprint',
      }),
    };
  } catch {
    // Fallback to OpenAlex search for this arXiv identifier
    const res = await fetch(
      `https://api.openalex.org/works?search=${encodeURIComponent(cleanBaseId)}&per-page=3`,
    );
    if (!res.ok) {
      throw new Error(`arXiv 查詢失敗（HTTP ${res.status}）`);
    }
    const json = await res.json();
    const first = Array.isArray(json?.results) ? json.results[0] : null;
    if (!first) {
      throw new Error(`找不到 arXiv:${arxivId} 的書目資料`);
    }
    return parseOpenAlexWork(first, arxivId);
  }
}

export async function searchOnlinePapers(queryText: string): Promise<OnlineSearchResult[]> {
  const q = queryText.trim();
  if (!q) return [];

  // Direct DOI match
  const doi = extractDoiFromInput(q);
  if (doi) {
    const item = await lookupByDoi(doi);
    return [item];
  }

  // Direct arXiv match
  const arxiv = extractArxivFromInput(q);
  if (arxiv) {
    const item = await lookupByArxiv(arxiv);
    return [item];
  }

  // General scholarly search via OpenAlex
  const res = await fetch(
    `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=8&sort=relevance_score:desc`,
  );
  if (!res.ok) {
    throw new Error(`線上期刊檢索失敗（HTTP ${res.status}）`);
  }
  const json = await res.json();
  const results = Array.isArray(json?.results) ? json.results : [];
  return results.map((w: Record<string, any>) => parseOpenAlexWork(w));
}
