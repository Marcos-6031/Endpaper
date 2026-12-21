export interface PaperTranslationResult {
  translatedTitle: string;
  translatedAbstract: string;
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        '目前環境為純靜態網頁（如 GitHub Pages），未啟動後端翻譯伺服器；請於完整伺服器環境或 AI Studio 預覽中使用繁體中文論文翻譯功能。',
      );
    }
    throw new Error(`翻譯服務回應異常（HTTP ${res.status}）`);
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `翻譯失敗（HTTP ${res.status}）`);
  }
  return data;
}

export async function translatePaperMeta(
  title: string,
  abstract: string,
): Promise<PaperTranslationResult> {
  const res = await fetch('/api/translate/paper', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, abstract }),
  });
  return parseApiResponse<PaperTranslationResult>(res);
}

export async function translateAcademicText(
  text: string,
  bilingual = false,
): Promise<string> {
  const res = await fetch('/api/translate/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, bilingual }),
  });
  const data = await parseApiResponse<{ translatedText: string }>(res);
  return data.translatedText;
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
): Promise<string> {
  if (blob.size > 15 * 1024 * 1024) {
    throw new Error('此 PDF 檔案超過 15 MB 上限，建議先複製各章節原文貼上進行分段翻譯。');
  }
  const pdfBase64 = await blobToBase64(blob);
  const res = await fetch('/api/translate/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pdfBase64, mode }),
  });
  const data = await parseApiResponse<{ translatedText: string }>(res);
  return data.translatedText;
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
  if (!res.ok && !contentType.includes('text/event-stream')) {
    if (res.status === 404 || res.status === 405) {
      throw new Error(
        '目前環境為純靜態網頁，未啟動後端翻譯伺服器；請於 AI Studio 預覽或完整伺服器環境中使用繁體中文翻譯功能。',
      );
    }
    throw new Error(`翻譯連線失敗（HTTP ${res.status}）`);
  }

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
): Promise<string> {
  return consumeSseTranslation({ kind: 'text', text, bilingual }, onDelta, signal);
}

export async function streamTranslatePdfBlob(
  blob: Blob,
  mode: 'full' | 'summary',
  onDelta: (chunk: string, accumulated: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (blob.size > 15 * 1024 * 1024) {
    throw new Error('此 PDF 檔案超過 15 MB 上限，建議先複製各章節原文貼上進行分段翻譯。');
  }
  const pdfBase64 = await blobToBase64(blob);
  return consumeSseTranslation({ kind: 'pdf', pdfBase64, mode }, onDelta, signal);
}
