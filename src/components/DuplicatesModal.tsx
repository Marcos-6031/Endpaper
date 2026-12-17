import React from 'react';
import { CheckCircle2, CopyCheck, Trash2, X } from 'lucide-react';
import { PaperDraft, PaperReference } from '../types/library';
import { DuplicateCluster, formatShortAuthors } from '../utils/citationFormatter';

interface DuplicatesModalProps {
  open: boolean;
  clusters: DuplicateCluster[];
  storedPdfIds: Set<string>;
  onClose: () => void;
  onUpdatePaper: (paperId: string, patch: Partial<PaperDraft>) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const DuplicatesModal: React.FC<DuplicatesModalProps> = ({
  open,
  clusters,
  storedPdfIds,
  onClose,
  onUpdatePaper,
  onNotify,
}) => {
  if (!open) return null;

  const handleTrashOne = async (paper: PaperReference) => {
    await onUpdatePaper(paper.id, { trashed: true });
    onNotify(`已將重複文獻《${paper.title.slice(0, 28)}》移至回收桶`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="重複文獻檢查與整理"
    >
      <div className="w-full max-w-2xl max-h-[82vh] flex flex-col bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-lg shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CopyCheck className="w-5 h-5 text-[#1E3A8A] dark:text-[#60A5FA]" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
                重複文獻檢查
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                比對書庫中 DOI 或標題完全相同的文獻，協助您保持參考書目整潔
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {clusters.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                書庫中沒有發現重複文獻
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                所有收藏論文的 DOI 與標題均為唯一紀錄。
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {clusters.map((cluster, idx) => (
                <div
                  key={idx}
                  className="border border-slate-200 dark:border-zinc-800 rounded-md overflow-hidden"
                >
                  <div className="px-4 py-2 bg-[#F8F9FA] dark:bg-[#11141C] border-b border-slate-200 dark:border-zinc-800 text-xs font-medium text-slate-600 dark:text-zinc-300">
                    重複原因：{cluster.reason}（共 {cluster.papers.length} 筆）
                  </div>
                  <div className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                    {cluster.papers.map((p) => {
                      const hasPdf = storedPdfIds.has(p.id) || Boolean(p.pdfUrl);
                      const hasNotes = Boolean(
                        p.notes.personalNotes || p.notes.keyFindings || p.excerpts.length > 0,
                      );
                      return (
                        <div
                          key={p.id}
                          className="p-4 flex items-center justify-between gap-4 text-xs"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                              {p.title}
                            </div>
                            <div className="text-slate-500 dark:text-zinc-400 flex items-center flex-wrap gap-x-2">
                              <span>{formatShortAuthors(p.authors)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">{p.year || '年份未知'}</span>
                              {hasPdf && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#1E3A8A] dark:text-[#93C5FD]">含 PDF 附件</span>
                                </>
                              )}
                              {hasNotes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 dark:text-emerald-400">含閱讀筆記</span>
                                </>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleTrashOne(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0 whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>移至回收桶</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
