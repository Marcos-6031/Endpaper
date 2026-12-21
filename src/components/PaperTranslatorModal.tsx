import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  Save,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { PaperDraft, PaperReference } from '../types/library';
import { getPdfRecord } from '../utils/pdfStorage';
import {
  buildGoogleTranslateUrl,
  getDefaultTranslationEngine,
  isLikelyStaticOnlyHost,
  streamTranslatePdfBlob,
  streamTranslateText,
  translatePaperMeta,
  TranslationEngine,
} from '../utils/translator';
import { triggerTextDownload } from '../utils/bibtexRisParser';

type SourceMode = 'paper' | 'pdf' | 'paste';

interface PaperTranslatorModalProps {
  open: boolean;
  paper: PaperReference | null;
  onClose: () => void;
  onUpdatePaper: (paperId: string, patch: Partial<PaperDraft>) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PaperTranslatorModal: React.FC<PaperTranslatorModalProps> = ({
  open,
  paper,
  onClose,
  onUpdatePaper,
  onNotify,
}) => {
  const [sourceMode, setSourceMode] = useState<SourceMode>('paper');
  const [engine, setEngine] = useState<TranslationEngine>(() => getDefaultTranslationEngine());
  const [bilingual, setBilingual] = useState(false);
  const [pdfMode, setPdfMode] = useState<'full' | 'summary'>('full');
  const [pasteText, setPasteText] = useState('');
  const staticOnlyHost = isLikelyStaticOnlyHost();

  // PDF source state (attached from IndexedDB or uploaded on the fly)
  const [localPdfBlob, setLocalPdfBlob] = useState<Blob | null>(null);
  const [localPdfName, setLocalPdfName] = useState('');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Translation output state
  const [titleZh, setTitleZh] = useState('');
  const [outputText, setOutputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Sync selected paper & attached PDF when modal opens or paper changes
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setCopied(false);

    if (paper) {
      setTitleZh(paper.translation?.titleZh || '');
      const existing =
        paper.translation?.fullTextZh || paper.translation?.abstractZh || '';
      setOutputText(existing);
      setSourceMode('paper');
    } else {
      setTitleZh('');
      setOutputText('');
      setSourceMode('paste');
    }

    let revokedUrl: string | null = null;
    let cancelled = false;

    const loadPdf = async () => {
      if (!paper) {
        setLocalPdfBlob(null);
        setLocalPdfName('');
        setPdfPreviewUrl(null);
        return;
      }
      const rec = await getPdfRecord(paper.id);
      if (cancelled) return;
      if (rec?.blob) {
        revokedUrl = URL.createObjectURL(rec.blob);
        setLocalPdfBlob(rec.blob);
        setLocalPdfName(rec.fileName || paper.pdfFileName || 'attached.pdf');
        setPdfPreviewUrl(revokedUrl);
      } else {
        setLocalPdfBlob(null);
        setLocalPdfName('');
        setPdfPreviewUrl(null);
      }
    };
    void loadPdf();

    return () => {
      cancelled = true;
      abortRef.current?.abort();
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [open, paper?.id]);

  // Clean up dynamically uploaded PDF preview URL on unmount
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  if (!open) return null;

  const handlePickPdfFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('請選擇 .pdf 格式的論文檔案。');
      return;
    }
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    const nextUrl = URL.createObjectURL(file);
    setLocalPdfBlob(file);
    setLocalPdfName(file.name);
    setPdfPreviewUrl(nextUrl);
    setSourceMode('pdf');
    setErrorMsg(null);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setBusy(false);
  };

  const handleTranslate = async () => {
    setErrorMsg(null);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (sourceMode === 'paper') {
        if (!paper) {
          throw new Error('目前尚未選取論文，請切換至「PDF 全文檔」或「貼上原文段落」。');
        }
        if (bilingual) {
          setOutputText('');
          const combinedSource = [paper.title, paper.abstract].filter(Boolean).join('\n\n');
          const translated = await streamTranslateText(
            combinedSource,
            true,
            (_chunk, acc) => setOutputText(acc),
            controller.signal,
            engine,
          );
          if (translated && paper) {
            await onUpdatePaper(paper.id, {
              translation: {
                ...(paper.translation || { titleZh: '', abstractZh: '', fullTextZh: '' }),
                abstractZh: translated,
              },
            });
          }
        } else {
          const res = await translatePaperMeta(paper.title, paper.abstract, controller.signal, engine);
          setTitleZh(res.translatedTitle);
          setOutputText(res.translatedAbstract || res.translatedTitle);
          await onUpdatePaper(paper.id, {
            translation: {
              ...(paper.translation || { titleZh: '', abstractZh: '', fullTextZh: '' }),
              titleZh: res.translatedTitle,
              abstractZh: res.translatedAbstract,
            },
          });
        }
        onNotify('已完成繁體中文翻譯並自動儲存至書庫');
      } else if (sourceMode === 'pdf') {
        if (!localPdfBlob) {
          throw new Error('請先選擇或拖曳一份要翻譯的 PDF 論文檔案。');
        }
        setOutputText('');
        const translated = await streamTranslatePdfBlob(
          localPdfBlob,
          pdfMode,
          (_chunk, acc) => setOutputText(acc),
          controller.signal,
          engine,
        );
        if (translated && paper) {
          await onUpdatePaper(paper.id, {
            translation: {
              ...(paper.translation || { titleZh: '', abstractZh: '', fullTextZh: '' }),
              fullTextZh: translated,
            },
          });
          onNotify('已完成 PDF 全文繁體中文翻譯並儲存至本篇論文');
        } else {
          onNotify('已完成 PDF 論文繁體中文翻譯');
        }
      } else {
        if (!pasteText.trim()) {
          throw new Error('請在左側輸入或貼上論文原文段落。');
        }
        setOutputText('');
        await streamTranslateText(
          pasteText,
          bilingual,
          (_chunk, acc) => setOutputText(acc),
          controller.signal,
          engine,
        );
        onNotify('已完成原文段落繁體中文翻譯');
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        onNotify('已停止翻譯生成');
      } else {
        setErrorMsg(err instanceof Error ? err.message : '翻譯過程發生錯誤，請稍後再試。');
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const handleSaveToPaper = async () => {
    if (!paper || (!titleZh.trim() && !outputText.trim())) return;
    setSaving(true);
    try {
      const current = paper.translation || { titleZh: '', abstractZh: '', fullTextZh: '' };
      await onUpdatePaper(paper.id, {
        translation: {
          titleZh: titleZh.trim() || current.titleZh,
          abstractZh: sourceMode === 'paper' ? outputText.trim() : current.abstractZh,
          fullTextZh: sourceMode !== 'paper' ? outputText.trim() : current.fullTextZh,
        },
      });
      onNotify('繁體中文譯文已儲存至書庫');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    const combined = [titleZh, outputText].filter(Boolean).join('\n\n');
    if (!combined) return;
    await navigator.clipboard.writeText(combined);
    setCopied(true);
    onNotify('已複製繁體中文譯文');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMd = () => {
    const combined = [
      titleZh ? `# ${titleZh}` : paper ? `# ${paper.title}` : '# 論文繁體中文譯文',
      paper ? `原文標題：${paper.title}` : '',
      outputText,
    ]
      .filter(Boolean)
      .join('\n\n');
    if (!outputText.trim()) return;
    const baseName = paper?.citeKey || localPdfName.replace(/\.pdf$/i, '') || 'paper_translation';
    triggerTextDownload(`${baseName}_zh-TW.md`, combined);
    onNotify('已下載繁體中文譯文（.md）');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/65 backdrop-blur-[1px] p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="論文繁體中文翻譯室"
    >
      <div className="flex-1 flex flex-col bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-lg shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Languages className="w-5 h-5 text-[#1E3A8A] dark:text-[#60A5FA] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100 truncate">
                論文繁體中文翻譯室
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {paper
                  ? `目前對應文獻：${paper.title}`
                  : '支援直接上傳 PDF 論文全文或貼上任意外文段落，採用臺灣學術慣用繁體中文翻譯'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Engine Switcher: Google Translate (default, works everywhere) vs AI Academic */}
            {!staticOnlyHost && (
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-zinc-800/90 rounded-md">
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
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      engine === eng
                        ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Source Mode Switcher */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-zinc-800/90 rounded-md">
              {paper && (
                <button
                  type="button"
                  onClick={() => setSourceMode('paper')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    sourceMode === 'paper'
                      ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  標題與摘要
                </button>
              )}
              <button
                type="button"
                onClick={() => setSourceMode('pdf')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  sourceMode === 'pdf'
                    ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                PDF 全文翻譯
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('paste')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  sourceMode === 'paste'
                    ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                貼上原文段落
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="關閉翻譯室"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Split Workspace: Original (Left) <-> Traditional Chinese (Right) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-zinc-800 overflow-hidden">
          {/* LEFT PANE: SOURCE */}
          <div className="flex flex-col min-h-0 bg-[#F8F9FA] dark:bg-[#11141C]">
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                論文原文
              </span>

              <div className="flex items-center gap-3">
                {sourceMode === 'pdf' ? (
                  <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-zinc-800 rounded-md">
                    {(
                      [
                        ['full', '全文分節翻譯'],
                        ['summary', '深度章節導讀'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPdfMode(m)}
                        className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap ${
                          pdfMode === m
                            ? 'bg-white dark:bg-[#191D28] text-slate-900 dark:text-zinc-100 shadow-xs'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={bilingual}
                      onChange={(e) => setBilingual(e.target.checked)}
                      className="rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A]"
                    />
                    <span>逐段中英對照</span>
                  </label>
                )}

                {busy ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-rose-600 text-white rounded-md hover:bg-rose-700 whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3 h-3" />
                    <span>停止翻譯</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleTranslate()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>開始翻譯成繁體中文</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              {sourceMode === 'paper' && paper && (
                <div className="space-y-4">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      原文標題
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100 leading-snug">
                      {paper.title}
                    </h3>
                  </div>
                  <div className="pt-3 border-t border-slate-200/80 dark:border-zinc-800/80">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1.5">
                      原文摘要
                    </div>
                    <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                      {paper.abstract || '本篇文獻尚無摘要內容。您可切換至上方「PDF 全文翻譯」或「貼上原文段落」進行全文翻譯。'}
                    </p>
                  </div>
                </div>
              )}

              {sourceMode === 'pdf' && (
                <div className="h-full flex flex-col gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => handlePickPdfFile(e.target.files?.[0])}
                    className="hidden"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 text-xs text-slate-700 dark:text-zinc-300">
                      <FileText className="w-4 h-4 text-[#1E3A8A] dark:text-[#60A5FA] shrink-0" />
                      <span className="truncate font-medium">
                        {localPdfName || '尚未選擇 PDF 檔案'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{localPdfBlob ? '更換 PDF 檔' : '選擇本機 PDF 論文'}</span>
                    </button>
                  </div>

                  {pdfPreviewUrl ? (
                    <iframe
                      src={pdfPreviewUrl}
                      title={localPdfName}
                      className="flex-1 w-full min-h-[300px] rounded-md border border-slate-200 dark:border-zinc-800 bg-white"
                    />
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handlePickPdfFile(e.dataTransfer.files?.[0]);
                      }}
                      className="flex-1 min-h-[260px] border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-lg flex flex-col items-center justify-center p-8 text-center cursor-pointer hover:border-[#1E3A8A] dark:hover:border-[#60A5FA] transition-colors"
                    >
                      <Upload className="w-8 h-8 text-slate-400 dark:text-zinc-500 mb-3" />
                      <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                        拖曳或點擊選擇要翻譯的論文 PDF（上限 15 MB）
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400 max-w-sm">
                        系統將直接解析整篇 PDF 論文結構，保留專業術語原文對照，並即時串流輸出繁體中文譯文。
                      </p>
                    </div>
                  )}
                </div>
              )}

              {sourceMode === 'paste' && (
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="直接貼上論文中的英文、日文或其他外文段落（例如 Abstract、Introduction、Methodology、Results、Discussion）..."
                  className="w-full h-full min-h-[320px] p-4 text-sm leading-relaxed bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md text-slate-900 dark:text-zinc-100 resize-none focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
                />
              )}
            </div>
          </div>

          {/* RIGHT PANE: TRADITIONAL CHINESE OUTPUT */}
          <div className="flex flex-col min-h-0 bg-white dark:bg-[#141821]">
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  繁體中文譯文（臺灣學術用語）
                </span>
                {busy && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#1E3A8A] dark:text-[#93C5FD]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>即時翻譯中...</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildGoogleTranslateUrl(
                    sourceMode === 'paste'
                      ? pasteText
                      : paper
                        ? [paper.title, paper.abstract].filter(Boolean).join('\n\n')
                        : '',
                    sourceMode === 'pdf',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={sourceMode === 'pdf' ? '開啟 Google 翻譯文件頁上傳 PDF' : '將原文帶入 Google 翻譯網頁'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{sourceMode === 'pdf' ? 'Google 文件翻譯' : 'Google 翻譯網頁'}</span>
                </a>
                {paper && outputText.trim() && (
                  <button
                    type="button"
                    disabled={saving || busy}
                    onClick={() => void handleSaveToPaper()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? '儲存中' : '儲存至書庫'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!outputText.trim()}
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '已複製' : '複製譯文'}</span>
                </button>
                <button
                  type="button"
                  disabled={!outputText.trim()}
                  onClick={handleDownloadMd}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>匯出 .md</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              {errorMsg && (
                <div className="p-3.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              {titleZh && sourceMode === 'paper' && !bilingual && (
                <div className="pb-3 border-b border-slate-200/80 dark:border-zinc-800/80">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    繁體中文標題
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100 leading-snug">
                    {titleZh}
                  </h3>
                </div>
              )}

              {outputText ? (
                <div className="text-[14px] text-slate-800 dark:text-zinc-200 leading-[1.85] whitespace-pre-wrap">
                  {outputText}
                </div>
              ) : !busy ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
                  <Languages className="w-9 h-9 text-slate-300 dark:text-zinc-600 mb-3" />
                  <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                    點選左側「開始翻譯成繁體中文」
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400 max-w-sm leading-relaxed">
                    翻譯結果將即時顯示於此，保留學術專有名詞中英對照，並可一鍵儲存至書庫或匯出成 Markdown 譯文檔。
                  </p>
                </div>
              ) : (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <Loader2 className="w-6 h-6 text-[#1E3A8A] dark:text-[#60A5FA] animate-spin" />
                  <span>正在解析學術脈絡並即時翻譯為繁體中文...</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
