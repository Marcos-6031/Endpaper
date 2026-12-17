const DB_NAME = 'folionote_pdf_vault';
const DB_VERSION = 1;
const STORE_NAME = 'pdfs';

interface StoredPdfRecord {
  paperId: string;
  fileName: string;
  size: number;
  updatedAt: number;
  blob: Blob;
}

function openVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('瀏覽器不支援 IndexedDB 本地檔案保存。'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'paperId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('無法開啟 PDF 本機保存庫'));
  });
}

export async function savePdfBlob(paperId: string, file: File): Promise<void> {
  const db = await openVault();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredPdfRecord = {
      paperId,
      fileName: file.name,
      size: file.size,
      updatedAt: Date.now(),
      blob: file,
    };
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('儲存 PDF 檔案失敗'));
    };
  });
}

export async function getPdfRecord(paperId: string): Promise<StoredPdfRecord | null> {
  try {
    const db = await openVault();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(paperId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredPdfRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('讀取 PDF 檔案失敗'));
      };
    });
  } catch {
    return null;
  }
}

export async function deletePdfBlob(paperId: string): Promise<void> {
  try {
    const db = await openVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(paperId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('刪除 PDF 檔案失敗'));
      };
    });
  } catch {
    // Ignore storage cleanup errors when IndexedDB is unavailable
  }
}

export async function listStoredPdfIds(): Promise<Set<string>> {
  try {
    const db = await openVault();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        db.close();
        resolve(new Set((req.result as string[]).map(String)));
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return new Set();
  }
}

export interface PdfExtractedHints {
  title: string;
  authors: string[];
  doi: string;
  arxivId: string;
  year: number;
}

/**
 * Lightweight client-side PDF header/metadata & DOI/arXiv scanner.
 * Reads the first & last 256KB of a PDF binary to extract embedded /Title, /Author,
 * DOI (10.xxxx/...), or arXiv identifiers without external worker dependencies.
 */
export async function extractPdfMetadataFromFile(file: File): Promise<PdfExtractedHints> {
  const fallbackTitle = file.name
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const sliceSize = 262144; // 256KB head + 256KB tail
  const headBuf = await file.slice(0, Math.min(file.size, sliceSize)).arrayBuffer();
  const tailStart = Math.max(0, file.size - sliceSize);
  const tailBuf = tailStart > 0 ? await file.slice(tailStart).arrayBuffer() : new ArrayBuffer(0);

  const decoder = new TextDecoder('latin1');
  const rawText = decoder.decode(headBuf) + '\n' + decoder.decode(tailBuf);

  // Scan for DOI
  const doiMatch = rawText.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
  let doi = doiMatch ? doiMatch[1].replace(/[.,;)\]]+$/, '') : '';
  if (doi.includes('/')) {
    // Strip accidental PDF delimiters
    doi = doi.split(/[<>\\\s]/)[0].replace(/[.,;)\]]+$/, '');
  }

  // Scan for arXiv ID in text or filename
  const arxivMatch = (file.name + ' ' + rawText).match(
    /(?:arXiv:|\b)(\d{4}\.\d{4,5}(?:v\d+)?)\b/i,
  );
  const arxivId = arxivMatch ? arxivMatch[1] : '';

  // Scan for /Title ( ... ) or XMP dc:title
  let title = '';
  const xmpTitleMatch = rawText.match(/<dc:title[^>]*>[\s\S]*?<rdf:li[^>]*>([^<]{4,300})<\/rdf:li>/i);
  if (xmpTitleMatch?.[1]) {
    title = xmpTitleMatch[1].trim();
  } else {
    const infoTitleMatch = rawText.match(/\/Title\s*\(([^()]{4,250})\)/);
    if (infoTitleMatch?.[1]) {
      const candidate = infoTitleMatch[1]
        .replace(/\\([()\\])/g, '$1')
        .replace(/[^\x20-\x7E\u4e00-\u9fff]/g, ' ')
        .trim();
      if (candidate.length >= 4 && !/^microsoft word|untitled|document/i.test(candidate)) {
        title = candidate;
      }
    }
  }

  // Scan for /Author
  const authors: string[] = [];
  const authorMatch = rawText.match(/\/Author\s*\(([^()]{2,200})\)/);
  if (authorMatch?.[1]) {
    const clean = authorMatch[1]
      .replace(/\\([()\\])/g, '$1')
      .replace(/[^\x20-\x7E\u4e00-\u9fff,;]/g, '')
      .trim();
    if (clean.length >= 2) {
      clean
        .split(/[;,]|\band\b/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
        .slice(0, 12)
        .forEach((a) => authors.push(a));
    }
  }

  // Scan for year in filename or CreationDate
  let year = 0;
  const dateMatch = rawText.match(/\/CreationDate\s*\(D:(\d{4})/);
  const fileYearMatch = file.name.match(/\b(19\d{2}|20[0-2]\d)\b/);
  if (fileYearMatch) {
    year = Number(fileYearMatch[1]);
  } else if (dateMatch) {
    const y = Number(dateMatch[1]);
    if (y >= 1950 && y <= new Date().getFullYear() + 1) {
      year = y;
    }
  }

  return {
    title: title || fallbackTitle || '匯入的 PDF 論文',
    authors,
    doi,
    arxivId,
    year,
  };
}
