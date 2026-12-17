import {
  createEmptyPaperDraft,
  PaperDraft,
  PaperReference,
  ReferenceType,
  sanitizePaperDraft,
} from '../types/library';

function cleanBibValue(raw: string): string {
  let val = raw.trim();
  if ((val.startsWith('{') && val.endsWith('}')) || (val.startsWith('"') && val.endsWith('"'))) {
    val = val.slice(1, -1);
  }
  return val
    .replace(/\{([^{}]*)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAuthorName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes(',')) {
    const [last, first] = trimmed.split(',').map((s) => s.trim());
    if (first && last) return `${first} ${last}`;
    return last || first || trimmed;
  }
  return trimmed;
}

function mapBibType(entryType: string): ReferenceType {
  const t = entryType.toLowerCase();
  if (t === 'article') return 'journal';
  if (t === 'inproceedings' || t === 'conference' || t === 'proceedings') return 'conference';
  if (t === 'phdthesis' || t === 'mastersthesis') return 'thesis';
  if (t === 'book' || t === 'inbook' || t === 'incollection') return 'book';
  if (t === 'techreport') return 'report';
  if (t === 'misc' || t === 'unpublished') return 'preprint';
  return 'journal';
}

export function parseBibTeX(text: string): PaperDraft[] {
  const entries: PaperDraft[] = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    const atIdx = text.indexOf('@', i);
    if (atIdx === -1) break;
    const openBrace = text.indexOf('{', atIdx);
    if (openBrace === -1) break;

    const entryType = text.slice(atIdx + 1, openBrace).trim().toLowerCase();
    if (entryType === 'comment' || entryType === 'preamble' || entryType === 'string') {
      i = openBrace + 1;
      continue;
    }

    // Find matching closing brace
    let depth = 0;
    let endIdx = -1;
    for (let j = openBrace; j < len; j++) {
      if (text[j] === '{') depth++;
      else if (text[j] === '}') {
        depth--;
        if (depth === 0) {
          endIdx = j;
          break;
        }
      }
    }
    if (endIdx === -1) break;

    const body = text.slice(openBrace + 1, endIdx);
    i = endIdx + 1;

    const firstComma = body.indexOf(',');
    if (firstComma === -1) continue;
    const citeKey = body.slice(0, firstComma).trim();
    const fieldsStr = body.slice(firstComma + 1);

    const fields: Record<string, string> = {};
    let pos = 0;
    while (pos < fieldsStr.length) {
      while (pos < fieldsStr.length && /[\s,]/.test(fieldsStr[pos])) pos++;
      if (pos >= fieldsStr.length) break;

      const eqIdx = fieldsStr.indexOf('=', pos);
      if (eqIdx === -1) break;
      const key = fieldsStr.slice(pos, eqIdx).trim().toLowerCase();
      pos = eqIdx + 1;
      while (pos < fieldsStr.length && /\s/.test(fieldsStr[pos])) pos++;
      if (pos >= fieldsStr.length) break;

      let value = '';
      if (fieldsStr[pos] === '{') {
        let d = 0;
        const start = pos;
        while (pos < fieldsStr.length) {
          if (fieldsStr[pos] === '{') d++;
          else if (fieldsStr[pos] === '}') {
            d--;
            if (d === 0) {
              pos++;
              break;
            }
          }
          pos++;
        }
        value = fieldsStr.slice(start, pos);
      } else if (fieldsStr[pos] === '"') {
        const start = pos;
        pos++;
        while (pos < fieldsStr.length) {
          if (fieldsStr[pos] === '"' && fieldsStr[pos - 1] !== '\\') {
            pos++;
            break;
          }
          pos++;
        }
        value = fieldsStr.slice(start, pos);
      } else {
        const start = pos;
        while (pos < fieldsStr.length && fieldsStr[pos] !== ',' && fieldsStr[pos] !== '\n') {
          pos++;
        }
        value = fieldsStr.slice(start, pos);
      }
      if (key) {
        fields[key] = cleanBibValue(value);
      }
    }

    const authors = fields.author
      ? fields.author
          .split(/\s+and\s+/i)
          .map(normalizeAuthorName)
          .filter(Boolean)
      : [];

    const year = fields.year ? Number(fields.year.match(/\d{4}/)?.[0] || 0) : 0;
    const keywords = fields.keywords
      ? fields.keywords
          .split(/[;,]/)
          .map((k) => k.trim())
          .filter(Boolean)
      : [];

    const draft = sanitizePaperDraft(
      createEmptyPaperDraft({
        title: fields.title || '未命名文獻',
        authors,
        year,
        journal: fields.journal || fields.booktitle || fields.publisher || fields.school || '',
        volume: fields.volume || '',
        issue: fields.number || '',
        pages: (fields.pages || '').replace(/--/g, '-'),
        doi: (fields.doi || '').replace(/^https?:\/\/doi\.org\//i, ''),
        arxivId: fields.eprint || '',
        url: fields.url || '',
        referenceType: mapBibType(entryType),
        abstract: fields.abstract || '',
        tags: keywords,
        citeKey,
      }),
    );

    entries.push(draft);
  }

  return entries;
}

function mapRisType(ty: string): ReferenceType {
  const t = ty.trim().toUpperCase();
  if (t === 'JOUR' || t === 'EJOUR') return 'journal';
  if (t === 'CONF' || t === 'CPAPER') return 'conference';
  if (t === 'THES') return 'thesis';
  if (t === 'BOOK' || t === 'CHAP' || t === 'EBOOK') return 'book';
  if (t === 'RPRT') return 'report';
  if (t === 'UNPB' || t === 'ELEC') return 'preprint';
  return 'journal';
}

export function parseRIS(text: string): PaperDraft[] {
  const lines = text.split(/\r?\n/);
  const entries: PaperDraft[] = [];
  let current: {
    type: ReferenceType;
    title: string;
    authors: string[];
    year: number;
    journal: string;
    volume: string;
    issue: string;
    startPage: string;
    endPage: string;
    doi: string;
    url: string;
    abstract: string;
    tags: string[];
  } | null = null;

  const flush = () => {
    if (!current || !current.title) return;
    const pages =
      current.startPage && current.endPage
        ? `${current.startPage}-${current.endPage}`
        : current.startPage || current.endPage;
    entries.push(
      sanitizePaperDraft(
        createEmptyPaperDraft({
          title: current.title,
          authors: current.authors,
          year: current.year,
          journal: current.journal,
          volume: current.volume,
          issue: current.issue,
          pages,
          doi: current.doi.replace(/^https?:\/\/doi\.org\//i, ''),
          url: current.url,
          referenceType: current.type,
          abstract: current.abstract,
          tags: current.tags,
        }),
      ),
    );
    current = null;
  };

  for (const line of lines) {
    const match = line.match(/^([A-Z0-9]{2})\s{1,2}-\s?(.*)$/);
    if (!match) continue;
    const [, tag, rawVal] = match;
    const val = rawVal.trim();

    if (tag === 'TY') {
      if (current) flush();
      current = {
        type: mapRisType(val),
        title: '',
        authors: [],
        year: 0,
        journal: '',
        volume: '',
        issue: '',
        startPage: '',
        endPage: '',
        doi: '',
        url: '',
        abstract: '',
        tags: [],
      };
      continue;
    }

    if (tag === 'ER') {
      flush();
      continue;
    }

    if (!current) continue;

    switch (tag) {
      case 'TI':
      case 'T1':
        if (!current.title) current.title = val;
        break;
      case 'AU':
      case 'A1':
        current.authors.push(normalizeAuthorName(val));
        break;
      case 'JO':
      case 'JF':
      case 'T2':
      case 'JA':
        if (!current.journal) current.journal = val;
        break;
      case 'PY':
      case 'Y1':
      case 'DA': {
        const y = val.match(/\d{4}/)?.[0];
        if (y && !current.year) current.year = Number(y);
        break;
      }
      case 'VL':
        current.volume = val;
        break;
      case 'IS':
        current.issue = val;
        break;
      case 'SP':
        current.startPage = val;
        break;
      case 'EP':
        current.endPage = val;
        break;
      case 'DO':
        current.doi = val;
        break;
      case 'UR':
        if (!current.url) current.url = val;
        break;
      case 'AB':
      case 'N2':
        current.abstract = current.abstract ? `${current.abstract} ${val}` : val;
        break;
      case 'KW':
        if (val) current.tags.push(val);
        break;
      default:
        break;
    }
  }
  flush();
  return entries;
}

export function parseEndNoteTagged(text: string): PaperDraft[] {
  const blocks = text.split(/\r?\n\s*\r?\n/);
  const entries: PaperDraft[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter((l) => /^%[0-9A-Z]\s/.test(l));
    if (lines.length === 0) continue;

    let title = '';
    const authors: string[] = [];
    let year = 0;
    let journal = '';
    let volume = '';
    let issue = '';
    let pages = '';
    let doi = '';
    let url = '';
    let abstract = '';
    const tags: string[] = [];
    let refType: ReferenceType = 'journal';

    for (const line of lines) {
      const tag = line.slice(0, 2);
      const val = line.slice(3).trim();
      switch (tag) {
        case '%0': {
          const lower = val.toLowerCase();
          if (lower.includes('conference')) refType = 'conference';
          else if (lower.includes('thesis')) refType = 'thesis';
          else if (lower.includes('book')) refType = 'book';
          else if (lower.includes('report')) refType = 'report';
          else refType = 'journal';
          break;
        }
        case '%T':
          title = val;
          break;
        case '%A':
          authors.push(normalizeAuthorName(val));
          break;
        case '%J':
        case '%B':
          if (!journal) journal = val;
          break;
        case '%D': {
          const y = val.match(/\d{4}/)?.[0];
          if (y) year = Number(y);
          break;
        }
        case '%V':
          volume = val;
          break;
        case '%N':
          issue = val;
          break;
        case '%P':
          pages = val;
          break;
        case '%R':
          doi = val;
          break;
        case '%U':
          url = val;
          break;
        case '%X':
          abstract = val;
          break;
        case '%K':
          val
            .split(/[;,]/)
            .map((k) => k.trim())
            .filter(Boolean)
            .forEach((k) => tags.push(k));
          break;
        default:
          break;
      }
    }

    if (title) {
      entries.push(
        sanitizePaperDraft(
          createEmptyPaperDraft({
            title,
            authors,
            year,
            journal,
            volume,
            issue,
            pages,
            doi,
            url,
            referenceType: refType,
            abstract,
            tags,
          }),
        ),
      );
    }
  }
  return entries;
}

export function parseReferenceImportText(text: string): { format: 'bibtex' | 'ris' | 'enw' | 'unknown'; entries: PaperDraft[] } {
  const trimmed = text.trim();
  if (!trimmed) return { format: 'unknown', entries: [] };
  if (/^@\w+\s*\{/m.test(trimmed)) {
    return { format: 'bibtex', entries: parseBibTeX(trimmed) };
  }
  if (/^TY\s{1,2}-/m.test(trimmed)) {
    return { format: 'ris', entries: parseRIS(trimmed) };
  }
  if (/^%0\s+/m.test(trimmed) || /^%T\s+/m.test(trimmed)) {
    return { format: 'enw', entries: parseEndNoteTagged(trimmed) };
  }
  return { format: 'unknown', entries: [] };
}

function toBibEntryType(refType: ReferenceType): string {
  switch (refType) {
    case 'conference':
      return 'inproceedings';
    case 'thesis':
      return 'phdthesis';
    case 'book':
      return 'book';
    case 'report':
      return 'techreport';
    case 'preprint':
      return 'misc';
    default:
      return 'article';
  }
}

export function exportToBibTeX(papers: PaperReference[]): string {
  return papers
    .map((p) => {
      const entryType = toBibEntryType(p.referenceType);
      const key = p.citeKey || `ref_${p.id}`;
      const lines: string[] = [`@${entryType}{${key},`];
      lines.push(`  title = {${p.title}},`);
      if (p.authors.length > 0) {
        lines.push(`  author = {${p.authors.join(' and ')}},`);
      }
      if (p.year > 0) {
        lines.push(`  year = {${p.year}},`);
      }
      if (p.journal) {
        const field = p.referenceType === 'conference' ? 'booktitle' : 'journal';
        lines.push(`  ${field} = {${p.journal}},`);
      }
      if (p.volume) lines.push(`  volume = {${p.volume}},`);
      if (p.issue) lines.push(`  number = {${p.issue}},`);
      if (p.pages) lines.push(`  pages = {${p.pages.replace('-', '--')}},`);
      if (p.doi) lines.push(`  doi = {${p.doi}},`);
      if (p.arxivId) lines.push(`  eprint = {${p.arxivId}},`);
      if (p.url) lines.push(`  url = {${p.url}},`);
      if (p.tags.length > 0) lines.push(`  keywords = {${p.tags.join(', ')}},`);
      if (p.abstract) lines.push(`  abstract = {${p.abstract.replace(/\n/g, ' ')}},`);
      lines.push('}');
      return lines.join('\n');
    })
    .join('\n\n');
}

function toRisEntryType(refType: ReferenceType): string {
  switch (refType) {
    case 'conference':
      return 'CONF';
    case 'thesis':
      return 'THES';
    case 'book':
      return 'BOOK';
    case 'report':
      return 'RPRT';
    case 'preprint':
      return 'UNPB';
    default:
      return 'JOUR';
  }
}

export function exportToRIS(papers: PaperReference[]): string {
  return papers
    .map((p) => {
      const lines: string[] = [`TY  - ${toRisEntryType(p.referenceType)}`];
      lines.push(`TI  - ${p.title}`);
      p.authors.forEach((a) => lines.push(`AU  - ${a}`));
      if (p.year > 0) lines.push(`PY  - ${p.year}`);
      if (p.journal) lines.push(`JO  - ${p.journal}`);
      if (p.volume) lines.push(`VL  - ${p.volume}`);
      if (p.issue) lines.push(`IS  - ${p.issue}`);
      if (p.pages) {
        const [sp, ep] = p.pages.split(/[-–]/).map((s) => s.trim());
        if (sp) lines.push(`SP  - ${sp}`);
        if (ep) lines.push(`EP  - ${ep}`);
      }
      if (p.doi) lines.push(`DO  - ${p.doi}`);
      if (p.url) lines.push(`UR  - ${p.url}`);
      p.tags.forEach((t) => lines.push(`KW  - ${t}`));
      if (p.abstract) lines.push(`AB  - ${p.abstract.replace(/\n/g, ' ')}`);
      lines.push('ER  - ');
      return lines.join('\n');
    })
    .join('\n\n');
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
