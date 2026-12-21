import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));

const PRIMARY_MODEL = 'gemini-helium';
const FAST_MODEL = 'gemini-3.5-flash-lite';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('伺服器尚未設定 GEMINI_API_KEY，請於 Settings > Secrets 面板確認金鑰設定。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET')
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: raw };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '翻譯請求頻率已達上限，請稍候片刻再試，或於 Settings > Secrets 升級計費方案。',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API 金鑰驗證失敗，請於 Settings > Secrets 檢查您的 Gemini API 金鑰設定。',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      message: '翻譯服務目前尖峰負載較高，系統已自動重試但仍忙碌中，請稍候幾秒再試一次。',
    };
  }
  return { status: 500, message: `翻譯服務發生錯誤：${raw}` };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('ETIMEDOUT')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function createInteractionWithRetry(
  ai: GoogleGenAI,
  params: {
    input: Parameters<GoogleGenAI['interactions']['create']>[0]['input'];
    system_instruction: string;
    response_format?: Parameters<GoogleGenAI['interactions']['create']>[0]['response_format'];
    timeoutMs?: number;
  },
) {
  const attempts: Array<{ model: string; thinkingMinimal: boolean; timeoutMs: number; delayMs: number }> = [
    { model: FAST_MODEL, thinkingMinimal: false, timeoutMs: params.timeoutMs ?? 25000, delayMs: 0 },
    { model: PRIMARY_MODEL, thinkingMinimal: true, timeoutMs: params.timeoutMs ?? 45000, delayMs: 400 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);
    try {
      return await withTimeout(
        ai.interactions.create({
          model: attempt.model,
          input: params.input,
          system_instruction: params.system_instruction,
          ...(attempt.thinkingMinimal
            ? { generation_config: { thinking_level: 'minimal' as const } }
            : {}),
          ...(params.response_format ? { response_format: params.response_format } : {}),
          store: false,
        }),
        attempt.timeoutMs,
      );
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err)) throw err;
    }
  }
  throw lastErr;
}

const ACADEMIC_SYSTEM_INSTRUCTION = `你是一位專業的學術期刊翻譯專家，專精於將英文及其他外文論文精準翻譯為流暢、嚴謹的「繁體中文（臺灣學術用語）」。
翻譯規則：
1. 忠實保留原意、邏輯推論、統計數據、公式變數與引用標記（如 [1]、(Smith et al., 2021)）。
2. 重要專業術語在首次出現時，採用「臺灣學術慣用繁體中文譯名（原文術語）」格式，例如「自注意力機制（Self-Attention）」、「損失趨避（Loss Aversion）」。
3. 使用精煉自然的學術書面語，避免生硬直譯或中國大陸用語（例如使用「演算法」而非「算法」、「資料集」而非「數據集」、「最佳化」而非「优化」）。
4. 保留原文段落結構與標題層級，勿自行刪減內容或添加原文沒有的評論。`;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Translate Paper Title & Abstract (JSON structured)
app.post('/api/translate/paper', async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 1000) : '';
    const abstract =
      typeof req.body?.abstract === 'string' ? req.body.abstract.trim().slice(0, 20000) : '';

    if (!title && !abstract) {
      res.status(400).json({ error: '請提供論文標題或摘要內容進行翻譯。' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = [
      '請將以下學術論文的標題與摘要精準翻譯為繁體中文（臺灣學術用語），並嚴格以 JSON 格式回傳。',
      title ? `【論文標題原文】\n${title}` : '【論文標題原文】\n（無）',
      abstract ? `【論文摘要原文】\n${abstract}` : '【論文摘要原文】\n（無）',
    ].join('\n\n');

    const interaction = await createInteractionWithRetry(ai, {
      input: prompt,
      system_instruction: ACADEMIC_SYSTEM_INSTRUCTION,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedTitle: {
              type: 'string',
              description: '繁體中文論文標題（若無原文則回傳空字串）',
            },
            translatedAbstract: {
              type: 'string',
              description: '繁體中文論文摘要（若無原文則回傳空字串）',
            },
          },
          required: ['translatedTitle', 'translatedAbstract'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      translatedTitle?: string;
      translatedAbstract?: string;
    };

    res.json({
      translatedTitle: title ? (parsed.translatedTitle || '').trim() : '',
      translatedAbstract: abstract ? (parsed.translatedAbstract || '').trim() : '',
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Translate Arbitrary Pasted Paper Text / Section
app.post('/api/translate/text', async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 30000) : '';
    const preserveBilingual = Boolean(req.body?.bilingual);

    if (!text) {
      res.status(400).json({ error: '請輸入或貼上欲翻譯的論文原文段落。' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = preserveBilingual
      ? `請將以下學術論文原文逐段翻譯為繁體中文（臺灣學術用語），以「原文段落」與「繁體中文譯文」交替對照的方式清楚排版，保留小標題與數據：\n\n${text}`
      : `請將以下學術論文原文完整翻譯為流暢嚴謹的繁體中文（臺灣學術用語），保留原有段落與小標題結構，僅輸出譯文即可：\n\n${text}`;

    const interaction = await createInteractionWithRetry(ai, {
      input: prompt,
      system_instruction: ACADEMIC_SYSTEM_INSTRUCTION,
    });

    const translatedText = interaction.output_text?.trim();
    if (!translatedText) {
      res.status(502).json({ error: '模型未回傳譯文內容，請稍後再試。' });
      return;
    }

    res.json({ translatedText });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Translate Attached / Uploaded PDF Paper
app.post('/api/translate/pdf', async (req, res) => {
  try {
    const pdfBase64 = typeof req.body?.pdfBase64 === 'string' ? req.body.pdfBase64.trim() : '';
    const mode = req.body?.mode === 'summary' ? 'summary' : 'full';

    if (!pdfBase64) {
      res.status(400).json({ error: '請先附加或選擇一份 PDF 論文檔案。' });
      return;
    }
    if (pdfBase64.length > 22 * 1024 * 1024) {
      res.status(413).json({ error: 'PDF 檔案過大（上限約 15 MB），建議改以段落貼上分段翻譯。' });
      return;
    }

    const ai = getGeminiClient();
    const instructionPrompt =
      mode === 'summary'
        ? '請詳讀這份學術論文 PDF，以繁體中文（臺灣學術用語）產出結構化的中文深度導讀與章節翻譯，包含：1. 論文中文標題與核心主旨 2. 完整摘要繁中譯文 3. 各章節重點翻譯（緒論、研究方法、實驗設計與主要數據結果、討論與限制） 4. 關鍵專業術語中英對照表。'
        : '請將這份學術論文 PDF 的正文內容完整翻譯為繁體中文（臺灣學術用語）。請依照論文原有章節標題（如標題、摘要、1. 緒論、2. 相關研究、3. 方法、4. 實驗結果、5. 討論與結論）分節清楚呈現，保留所有重要數據、表格重點與公式符號說明；參考文獻清單（References）可略過不譯。';

    const interaction = await createInteractionWithRetry(ai, {
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: pdfBase64,
        },
        {
          type: 'text',
          text: instructionPrompt,
        },
      ],
      system_instruction: ACADEMIC_SYSTEM_INSTRUCTION,
      timeoutMs: 90000,
    });

    const translatedText = interaction.output_text?.trim();
    if (!translatedText) {
      res.status(502).json({ error: '無法從該 PDF 產生譯文，請確認 PDF 檔案可正常讀取。' });
      return;
    }

    res.json({ translatedText });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Real-time SSE Streaming Translation (Text or PDF) for immediate live feedback
app.post('/api/translate/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const kind = req.body?.kind === 'pdf' ? 'pdf' : 'text';
    const ai = getGeminiClient();

    let input: Parameters<GoogleGenAI['interactions']['create']>[0]['input'];
    if (kind === 'pdf') {
      const pdfBase64 = typeof req.body?.pdfBase64 === 'string' ? req.body.pdfBase64.trim() : '';
      const mode = req.body?.mode === 'summary' ? 'summary' : 'full';
      if (!pdfBase64) {
        sendEvent({ error: '請先附加或選擇一份 PDF 論文檔案。' });
        res.end();
        return;
      }
      if (pdfBase64.length > 22 * 1024 * 1024) {
        sendEvent({ error: 'PDF 檔案過大（上限約 15 MB），建議改以段落貼上分段翻譯。' });
        res.end();
        return;
      }
      const instructionPrompt =
        mode === 'summary'
          ? '請詳讀這份學術論文 PDF，以繁體中文（臺灣學術用語）產出結構化的中文深度導讀與章節翻譯，包含：1. 論文中文標題與核心主旨 2. 完整摘要繁中譯文 3. 各章節重點翻譯（緒論、研究方法、實驗設計與主要數據結果、討論與限制） 4. 關鍵專業術語中英對照表。'
          : '請將這份學術論文 PDF 的正文內容完整翻譯為繁體中文（臺灣學術用語）。請依照論文原有章節標題（如標題、摘要、1. 緒論、2. 相關研究、3. 方法、4. 實驗結果、5. 討論與結論）分節清楚呈現，保留所有重要數據、表格重點與公式符號說明；參考文獻清單（References）可略過不譯。';
      input = [
        { type: 'document', mime_type: 'application/pdf', data: pdfBase64 },
        { type: 'text', text: instructionPrompt },
      ];
    } else {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 30000) : '';
      const bilingual = Boolean(req.body?.bilingual);
      if (!text) {
        sendEvent({ error: '請輸入或貼上欲翻譯的論文原文。' });
        res.end();
        return;
      }
      input = bilingual
        ? `請將以下學術論文原文逐段翻譯為繁體中文（臺灣學術用語），以「原文段落」與「繁體中文譯文」交替對照的方式清楚排版，保留小標題與數據：\n\n${text}`
        : `請將以下學術論文原文完整翻譯為流暢嚴謹的繁體中文（臺灣學術用語），保留原有段落與小標題結構，僅輸出譯文即可：\n\n${text}`;
    }

    const modelsToTry: Array<{ model: string; thinkingMinimal: boolean; connectTimeoutMs: number }> = [
      { model: FAST_MODEL, thinkingMinimal: false, connectTimeoutMs: kind === 'pdf' ? 45000 : 15000 },
      { model: PRIMARY_MODEL, thinkingMinimal: true, connectTimeoutMs: kind === 'pdf' ? 60000 : 25000 },
    ];

    let emittedAny = false;
    let lastErr: unknown;

    for (const candidate of modelsToTry) {
      try {
        const stream = await withTimeout(
          ai.interactions.create({
            model: candidate.model,
            input,
            system_instruction: ACADEMIC_SYSTEM_INSTRUCTION,
            ...(candidate.thinkingMinimal
              ? { generation_config: { thinking_level: 'minimal' as const } }
              : {}),
            stream: true,
            store: false,
          }),
          candidate.connectTimeoutMs,
        );

        for await (const event of stream) {
          if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
            emittedAny = true;
            sendEvent({ delta: event.delta.text });
          }
        }
        sendEvent({ done: true });
        res.end();
        return;
      } catch (err) {
        lastErr = err;
        if (emittedAny || !isTransientError(err)) {
          throw err;
        }
      }
    }

    throw lastErr;
  } catch (err) {
    const { message } = formatGeminiError(err);
    sendEvent({ error: message });
    res.end();
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`FolioNote server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
