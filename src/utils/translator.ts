export type TranslationEngine = 'google' | 'ai';

export interface PaperTranslationResult {
  translatedTitle: string;
  translatedAbstract: string;
}

class StaticHostUnavailableError extends Error {
  constructor() {
    super('STATIC_HOST_NO_API');
    this.name = 'StaticHostUnavailableError';
  }
}

let cachedBackendAvailable: boolean | null = null;

export function isLikelyStaticOnlyHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || host === 'github.io';
}

export function getDefaultTranslationEngine(): TranslationEngine {
  return isLikelyStaticOnlyHost() ? 'google' : 'google';
}

export function buildGoogleTranslateUrl(text?: string, docsMode = false): string {
  if (docsMode) {
    return 'https://translate.google.com/?sl=auto&tl=zh-TW&op=docs';
  }
  const trimmed = (text || '').trim().slice(0, 4800);
  if (!trimmed) {
    return 'https://translate.google.com/?sl=auto&tl=zh-TW&op=translate';
  }
  return `https://translate.google.com/?sl=auto&tl=zh-TW&text=${encodeURIComponent(trimmed)}&op=translate`;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.message.includes('aborted'))
  );
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function splitIntoChunks(text: string, maxLen: number): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  const sentences = clean.split(/(?<=[.!?。！？；;\n])\s+/);
  let current = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      // Hard-split exceptionally long segments on spaces
      let remaining = sentence;
      while (remaining.length > maxLen) {
        let cut = remaining.lastIndexOf(' ', maxLen);
        if (cut < Math.floor(maxLen * 0.5)) cut = maxLen;
        chunks.push(remaining.slice(0, cut).trim());
        remaining = remaining.slice(cut).trim();
      }
      if (remaining) current = remaining;
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function detectSourceLangForMyMemory(text: string): string {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[äöüßÄÖÜ]/.test(text)) return 'de';
  if (/[éèêëàâçùûôîïœ]/i.test(text)) return 'fr';
  if (/[áéíóúñ¿¡]/i.test(text)) return 'es';
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh-CN';
  return 'en';
}

async function fetchWithSignalTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function translateViaGooglePublic(
  chunk: string,
  signal?: AbortSignal,
): Promise<string> {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: 'auto',
    tl: 'zh-TW',
    dt: 't',
    q: chunk,
  });
  const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
  const res = await fetchWithSignalTimeout(url, 8000, signal);
  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json') && !ct.includes('javascript')) {
    throw new Error('Google Translate unexpected content-type');
  }
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Google Translate invalid payload');
  }
  const segments = data[0] as Array<unknown>;
  const translated = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('');
  if (!translated.trim()) {
    throw new Error('Google Translate returned empty text');
  }
  return translated.trim();
}

async function translateViaMyMemory(
  chunk: string,
  signal?: AbortSignal,
): Promise<string> {
  const subChunks = splitIntoChunks(chunk, 440);
  const srcLang = detectSourceLangForMyMemory(chunk);
  const parts: string[] = [];

  for (const sub of subChunks) {
    throwIfAborted(signal);
    const params = new URLSearchParams({
      q: sub,
      langpair: `${srcLang}|zh-TW`,
    });
    const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
    const res = await fetchWithSignalTimeout(url, 10000, signal);
    if (!res.ok) {
      throw new Error(`MyMemory HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      responseStatus?: number | string;
      responseData?: { translatedText?: string };
      quotaFinished?: boolean;
    };
    if (data.quotaFinished) {
      throw new Error('免費公開翻譯端點今日額度已滿，請稍後再試或改於 AI Studio 伺服器環境執行。');
    }
    const out = data.responseData?.translatedText?.trim();
    if (!out) {
      throw new Error('翻譯服務未回傳有效譯文');
    }
    parts.push(out);
  }
  return parts.join(' ');
}

let preferMyMemory = false;

async function translateChunkInBrowser(
  chunk: string,
  signal?: AbortSignal,
): Promise<string> {
  throwIfAborted(signal);
  if (!chunk.trim()) return '';

  if (!preferMyMemory) {
    try {
      return await translateViaGooglePublic(chunk, signal);
    } catch (err) {
      if (isAbortError(err) && signal?.aborted) throw err;
      // Fall back to MyMemory for this and subsequent chunks in the session
      preferMyMemory = true;
    }
  }

  try {
    return await translateViaMyMemory(chunk, signal);
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    // One last attempt via Google if MyMemory was preferred earlier
    if (preferMyMemory) {
      try {
        const res = await translateViaGooglePublic(chunk, signal);
        preferMyMemory = false;
        return res;
      } catch {
        // throw original MyMemory error below
      }
    }
    throw err instanceof Error
      ? err
      : new Error('無法連線至線上翻譯服務，請確認網路連線後重試。');
  }
}

async function translateParagraphInBrowser(
  paragraph: string,
  signal?: AbortSignal,
): Promise<string> {
  const chunks = splitIntoChunks(paragraph, 1100);
  const results: string[] = [];
  for (const chunk of chunks) {
    throwIfAborted(signal);
    const zh = await translateChunkInBrowser(chunk, signal);
    results.push(zh);
  }
  return results.join('');
}

async function streamTranslateTextInBrowser(
  text: string,
  bilingual: boolean,
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    throw new Error('請輸入或貼上欲翻譯的論文原文。');
  }

  let accumulated = '';
  for (let i = 0; i < paragraphs.length; i++) {
    throwIfAborted(signal);
    const para = paragraphs[i];
    const translated = await translateParagraphInBrowser(para, signal);
    const block = bilingual
      ? `${para}\n\n${translated}`
      : translated;
    const prefix = i > 0 ? '\n\n' : '';
    const piece = `${prefix}${block}`;
    accumulated += piece;
    onDelta(piece, accumulated);
  }

  return accumulated.trim();
}

async function extractPdfPagesInBrowser(
  blob: Blob,
  maxPages: number,
  signal?: AbortSignal,
): Promise<Array<{ pageNum: number; text: string }>> {
  const [pdfjs, pdfWorker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ]);
  // Attach WorkerMessageHandler directly so pdf.js uses the bundled JS chunk
  // instead of dynamically importing an external .mjs worker file (which Safari
  // rejects on GitHub Pages due to .mjs MIME-type handling).
  (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = pdfWorker;

  const buffer = await blob.arrayBuffer();
  throwIfAborted(signal);

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = Math.min(pdfDoc.numPages, maxPages);
  const pages: Array<{ pageNum: number; text: string }> = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    throwIfAborted(signal);
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5] as number) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        currentLine += currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')
          ? ` ${str}`
          : str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    // Merge soft line-wraps within paragraphs while keeping section breaks
    const mergedText = lines
      .join('\n')
      .replace(/-\n(?=[a-z])/g, '')
      .replace(/(?<![.!?:。！？：])\n(?=[a-z(])/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (mergedText.length > 20) {
      pages.push({ pageNum, text: mergedText });
    }
  }

  return pages;
}

async function streamTranslatePdfInBrowser(
  blob: Blob,
  mode: 'full' | 'summary',
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const maxPages = mode === 'summary' ? 5 : 20;
  const pages = await extractPdfPagesInBrowser(blob, maxPages, signal);

  if (pages.length === 0) {
    throw new Error(
      '此 PDF 為掃描圖片檔，無法直接擷取文字層。請改貼上原文段落，或在 AI Studio 預覽環境使用多模態 PDF 解析翻譯。',
    );
  }

  let accumulated = '';
  for (let idx = 0; idx < pages.length; idx++) {
    throwIfAborted(signal);
    const { pageNum, text } = pages[idx];
    const header = `${idx > 0 ? '\n\n' : ''}## 第 ${pageNum} 頁\n\n`;
    accumulated += header;
    onDelta(header, accumulated);

    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 3);

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      throwIfAborted(signal);
      const zh = await translateParagraphInBrowser(paragraphs[pIdx], signal);
      const piece = `${pIdx > 0 ? '\n\n' : ''}${zh}`;
      accumulated += piece;
      onDelta(piece, accumulated);
    }
  }

  return accumulated.trim();
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.status === 404 || res.status === 405 || res.status === 403) {
      cachedBackendAvailable = false;
      throw new StaticHostUnavailableError();
    }
    throw new Error(`翻譯服務回應異常（HTTP ${res.status}）`);
  }
  cachedBackendAvailable = true;
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `翻譯失敗（HTTP ${res.status}）`);
  }
  return data;
}

export async function translatePaperMeta(
  title: string,
  abstract: string,
  signal?: AbortSignal,
  engine: TranslationEngine = getDefaultTranslationEngine(),
): Promise<PaperTranslationResult> {
  if (engine === 'ai' && cachedBackendAvailable !== false && !isLikelyStaticOnlyHost()) {
    try {
      const res = await fetch('/api/translate/paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, abstract }),
        signal,
      });
      return await parseApiResponse<PaperTranslationResult>(res);
    } catch (err) {
      if (!(err instanceof StaticHostUnavailableError)) {
        throw err;
      }
    }
  }

  const [translatedTitle, translatedAbstract] = await Promise.all([
    title.trim() ? translateParagraphInBrowser(title.trim(), signal) : Promise.resolve(''),
    abstract.trim() ? translateParagraphInBrowser(abstract.trim(), signal) : Promise.resolve(''),
  ]);
  return { translatedTitle, translatedAbstract };
}

export async function translateAcademicText(
  text: string,
  bilingual = false,
  signal?: AbortSignal,
  engine: TranslationEngine = getDefaultTranslationEngine(),
): Promise<string> {
  if (engine === 'ai' && cachedBackendAvailable !== false && !isLikelyStaticOnlyHost()) {
    try {
      const res = await fetch('/api/translate/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, bilingual }),
        signal,
      });
      const data = await parseApiResponse<{ translatedText: string }>(res);
      return data.translatedText;
    } catch (err) {
      if (!(err instanceof StaticHostUnavailableError)) {
        throw err;
      }
    }
  }

  return streamTranslateTextInBrowser(text, bilingual, () => {}, signal);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('讀取 PDF 檔案內容失敗'));
    reader.readAsDataURL(blob);
  });
}

export async function translatePdfBlob(
  blob: Blob,
  mode: 'full' | 'summary' = 'full',
  signal?: AbortSignal,
  engine: TranslationEngine = getDefaultTranslationEngine(),
): Promise<string> {
  if (blob.size > 15 * 1024 * 1024) {
    throw new Error('此 PDF 檔案超過 15 MB 上限，建議先複製各章節原文貼上進行分段翻譯。');
  }

  if (engine === 'ai' && cachedBackendAvailable !== false && !isLikelyStaticOnlyHost()) {
    try {
      const pdfBase64 = await blobToBase64(blob);
      const res = await fetch('/api/translate/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfBase64, mode }),
        signal,
      });
      const data = await parseApiResponse<{ translatedText: string }>(res);
      return data.translatedText;
    } catch (err) {
      if (!(err instanceof StaticHostUnavailableError)) {
        throw err;
      }
    }
  }

  return streamTranslatePdfInBrowser(blob, mode, () => {}, signal);
}

async function consumeSseTranslation(
  body: Record<string, unknown>,
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch('/api/translate/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    if (res.status === 404 || res.status === 405 || res.status === 403 || !res.ok) {
      if (res.status === 404 || res.status === 405 || res.status === 403) {
        cachedBackendAvailable = false;
        throw new StaticHostUnavailableError();
      }
      throw new Error(`翻譯連線失敗（HTTP ${res.status}）`);
    }
    // Non-SSE 200 (e.g., static host SPA HTML fallback)
    cachedBackendAvailable = false;
    throw new StaticHostUnavailableError();
  }

  cachedBackendAvailable = true;
  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('瀏覽器無法讀取即時翻譯串流。');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const rawEvent of events) {
      const line = rawEvent
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) continue;
      const parsed = JSON.parse(jsonStr) as {
        delta?: string;
        done?: boolean;
        error?: string;
      };
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.delta) {
        accumulated += parsed.delta;
        onDelta(parsed.delta, accumulated);
      }
    }
  }

  return accumulated.trim();
}

export async function streamTranslateText(
  text: string,
  bilingual: boolean,
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
  engine: TranslationEngine = getDefaultTranslationEngine(),
): Promise<string> {
  if (engine === 'ai' && cachedBackendAvailable !== false && !isLikelyStaticOnlyHost()) {
    try {
      return await consumeSseTranslation({ kind: 'text', text, bilingual }, onDelta, signal);
    } catch (err) {
      if (!(err instanceof StaticHostUnavailableError)) {
        throw err;
      }
    }
  }

  return streamTranslateTextInBrowser(text, bilingual, onDelta, signal);
}

export async function streamTranslatePdfBlob(
  blob: Blob,
  mode: 'full' | 'summary',
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
  engine: TranslationEngine = getDefaultTranslationEngine(),
): Promise<string> {
  if (blob.size > 15 * 1024 * 1024) {
    throw new Error('此 PDF 檔案超過 15 MB 上限，建議先複製各章節原文貼上進行分段翻譯。');
  }

  if (engine === 'ai' && cachedBackendAvailable !== false && !isLikelyStaticOnlyHost()) {
    try {
      const pdfBase64 = await blobToBase64(blob);
      return await consumeSseTranslation({ kind: 'pdf', pdfBase64, mode }, onDelta, signal);
    } catch (err) {
      if (!(err instanceof StaticHostUnavailableError)) {
        throw err;
      }
    }
  }

  return streamTranslatePdfInBrowser(blob, mode, onDelta, signal);
}
