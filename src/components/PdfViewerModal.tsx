import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Languages,
  PanelRightClose,
  PanelRightOpen,
  Save,
  X,
} from 'lucide-react';
import { PaperDraft, PaperReference } from '../types/library';
import { getPdfRecord } from '../utils/pdfStorage';
import { TranslationPanel } from './TranslationPanel';

interface PdfViewerModalProps {
  paper: PaperReference | null;
  onClose: () => void;
  onUpdatePaper: (paperId: string, patch: Partial<PaperDraft>) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  paper,
  onClose,
  onUpdatePaper,
  onNotify,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [hasLocalPdf, setHasLocalPdf] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [showSidePane, setShowSidePane] = useState(true);
  const [sideTab, setSideTab] = useState<'translate' | 'notes'>('translate');
  const [quickNote, setQuickNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paper) return;
    setQuickNote(paper.notes.personalNotes || '');
    let activeUrl: string | null = null;
    let cancelled = false;
    setLoadingPdf(true);

    const load = async () => {
      const record = await getPdfRecord(paper.id);
      if (cancelled) return;
      if (record?.blob) {
        activeUrl = URL.createObjectURL(record.blob);
        setBlobUrl(activeUrl);
        setHasLocalPdf(true);
      } else {
        setBlobUrl(null);
        setHasLocalPdf(false);
      }
      setLoadingPdf(false);
    };
    void load();

    return () => {
      cancelled = true;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [paper?.id]);

  if (!paper) return null;

  const embedUrl = blobUrl || paper.pdfUrl || null;

  const handleSaveQuickNote = async () => {
    setSaving(true);
    try {
      await onUpdatePaper(paper.id, {
        notes: {
          ...paper.notes,
          personalNotes: quickNote,
        },
      });
      onNotify('閱讀隨筆已同步儲存');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-[1px] p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`PDF 閱讀器：${paper.title}`}
    >
      <div className="flex-1 flex flex-col bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-lg shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="h-13 px-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#1E3A8A] dark:text-[#60A5FA] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
              {paper.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {paper.pdfUrl && (
              <a
                href={paper.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>新分頁開啟</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowSidePane((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              {showSidePane ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" />
              )}
              <span>{showSidePane ? '收合輔助欄' : '開啟翻譯與筆記'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉 PDF 閱讀器"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Split PDF Viewport + Side Translation / Notes Pane */}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 bg-slate-100 dark:bg-[#0B0E14] relative">
            {loadingPdf ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                正在載入 PDF 全文...
              </div>
            ) : embedUrl ? (
              <iframe
                src={embedUrl}
                title={paper.title}
                className="w-full h-full border-0"
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                <FileText className="w-10 h-10 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                  此裝置尚未儲存該篇論文的本機 PDF 檔案
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm">
                  您可以在右側詳情欄重新附加本機下載的 PDF，或透過原文網址前往期刊網站檢視。
                </p>
              </div>
            )}
          </div>

          {showSidePane && (
            <div className="w-80 lg:w-[420px] border-l border-slate-200 dark:border-zinc-800 bg-[#F8F9FA] dark:bg-[#11141C] flex flex-col shrink-0">
              {/* Side Pane Switcher */}
              <div className="px-4 h-11 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#141821] flex items-center gap-5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSideTab('translate')}
                  className={`relative h-full inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                    sideTab === 'translate'
                      ? 'text-[#1E3A8A] dark:text-[#93C5FD]'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>繁中翻譯對照</span>
                  {sideTab === 'translate' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('notes')}
                  className={`relative h-full inline-flex items-center text-xs font-semibold whitespace-nowrap ${
                    sideTab === 'notes'
                      ? 'text-[#1E3A8A] dark:text-[#93C5FD]'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>閱讀隨筆</span>
                  {sideTab === 'notes' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1E3A8A] dark:bg-[#60A5FA]" />
                  )}
                </button>
              </div>

              {sideTab === 'translate' ? (
                <div className="flex-1 overflow-y-auto p-4">
                  <TranslationPanel
                    paper={paper}
                    hasLocalPdf={hasLocalPdf}
                    onUpdatePaper={onUpdatePaper}
                    onNotify={onNotify}
                    compact
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      閱讀筆記（個人評註）
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveQuickNote()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#1E3A8A] text-white rounded hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      <Save className="w-3 h-3" />
                      <span>{saving ? '儲存中' : '儲存'}</span>
                    </button>
                  </div>
                  <textarea
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder="邊閱讀論文邊記錄重點公式、實驗設計缺陷、或準備引用的段落..."
                    className="flex-1 w-full p-3 text-xs leading-relaxed bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md text-slate-800 dark:text-zinc-200 resize-none focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
