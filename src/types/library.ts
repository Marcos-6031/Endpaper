export type ReferenceType = 'journal' | 'conference' | 'preprint' | 'thesis' | 'book' | 'report';
export type ReadingStatus = 'unread' | 'reading' | 'read';
export type CitationStyle = 'apa7' | 'ieee' | 'mla9' | 'chicago17' | 'gbt7714';

export interface PaperNotes {
  researchQuestion: string;
  methodology: string;
  keyFindings: string;
  personalNotes: string;
}

export interface PaperExcerpt {
  id: string;
  page: string;
  quote: string;
  comment: string;
}

export interface PaperTranslation {
  titleZh: string;
  abstractZh: string;
  fullTextZh: string;
}

export interface PaperReference {
  id: string;
  ownerId: string;
  title: string;
  authors: string[];
  year: number;
  journal: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  arxivId: string;
  url: string;
  referenceType: ReferenceType;
  abstract: string;
  tags: string[];
  groupIds: string[];
  status: ReadingStatus;
  starred: boolean;
  rating: number;
  trashed: boolean;
  pdfFileName: string;
  pdfUrl: string;
  citeKey: string;
  notes: PaperNotes;
  excerpts: PaperExcerpt[];
  translation: PaperTranslation;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReferenceGroup {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  defaultCitationStyle: CitationStyle;
  seededDemo: boolean;
}

export type PaperDraft = Omit<PaperReference, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>;

/**
 * Verbatim validation limits synchronized with firebase-blueprint.json and firestore.rules
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  PHOTO_URL_MAX: 1000,
  GROUP_NAME_MAX: 80,
  GROUP_DESC_MAX: 300,
  TITLE_MAX: 500,
  AUTHORS_MAX_ITEMS: 50,
  AUTHOR_NAME_MAX: 120,
  JOURNAL_MAX: 300,
  VOLUME_MAX: 50,
  ISSUE_MAX: 50,
  PAGES_MAX: 50,
  DOI_MAX: 200,
  ARXIV_MAX: 100,
  URL_MAX: 1000,
  ABSTRACT_MAX: 15000,
  TAGS_MAX_ITEMS: 20,
  TAG_MAX: 60,
  GROUP_IDS_MAX_ITEMS: 20,
  PDF_FILENAME_MAX: 260,
  PDF_URL_MAX: 1000,
  CITE_KEY_MAX: 120,
  NOTE_FIELD_MAX: 8000,
  EXCERPTS_MAX_ITEMS: 30,
  EXCERPT_PAGE_MAX: 40,
  EXCERPT_QUOTE_MAX: 2000,
  EXCERPT_COMMENT_MAX: 1000,
  TRANSLATED_TITLE_MAX: 600,
  TRANSLATED_ABSTRACT_MAX: 20000,
  TRANSLATED_FULLTEXT_MAX: 60000,
} as const;

export const REFERENCE_TYPE_LABELS: Record<ReferenceType, string> = {
  journal: '期刊論文',
  conference: '會議論文',
  preprint: '預印本',
  thesis: '學位論文',
  book: '專書 / 章節',
  report: '技術報告',
};

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  unread: '未讀',
  reading: '閱讀中',
  read: '已讀完',
};

export const CITATION_STYLE_LABELS: Record<CitationStyle, string> = {
  apa7: 'APA 7th',
  ieee: 'IEEE',
  mla9: 'MLA 9th',
  chicago17: 'Chicago 17th',
  gbt7714: 'GB/T 7714',
};

export const ALLOWED_REFERENCE_TYPES: ReferenceType[] = [
  'journal',
  'conference',
  'preprint',
  'thesis',
  'book',
  'report',
];

export const ALLOWED_READING_STATUSES: ReadingStatus[] = ['unread', 'reading', 'read'];
export const ALLOWED_CITATION_STYLES: CitationStyle[] = ['apa7', 'ieee', 'mla9', 'chicago17', 'gbt7714'];

function clampStr(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

export function generateCiteKey(title: string, authors: string[], year: number): string {
  const firstAuthor = (authors[0] || 'ref').trim();
  const surnamePart = firstAuthor.includes(',')
    ? firstAuthor.split(',')[0]
    : firstAuthor.split(/\s+/).pop() || 'ref';
  const cleanAuthor = surnamePart.toLowerCase().replace(/[^a-z0-9]/g, '') || 'ref';
  const yearPart = year >= 1000 && year <= 2100 ? String(year) : 'nd';
  const firstWord = (title || 'paper')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .find((w) => w.length > 3 && !['the', 'and', 'for', 'with', 'from', 'that', 'this', 'into'].includes(w)) || 'work';
  return `${cleanAuthor}${yearPart}${firstWord}`.slice(0, SCHEMA_LIMITS.CITE_KEY_MAX);
}

export function createEmptyPaperDraft(overrides: Partial<PaperDraft> = {}): PaperDraft {
  const title = overrides.title ?? '';
  const authors = overrides.authors ?? [];
  const year = overrides.year ?? new Date().getFullYear();
  return {
    title,
    authors,
    year,
    journal: '',
    volume: '',
    issue: '',
    pages: '',
    doi: '',
    arxivId: '',
    url: '',
    referenceType: 'journal',
    abstract: '',
    tags: [],
    groupIds: [],
    status: 'unread',
    starred: false,
    rating: 0,
    trashed: false,
    pdfFileName: '',
    pdfUrl: '',
    citeKey: overrides.citeKey || (title ? generateCiteKey(title, authors, year) : ''),
    notes: {
      researchQuestion: '',
      methodology: '',
      keyFindings: '',
      personalNotes: '',
    },
    excerpts: [],
    translation: {
      titleZh: '',
      abstractZh: '',
      fullTextZh: '',
    },
    ...overrides,
  };
}

export function sanitizePaperDraft(input: Partial<PaperDraft>): PaperDraft {
  const rawTitle = clampStr(input.title, SCHEMA_LIMITS.TITLE_MAX);
  const title = rawTitle.length > 0 ? rawTitle : '未命名文獻';
  const authors = Array.isArray(input.authors)
    ? input.authors
        .map((a) => clampStr(a, SCHEMA_LIMITS.AUTHOR_NAME_MAX))
        .filter((a) => a.length > 0)
        .slice(0, SCHEMA_LIMITS.AUTHORS_MAX_ITEMS)
    : [];
  const numericYear = typeof input.year === 'number' && Number.isFinite(input.year) ? Math.round(input.year) : 0;
  const year = numericYear === 0 || (numericYear >= 1000 && numericYear <= 2100) ? numericYear : 0;
  const referenceType: ReferenceType = ALLOWED_REFERENCE_TYPES.includes(input.referenceType as ReferenceType)
    ? (input.referenceType as ReferenceType)
    : 'journal';
  const status: ReadingStatus = ALLOWED_READING_STATUSES.includes(input.status as ReadingStatus)
    ? (input.status as ReadingStatus)
    : 'unread';
  const ratingNum = typeof input.rating === 'number' && Number.isFinite(input.rating) ? Math.round(input.rating) : 0;
  const rating = Math.max(0, Math.min(5, ratingNum));

  const tags = Array.isArray(input.tags)
    ? Array.from(
        new Set(
          input.tags
            .map((t) => clampStr(t, SCHEMA_LIMITS.TAG_MAX))
            .filter((t) => t.length > 0),
        ),
      ).slice(0, SCHEMA_LIMITS.TAGS_MAX_ITEMS)
    : [];

  const groupIds = Array.isArray(input.groupIds)
    ? Array.from(
        new Set(
          input.groupIds
            .map((g) => clampStr(g, SCHEMA_LIMITS.ID_MAX))
            .filter((g) => g.length > 0 && SCHEMA_LIMITS.ID_PATTERN.test(g)),
        ),
      ).slice(0, SCHEMA_LIMITS.GROUP_IDS_MAX_ITEMS)
    : [];

  const notes: PaperNotes = {
    researchQuestion: clampStr(input.notes?.researchQuestion, SCHEMA_LIMITS.NOTE_FIELD_MAX),
    methodology: clampStr(input.notes?.methodology, SCHEMA_LIMITS.NOTE_FIELD_MAX),
    keyFindings: clampStr(input.notes?.keyFindings, SCHEMA_LIMITS.NOTE_FIELD_MAX),
    personalNotes: clampStr(input.notes?.personalNotes, SCHEMA_LIMITS.NOTE_FIELD_MAX),
  };

  const excerpts: PaperExcerpt[] = Array.isArray(input.excerpts)
    ? input.excerpts
        .filter((e) => e && typeof e === 'object')
        .map((e, idx) => ({
          id: clampStr(e.id, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `ex_${idx}_${Date.now()}`,
          page: clampStr(e.page, SCHEMA_LIMITS.EXCERPT_PAGE_MAX),
          quote: clampStr(e.quote, SCHEMA_LIMITS.EXCERPT_QUOTE_MAX),
          comment: clampStr(e.comment, SCHEMA_LIMITS.EXCERPT_COMMENT_MAX),
        }))
        .filter((e) => e.quote.length > 0 || e.comment.length > 0)
        .slice(0, SCHEMA_LIMITS.EXCERPTS_MAX_ITEMS)
    : [];

  const citeKeyRaw = clampStr(input.citeKey, SCHEMA_LIMITS.CITE_KEY_MAX);
  const citeKey = citeKeyRaw || generateCiteKey(title, authors, year);

  return {
    title,
    authors,
    year,
    journal: clampStr(input.journal, SCHEMA_LIMITS.JOURNAL_MAX),
    volume: clampStr(input.volume, SCHEMA_LIMITS.VOLUME_MAX),
    issue: clampStr(input.issue, SCHEMA_LIMITS.ISSUE_MAX),
    pages: clampStr(input.pages, SCHEMA_LIMITS.PAGES_MAX),
    doi: clampStr(input.doi, SCHEMA_LIMITS.DOI_MAX),
    arxivId: clampStr(input.arxivId, SCHEMA_LIMITS.ARXIV_MAX),
    url: clampStr(input.url, SCHEMA_LIMITS.URL_MAX),
    referenceType,
    abstract: clampStr(input.abstract, SCHEMA_LIMITS.ABSTRACT_MAX),
    tags,
    groupIds,
    status,
    starred: Boolean(input.starred),
    rating,
    trashed: Boolean(input.trashed),
    pdfFileName: clampStr(input.pdfFileName, SCHEMA_LIMITS.PDF_FILENAME_MAX),
    pdfUrl: clampStr(input.pdfUrl, SCHEMA_LIMITS.PDF_URL_MAX),
    citeKey,
    notes,
    excerpts,
    translation: {
      titleZh: clampStr(input.translation?.titleZh, SCHEMA_LIMITS.TRANSLATED_TITLE_MAX),
      abstractZh: clampStr(input.translation?.abstractZh, SCHEMA_LIMITS.TRANSLATED_ABSTRACT_MAX),
      fullTextZh: clampStr(input.translation?.fullTextZh, SCHEMA_LIMITS.TRANSLATED_FULLTEXT_MAX),
    },
  };
}

export function sanitizeGroupPayload(name: string, description: string, sortOrder: number) {
  const cleanName = clampStr(name, SCHEMA_LIMITS.GROUP_NAME_MAX);
  return {
    name: cleanName || '未命名群組',
    description: clampStr(description, SCHEMA_LIMITS.GROUP_DESC_MAX),
    sortOrder: Number.isFinite(sortOrder) ? Math.round(sortOrder) : 0,
  };
}

export function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
