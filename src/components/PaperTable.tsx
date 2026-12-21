import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Copy,
  Download,
  FileText,
  FolderInput,
  Languages,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CitationStyle,
  PaperReference,
  READING_STATUS_LABELS,
  REFERENCE_TYPE_LABELS,
  ReferenceGroup,
} from '../types/library';
import { formatCitation, formatShortAuthors } from '../utils/citationFormatter';
import { exportToBibTeX, exportToRIS, triggerTextDownload } from '../utils/bibtexRisParser';

export type SortField = 'createdAtMs' | 'year' | 'author' | 'title' | 'rating';
export type SortDirection = 'asc' | 'desc';

interface PaperTableProps {
  papers: PaperReference[];
  groups: ReferenceGroup[];
  selectedPaperId: string | null;
  checkedIds: Set<string>;
  storedPdfIds: Set<string>;
  isTrashView: boolean;
  loading: boolean;
  isCloudUser: boolean;
  canSeedStarter: boolean;
  citationStyle: CitationStyle;
  sortField: SortField;
  sortDir: SortDirection;
  onSortChange: (field: SortField) => void;
  onSelectPaper: (paperId: string) => void;
  onToggleCheck: (paperId: string) => void;
  onToggleCheckAll: () => void;
  onClearChecked: () => void;
  onToggleStar: (paper: PaperReference) => void;
  onOpenPdf: (paper: PaperReference) => void;
  onOpenTranslator: (paper: PaperReference) => void;
  onBatchAssignGroup: (paperIds: string[], groupId: string) => Promise<void>;
  onBatchTrash: (paperIds: string[], trashed: boolean) => Promise<void>;
  onBatchDeletePermanently: (paperIds: string[]) => Promise<void>;
  onOpenImport: () => void;
  onSeedStarter: () => Promise<void>;
  onDropFiles: (files: FileList) => void;
  onNotify: (msg: string) => void;
}

export const PaperTable: React.FC<PaperTableProps> = ({
  papers,
  groups,
  selectedPaperId,
  checkedIds,
  storedPdfIds,
  isTrashView,
  loading,
  isCloudUser,
  canSeedStarter,
  citationStyle,
  sortField,
  sortDir,
  onSortChange,
  onSelectPaper,
  onToggleCheck,
  onToggleCheckAll,
  onClearChecked,
  onToggleStar,
  onOpenPdf,
  onOpenTranslator,
  onBatchAssignGroup,
  onBatchTrash,
  onBatchDeletePermanently,
  onOpenImport,
  onSeedStarter,
  onDropFiles,
  onNotify,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const allChecked = papers.length > 0 && papers.every((p) => checkedIds.has(p.id));
  const checkedPapers = papers.filter((p) => checkedIds.has(p.id));

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1 opacity-80" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1 opacity-80" />
    );
  };

  const handleBatchCopyCitations = async () => {
    if (checkedPapers.length === 0) return;
    const text = checkedPapers.map((p) => formatCitation(p, citationStyle)).join('\n\n');
    await navigator.clipboard.writeText(text);
    onNotify(`已複製 ${checkedPapers.length} 篇參考文獻格式`);
  };

  const handleBatchExportBib = () => {
    if (checkedPapers.length === 0) return;
    triggerTextDownload('folionote_references.bib', exportToBibTeX(checkedPapers));
    onNotify(`已匯出 ${checkedPapers.length} 篇 BibTeX 書目檔`);
  };

  const handleBatchExportRis = () => {
    if (checkedPapers.length === 0) return;
    triggerTextDownload('folionote_references.ris', exportToRIS(checkedPapers));
    onNotify(`已匯出 ${checkedPapers.length} 篇 EndNote RIS 書目檔`);
  };

  const statusTextColor = (status: PaperReference['status']) => {
    if (status === 'read') return 'text-emerald-700 dark:text-emerald-400';
    if (status === 'reading') return 'text-amber-700 dark:text-amber-400';
    return 'text-slate-500 dark:text-zinc-400';
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 min-w-0 flex flex-col bg-white dark:bg-[#141821] overflow-hidden"
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="absolute inset-3 z-30 rounded-lg border-2 border-dashed border-[#1E3A8A] dark:border-[#60A5FA] bg-[#1E3A8A]/5 dark:bg-[#1E3A8A]/20 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-8 h-8 text-[#1E3A8A] dark:text-[#60A5FA]" />
          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            放開以匯入 PDF 論文、BibTeX（.bib）或 RIS / EndNote（.ris, .enw）檔案
          </p>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            系統將自動掃描 PDF 內嵌 DOI 並補全期刊書目資訊
          </p>
        </div>
      )}

      {/* Contextual Batch Action Bar */}
      {checkedPapers.length > 0 && (
        <div className="px-4 py-2 bg-[#EEF2FF] dark:bg-[#1A2236] border-b border-[#C7D2FE] dark:border-[#2E3A59] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-3 text-xs font-medium text-[#1E3A8A] dark:text-[#BFDBFE]">
            <span className="font-mono-tabular">已選取 {checkedPapers.length} 篇文獻</span>
            <button
              type="button"
              onClick={onClearChecked}
              className="underline hover:opacity-80 whitespace-nowrap"
            >
              取消全選
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {!isTrashView && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setGroupMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    <span>加入群組</span>
                  </button>
                  {groupMenuOpen && (
                    <div className="absolute right-0 mt-1 w-48 py-1 bg-white dark:bg-[#1A1F2C] border border-slate-200 dark:border-zinc-700 rounded-md shadow-lg z-20">
                      {groups.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-slate-400">請先在左側新增群組</div>
                      ) : (
                        groups.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={async () => {
                              setGroupMenuOpen(false);
                              await onBatchAssignGroup(
                                checkedPapers.map((p) => p.id),
                                g.id,
                              );
                              onNotify(`已將 ${checkedPapers.length} 篇文獻加入「${g.name}」`);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 truncate"
                          >
                            {g.name}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleBatchCopyCitations()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>複製引用</span>
                </button>
                <button
                  type="button"
                  onClick={handleBatchExportBib}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>匯出 .bib</span>
                </button>
                <button
                  type="button"
                  onClick={handleBatchExportRis}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>匯出 .ris</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ids = checkedPapers.map((p) => p.id);
                    await onBatchTrash(ids, true);
                    onClearChecked();
                    onNotify(`已將 ${ids.length} 篇文獻移至回收桶`);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>移至回收桶</span>
                </button>
              </>
            )}

            {isTrashView && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const ids = checkedPapers.map((p) => p.id);
                    await onBatchTrash(ids, false);
                    onClearChecked();
                    onNotify(`已還原 ${ids.length} 篇文獻`);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#141821] text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>還原所選</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ids = checkedPapers.map((p) => p.id);
                    await onBatchDeletePermanently(ids);
                    onClearChecked();
                    onNotify(`已永久刪除 ${ids.length} 篇文獻`);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-rose-600 text-white rounded-md hover:bg-rose-700 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>永久刪除</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Data Grid */}
      <div className="flex-1 overflow-auto">
        {loading ? (
          <div className="divide-y divide-slate-200/70 dark:divide-zinc-800/70">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="px-4 py-3.5 flex items-center gap-4 animate-pulse">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-zinc-800 shrink-0" />
                <div className="w-12 h-3.5 rounded bg-slate-200 dark:bg-zinc-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-zinc-800" />
                  <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-zinc-800/60" />
                </div>
                <div className="w-16 h-3.5 rounded bg-slate-200 dark:bg-zinc-800 shrink-0" />
              </div>
            ))}
          </div>
        ) : papers.length === 0 ? (
          <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center px-6 py-12">
            <BookOpen className="w-9 h-9 text-slate-300 dark:text-zinc-600 mb-3" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
              {isTrashView ? '回收桶目前沒有文獻' : '此書庫清單尚無論文'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-zinc-400 max-w-md leading-relaxed">
              {isTrashView
                ? '刪除的文獻會暫存於此處，可隨時還原或永久清除。'
                : '您可以直接將下載的 PDF、BibTeX 或 RIS 檔案拖曳到此處，或透過 DOI 與線上期刊檢索一鍵收藏論文。'}
            </p>
            {!isTrashView && (
              <div className="mt-5 flex items-center gap-3 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>匯入第一篇論文</span>
                </button>
                {isCloudUser && canSeedStarter && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={async () => {
                      setSeeding(true);
                      try {
                        await onSeedStarter();
                        onNotify('已匯入 5 篇經典學術範例論文與預設研究群組');
                      } finally {
                        setSeeding(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{seeding ? '載入中...' : '載入經典範例書庫'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#F8F9FA] dark:bg-[#11141C] border-b border-slate-200 dark:border-zinc-800 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              <tr>
                <th className="w-10 pl-4 pr-2 py-2.5">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={onToggleCheckAll}
                    aria-label="全選文獻"
                    className="rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A] cursor-pointer"
                  />
                </th>
                <th className="w-16 px-1 py-2.5 text-center" aria-label="收藏、附件與翻譯">
                  工具
                </th>
                <th className="px-3 py-2.5 w-[20%] min-w-[140px]">
                  <button
                    type="button"
                    onClick={() => onSortChange('author')}
                    className="hover:text-slate-900 dark:hover:text-zinc-100 whitespace-nowrap"
                  >
                    作者{renderSortIcon('author')}
                  </button>
                </th>
                <th className="px-2 py-2.5 w-16 text-right">
                  <button
                    type="button"
                    onClick={() => onSortChange('year')}
                    className="hover:text-slate-900 dark:hover:text-zinc-100 whitespace-nowrap"
                  >
                    年份{renderSortIcon('year')}
                  </button>
                </th>
                <th className="px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onSortChange('title')}
                    className="hover:text-slate-900 dark:hover:text-zinc-100 whitespace-nowrap"
                  >
                    標題與期刊來源{renderSortIcon('title')}
                  </button>
                </th>
                <th className="px-3 py-2.5 w-20 text-right hidden xl:table-cell">狀態</th>
                <th className="px-3 py-2.5 pr-4 w-20 text-right hidden 2xl:table-cell">
                  <button
                    type="button"
                    onClick={() => onSortChange('rating')}
                    className="hover:text-slate-900 dark:hover:text-zinc-100 whitespace-nowrap"
                  >
                    評分{renderSortIcon('rating')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-zinc-800/75 text-[13px]">
              {papers.map((paper) => {
                const isSelected = paper.id === selectedPaperId;
                const isChecked = checkedIds.has(paper.id);
                const hasPdf = storedPdfIds.has(paper.id) || Boolean(paper.pdfUrl);

                return (
                  <tr
                    key={paper.id}
                    onClick={() => onSelectPaper(paper.id)}
                    className={`cursor-pointer transition-colors duration-100 ${
                      isSelected
                        ? 'bg-[#1E3A8A]/[0.07] dark:bg-[#60A5FA]/[0.12]'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <td
                      className="pl-4 pr-2 py-2.5 align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleCheck(paper.id)}
                        aria-label={`選取 ${paper.title}`}
                        className="mt-0.5 rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A] cursor-pointer"
                      />
                    </td>

                    <td
                      className="px-1 py-2.5 align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleStar(paper)}
                          aria-label={paper.starred ? '取消星號' : '加入星號收藏'}
                          className={`p-0.5 rounded transition-colors ${
                            paper.starred
                              ? 'text-amber-500'
                              : 'text-slate-300 dark:text-zinc-600 hover:text-amber-500'
                          }`}
                        >
                          <Star
                            className="w-3.5 h-3.5"
                            fill={paper.starred ? 'currentColor' : 'none'}
                          />
                        </button>
                        {hasPdf ? (
                          <button
                            type="button"
                            onClick={() => onOpenPdf(paper)}
                            title={
                              storedPdfIds.has(paper.id)
                                ? `開啟本機 PDF：${paper.pdfFileName || 'paper.pdf'}`
                                : '開啟線上 PDF 全文'
                            }
                            aria-label="閱讀 PDF 全文"
                            className="p-0.5 rounded text-[#1E3A8A] dark:text-[#60A5FA] hover:bg-[#1E3A8A]/10"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="w-4 h-4 inline-block" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenTranslator(paper)}
                          title="將此論文翻譯為繁體中文"
                          aria-label={`將 ${paper.title} 翻譯為繁體中文`}
                          className={`p-0.5 rounded transition-colors ${
                            paper.translation?.titleZh ||
                            paper.translation?.abstractZh ||
                            paper.translation?.fullTextZh
                              ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                              : 'text-slate-400 dark:text-zinc-500 hover:text-[#1E3A8A] dark:hover:text-[#60A5FA] hover:bg-[#1E3A8A]/10'
                          }`}
                        >
                          <Languages className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top text-slate-700 dark:text-zinc-300">
                      <div className="truncate max-w-[190px]" title={paper.authors.join(', ')}>
                        {formatShortAuthors(paper.authors)}
                      </div>
                    </td>

                    <td className="px-2 py-2.5 align-top text-right font-mono-tabular text-xs text-slate-600 dark:text-zinc-400">
                      {paper.year > 0 ? paper.year : '—'}
                    </td>

                    <td className="px-3 py-2.5 align-top min-w-[240px]">
                      <div
                        className={`font-medium leading-snug line-clamp-2 ${
                          isSelected
                            ? 'text-[#1E3A8A] dark:text-[#BFDBFE]'
                            : 'text-slate-900 dark:text-zinc-100'
                        }`}
                      >
                        {paper.title}
                      </div>
                      <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        {paper.journal && <span className="truncate max-w-[260px] italic">{paper.journal}</span>}
                        {paper.journal && <span aria-hidden="true">·</span>}
                        <span>{REFERENCE_TYPE_LABELS[paper.referenceType]}</span>
                        {paper.doi && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular truncate max-w-[160px]">{paper.doi}</span>
                          </>
                        )}
                        {paper.tags.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[180px]">
                              {paper.tags.slice(0, 3).join(' / ')}
                            </span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top text-right hidden xl:table-cell whitespace-nowrap">
                      <span className={`text-xs font-medium ${statusTextColor(paper.status)}`}>
                        {READING_STATUS_LABELS[paper.status]}
                      </span>
                    </td>

                    <td className="px-3 py-2.5 pr-4 align-top text-right hidden 2xl:table-cell whitespace-nowrap font-mono-tabular text-xs text-amber-600 dark:text-amber-400">
                      {paper.rating > 0 ? `${paper.rating}/5` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
