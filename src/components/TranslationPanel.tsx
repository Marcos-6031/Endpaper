import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  Upload,
} from 'lucide-react';
import { PaperDraft, PaperReference } from '../types/library';
import { getPdfRecord } from '../utils/pdfStorage';
import {
  buildGoogleTranslateUrl,
  getDefaultTranslationEngine,
  isLikelyStaticOnlyHost,
  translateAcademicText,
  translatePaperMeta,
  translatePdfBlob,
  TranslationEngine,
} from '../utils/translator';
import { triggerTextDownload } from '../utils/bibtexRisParser';

interface TranslationPanelProps {
  paper: PaperReference;
  hasLocalPdf: boolean;
  onUpdatePaper: (paperId: string, patch: Partial<PaperDraft>) => Promise<void>;
  onNotify: (msg: string) => void;
  compact?: boolean;
}

export const TranslationPanel: React.FC<TranslationPanelProps> = ({
  paper,
  hasLocalPdf,
  onUpdatePaper,
  onNotify,
  compact = false,
}) => {
  const [busyMeta, setBusyMeta] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const [busyText, setBusyText] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [engine, setEngine] = useState<TranslationEngine>(() => getDefaultTranslationEngine());
  const staticOnlyHost = isLikelyStaticOnlyHost();
  const [showBilingualMeta, setShowBilingualMeta] = useState(true);
  const [pdfMode, setPdfMode] = useState<'full' | 'summary'>('full');
  const [customSource, setCustomSource] = useState('');
  const [customBilingual, setCustomBilingual] = useState(false);
  const [customResult, setCustomResult] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const pdfUploadRef = useRef<HTMLInputElement>(null);

  const translation = paper.translation || {
    titleZh: '',
    abstractZh: '',
    fullTextZh: '',
  };

  const copyText = async (key: string, text: string, label: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已複製${label}`);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const handleTranslateMeta = async () => {
    setBusyMeta(true);
    setErrorMsg(null);
    try {
      const res = await translatePaperMeta(paper.title, paper.abstract, undefined, engine);
      await onUpdatePaper(paper.id, {
        translation: {
          ...translation,
          titleZh: res.translatedTitle || translation.titleZh,
          abstractZh: res.translatedAbstract || translation.abstractZh,
        },
      });
      onNotify('已完成標題與摘要繁體中文翻譯');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '翻譯標題與摘要失敗');
    } finally {
      setBusyMeta(false);
    }
  };

  const handleTranslateAttachedPdf = async () => {
    setBusyPdf(true);
    setErrorMsg(null);
    try {
      const record = await getPdfRecord(paper.id);
      if (!record?.blob) {
        throw new Error('此裝置尚未附加本篇論文的 PDF 檔案，請點選「上傳 PDF 翻譯」。');
      }
      const translatedText = await translatePdfBlob(record.blob, pdfMode, undefined, engine);
      await onUpdatePaper(paper.id, {
        translation: {
          ...translation,
          fullTextZh: translatedText,
        },
      });
      onNotify('已完成 PDF 論文繁體中文翻譯並保存');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF 論文翻譯失敗');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleTranslatePickedPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyPdf(true);
    setErrorMsg(null);
    try {
      const translatedText = await translatePdfBlob(file, pdfMode, undefined, engine);
      await onUpdatePaper(paper.id, {
        translation: {
          ...translation,
          fullTextZh: translatedText,
        },
      });
      onNotify(`已完成《${file.name}》繁體中文翻譯並保存`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF 論文翻譯失敗');
    } finally {
      setBusyPdf(false);
      if (pdfUploadRef.current) pdfUploadRef.current.value = '';
    }
  };

  const handleTranslateCustomText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSource.trim()) return;
    setBusyText(true);
    setErrorMsg(null);
    try {
      const translated = await translateAcademicText(
        customSource,
        customBilingual,
        undefined,
        engine,
      );
      setCustomResult(translated);
      onNotify('已完成原文段落繁體中文翻譯');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '段落翻譯失敗');
    } finally {
      setBusyText(false);
    }
  };

  const handleAppendCustomToFullText = async () => {
    if (!customResult.trim()) return;
    const merged = translation.fullTextZh
      ? `${translation.fullTextZh}\n\n---\n\n${customResult.trim()}`
      : customResult.trim();
    await onUpdatePaper(paper.id, {
      translation: {
        ...translation,
        fullTextZh: merged,
      },
    });
    onNotify('已將段落譯文儲存至本篇論文的全文譯文紀錄');
  };

  const handleDownloadTranslation = () => {
    const sections = [
      `# ${translation.titleZh || paper.title}`,
      paper.title ? `原文標題：${paper.title}` : '',
      paper.authors.length ? `作者：${paper.authors.join(', ')}` : '',
      paper.journal ? `期刊 / 會議：${paper.journal} (${paper.year || 'n.d.'})` : '',
      translation.abstractZh ? `## 摘要（繁體中文）\n\n${translation.abstractZh}` : '',
      translation.fullTextZh ? `## 正文譯文（繁體中文）\n\n${translation.fullTextZh}` : '',
    ].filter(Boolean);
    if (sections.length <= 1) return;
    triggerTextDownload(`${paper.citeKey || 'paper'}_zh-TW.md`, sections.join('\n\n'));
    onNotify('已下載繁體中文譯文檔（.md）');
  };

  const hasSavedTranslation = Boolean(
    translation.titleZh || translation.abstractZh || translation.fullTextZh,
  );

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {!staticOnlyHost ? (
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-zinc-800/80 rounded-md">
            {(
              [
                ['google', 'Google 翻譯'],
                ['ai', 'AI 學術精譯'],
              ] as const
            ).map(([eng, label]) => (
              <button
                key={eng}
                type="button"
                onClick={() => setEngine(eng)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  engine === eng
                    ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            引擎：Google 翻譯（繁體中文）
          </span>
        )}
        <a
          href={buildGoogleTranslateUrl([paper.title, paper.abstract].filter(Boolean).join('\n\n'))}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
        >
          <ExternalLink className="w-3 h-3" />
          <span>Google 翻譯網頁</span>
        </a>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
          {errorMsg}
        </div>
      )}

      {/* Section 1: Title & Abstract Translation */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            標題與摘要翻譯
          </h3>
          <div className="flex items-center gap-2">
            {(translation.titleZh || translation.abstractZh) && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-zinc-400 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showBilingualMeta}
                  onChange={(e) => setShowBilingualMeta(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A]"
                />
                <span>中英對照</span>
              </label>
            )}
            <button
              type="button"
              disabled={busyMeta}
              onClick={() => void handleTranslateMeta()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {busyMeta ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Languages className="w-3.5 h-3.5" />
              )}
              <span>
                {busyMeta
                  ? '翻譯中...'
                  : translation.titleZh || translation.abstractZh
                    ? '重新翻譯摘要'
                    : '翻譯標題與摘要'}
              </span>
            </button>
          </div>
        </div>

        {translation.titleZh || translation.abstractZh ? (
          <div className="p-3.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md space-y-3">
            {translation.titleZh && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  繁體中文標題
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-snug">
                  {translation.titleZh}
                </div>
                {showBilingualMeta && (
                  <div className="text-xs text-slate-500 dark:text-zinc-400 leading-snug">
                    {paper.title}
                  </div>
                )}
              </div>
            )}

            {translation.abstractZh && (
              <div className="space-y-1.5 pt-2.5 border-t border-slate-200/70 dark:border-zinc-800/70">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    繁體中文摘要
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        'meta',
                        [translation.titleZh, translation.abstractZh].filter(Boolean).join('\n\n'),
                        '繁體中文標題與摘要',
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                  >
                    {copiedKey === 'meta' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'meta' ? '已複製' : '複製'}</span>
                  </button>
                </div>
                <p className="text-[13px] text-slate-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                  {translation.abstractZh}
                </p>
                {showBilingualMeta && paper.abstract && (
                  <p className="pt-2 text-xs text-slate-500 dark:text-zinc-400 leading-relaxed whitespace-pre-line border-t border-slate-100 dark:border-zinc-800/60">
                    {paper.abstract}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
            點擊「翻譯標題與摘要」，系統將採用臺灣學術慣用術語翻譯並保留英文專業術語對照。
          </p>
        )}
      </section>

      {/* Section 2: Full PDF Paper Translation */}
      <section className="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            PDF 論文全文翻譯
          </h3>
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-zinc-800/80 rounded-md">
            {(
              [
                ['full', '全文分節翻譯'],
                ['summary', '深度中文導讀'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setPdfMode(m)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  pdfMode === m
                    ? 'bg-white dark:bg-[#191D28] text-slate-900 dark:text-zinc-100 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <input
          ref={pdfUploadRef}
          type="file"
          accept="application/pdf"
          onChange={(e) => void handleTranslatePickedPdf(e)}
          className="hidden"
        />

        <div className="flex items-center flex-wrap gap-2">
          {hasLocalPdf && (
            <button
              type="button"
              disabled={busyPdf}
              onClick={() => void handleTranslateAttachedPdf()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {busyPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{busyPdf ? '正在翻譯 PDF 全文...' : '翻譯本篇已附加 PDF'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={busyPdf}
            onClick={() => pdfUploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {busyPdf && !hasLocalPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{hasLocalPdf ? '另選 PDF 翻譯' : '選擇 PDF 檔直接翻譯'}</span>
          </button>

          {hasSavedTranslation && (
            <button
              type="button"
              onClick={handleDownloadTranslation}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-white dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>匯出譯文 .md</span>
            </button>
          )}
        </div>

        {translation.fullTextZh && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                已儲存的全文繁中譯文
              </span>
              <button
                type="button"
                onClick={() => void copyText('full', translation.fullTextZh, '全文繁中譯文')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
              >
                {copiedKey === 'full' ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === 'full' ? '已複製' : '複製全文'}</span>
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-3.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md text-[13px] text-slate-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {translation.fullTextZh}
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Paste Any Section / Paragraph for Instant Translation */}
      <section className="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 space-y-3">
        <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
          原文段落即時翻譯
        </h3>
        <form onSubmit={handleTranslateCustomText} className="space-y-2.5">
          <textarea
            rows={4}
            value={customSource}
            onChange={(e) => setCustomSource(e.target.value)}
            placeholder="貼上論文中的任意英文或外文段落（例如 Introduction、Methodology、Discussion）..."
            className="w-full p-2.5 text-xs leading-relaxed bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={customBilingual}
                onChange={(e) => setCustomBilingual(e.target.checked)}
                className="rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A]"
              />
              <span>逐段中英對照</span>
            </label>
            <button
              type="submit"
              disabled={busyText || !customSource.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {busyText ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Languages className="w-3.5 h-3.5" />
              )}
              <span>{busyText ? '翻譯中...' : '翻譯段落'}</span>
            </button>
          </div>
        </form>

        {customResult && (
          <div className="p-3.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                繁體中文譯文結果
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleAppendCustomToFullText()}
                  className="text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:text-[#1E3A8A] dark:hover:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  存至全文譯文
                </button>
                <button
                  type="button"
                  onClick={() => void copyText('custom', customResult, '段落譯文')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  {copiedKey === 'custom' ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'custom' ? '已複製' : '複製'}</span>
                </button>
              </div>
            </div>
            <div className="text-[13px] text-slate-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {customResult}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
