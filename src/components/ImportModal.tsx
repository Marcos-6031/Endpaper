import React, { useRef, useState } from 'react';
import {
  Check,
  FileCode2,
  FileText,
  Globe,
  Loader2,
  PenLine,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_REFERENCE_TYPES,
  createEmptyPaperDraft,
  generateSafeDocId,
  PaperDraft,
  PaperReference,
  REFERENCE_TYPE_LABELS,
  ReferenceGroup,
  ReferenceType,
} from '../types/library';
import { lookupByArxiv, lookupByDoi, OnlineSearchResult, searchOnlinePapers } from '../utils/academicLookup';
import { parseReferenceImportText } from '../utils/bibtexRisParser';
import { extractPdfMetadataFromFile, savePdfBlob } from '../utils/pdfStorage';
import { formatShortAuthors } from '../utils/citationFormatter';

type ImportTab = 'online' | 'pdf' | 'bibtex' | 'manual';

interface ImportModalProps {
  open: boolean;
  initialTab?: ImportTab;
  groups: ReferenceGroup[];
  defaultGroupId?: string;
  onClose: () => void;
  onAddPaper: (draft: Partial<PaperDraft>, preferredId?: string) => Promise<PaperReference>;
  onAddPapersBatch: (drafts: Partial<PaperDraft>[]) => Promise<PaperReference[]>;
  onPdfAttached: () => void;
  onNotify: (msg: string) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialTab = 'online',
  groups,
  defaultGroupId = '',
  onClose,
  onAddPaper,
  onAddPapersBatch,
  onPdfAttached,
  onNotify,
}) => {
  const [tab, setTab] = useState<ImportTab>(initialTab);
  const [targetGroupId, setTargetGroupId] = useState<string>(defaultGroupId);

  // Tab 1: Online search / DOI / arXiv
  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<OnlineSearchResult[]>([]);
  const [importedResultIds, setImportedResultIds] = useState<Set<string>>(new Set());

  // Tab 2: PDF upload
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfLogs, setPdfLogs] = useState<{ name: string; status: string; ok: boolean }[]>([]);
  const pdfFileInputRef = useRef<HTMLInputElement>(null);

  // Tab 3: BibTeX / RIS / EndNote
  const [rawBibText, setRawBibText] = useState('');
  const [bibBusy, setBibBusy] = useState(false);
  const bibFileInputRef = useRef<HTMLInputElement>(null);

  // Tab 4: Manual entry
  const [mTitle, setMTitle] = useState('');
  const [mAuthors, setMAuthors] = useState('');
  const [mYear, setMYear] = useState(String(new Date().getFullYear()));
  const [mType, setMType] = useState<ReferenceType>('journal');
  const [mJournal, setMJournal] = useState('');
  const [mVolume, setMVolume] = useState('');
  const [mIssue, setMIssue] = useState('');
  const [mPages, setMPages] = useState('');
  const [mDoi, setMDoi] = useState('');
  const [mUrl, setMUrl] = useState('');
  const [mAbstract, setMAbstract] = useState('');
  const [mTags, setMTags] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  if (!open) return null;

  const parsedBib = parseReferenceImportText(rawBibText);

  const handleOnlineSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchOnlinePapers(queryText);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('查無相符文獻，請嘗試更換關鍵字或直接貼上完整 DOI 編號。');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '檢索失敗，請稍後再試。');
    } finally {
      setSearching(false);
    }
  };

  const handleImportOnlineResult = async (res: OnlineSearchResult) => {
    const groupIds = targetGroupId ? [targetGroupId] : [];
    await onAddPaper({ ...res.draft, groupIds });
    setImportedResultIds((prev) => new Set(prev).add(res.id));
    onNotify(`已收藏《${res.draft.title.slice(0, 36)}》`);
  };

  const handleProcessPdfFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setPdfBusy(true);
    const logs: { name: string; status: string; ok: boolean }[] = [];
    const groupIds = targetGroupId ? [targetGroupId] : [];

    for (const file of Array.from(fileList)) {
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        logs.push({ name: file.name, status: '略過：非 PDF 格式檔案', ok: false });
        continue;
      }
      try {
        const hints = await extractPdfMetadataFromFile(file);
        let draft: PaperDraft = createEmptyPaperDraft({
          title: hints.title,
          authors: hints.authors,
          year: hints.year,
          doi: hints.doi,
          arxivId: hints.arxivId,
          pdfFileName: file.name,
          groupIds,
        });

        let sourceNote = '已解析 PDF 檔案並建立書目';
        if (hints.doi) {
          try {
            const enriched = await lookupByDoi(hints.doi);
            draft = {
              ...enriched.draft,
              pdfFileName: file.name,
              groupIds,
            };
            sourceNote = `自動偵測 DOI（${hints.doi}）並補全期刊書目`;
          } catch {
            // Keep locally extracted hints
          }
        } else if (hints.arxivId) {
          try {
            const enriched = await lookupByArxiv(hints.arxivId);
            draft = {
              ...enriched.draft,
              pdfFileName: file.name,
              groupIds,
            };
            sourceNote = `自動偵測 arXiv:${hints.arxivId} 並補全書目`;
          } catch {
            // Keep locally extracted hints
          }
        }

        const paperId = generateSafeDocId('ref');
        await savePdfBlob(paperId, file);
        await onAddPaper(draft, paperId);
        onPdfAttached();
        logs.push({ name: file.name, status: sourceNote, ok: true });
      } catch (err) {
        logs.push({
          name: file.name,
          status: err instanceof Error ? err.message : '匯入失敗',
          ok: false,
        });
      }
    }

    setPdfLogs((prev) => [...logs, ...prev]);
    setPdfBusy(false);
    const okCount = logs.filter((l) => l.ok).length;
    if (okCount > 0) {
      onNotify(`成功匯入 ${okCount} 份 PDF 論文至數位書庫`);
    }
    if (pdfFileInputRef.current) pdfFileInputRef.current.value = '';
  };

  const handleBibFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawBibText(text);
    if (bibFileInputRef.current) bibFileInputRef.current.value = '';
  };

  const handleImportBibBatch = async () => {
    if (parsedBib.entries.length === 0) return;
    setBibBusy(true);
    try {
      const groupIds = targetGroupId ? [targetGroupId] : [];
      const payload = parsedBib.entries.map((entry) => ({
        ...entry,
        groupIds: groupIds.length > 0 ? groupIds : entry.groupIds,
      }));
      await onAddPapersBatch(payload);
      onNotify(`成功批次匯入 ${payload.length} 篇參考文獻`);
      setRawBibText('');
      onClose();
    } finally {
      setBibBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    setManualBusy(true);
    try {
      const authors = mAuthors
        .split(/\r?\n|;|,/)
        .map((s) => s.trim())
        .filter(Boolean);
      const tags = mTags
        .split(/[,，;]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedYear = Number(mYear.trim());
      await onAddPaper({
        title: mTitle.trim(),
        authors,
        year: Number.isFinite(parsedYear) ? parsedYear : 0,
        referenceType: mType,
        journal: mJournal,
        volume: mVolume,
        issue: mIssue,
        pages: mPages,
        doi: mDoi,
        url: mUrl,
        abstract: mAbstract,
        tags,
        groupIds: targetGroupId ? [targetGroupId] : [],
      });
      onNotify(`已建立文獻《${mTitle.trim().slice(0, 32)}》`);
      onClose();
    } finally {
      setManualBusy(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="匯入論文與期刊文獻"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-lg shadow-xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
              匯入論文與期刊文獻
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              支援 DOI / arXiv 線上檢索、本機 PDF 自動解析、BibTeX / RIS / EndNote 書目匯入
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs & Target Folder Selector */}
        <div className="px-6 py-2.5 bg-[#F8F9FA] dark:bg-[#11141C] border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 flex-wrap shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-zinc-800/80 rounded-md overflow-x-auto">
            {(
              [
                ['online', 'DOI / 線上檢索', Globe],
                ['pdf', '匯入 PDF 檔', FileText],
                ['bibtex', 'BibTeX / RIS', FileCode2],
                ['manual', '手動建檔', PenLine],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  tab === key
                    ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {groups.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="import-target-group"
                className="text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap"
              >
                歸類至群組
              </label>
              <select
                id="import-target-group"
                value={targetGroupId}
                onChange={(e) => setTargetGroupId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-800 dark:text-zinc-200 focus:outline-none"
              >
                <option value="">不指定（全部文獻）</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: ONLINE / DOI / ARXIV SEARCH */}
          {tab === 'online' && (
            <div className="space-y-5">
              <form onSubmit={handleOnlineSearch} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="輸入 DOI（10.1038/...）、arXiv 編號（1706.03762）或論文標題關鍵字..."
                    autoFocus
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !queryText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>檢索書目</span>
                </button>
              </form>

              <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                <span>快速測試：</span>
                {[
                  ['Nature DOI', '10.1038/s41586-023-06221-2'],
                  ['arXiv 論文', '2302.13971'],
                  ['關鍵字搜尋', 'Retrieval-Augmented Generation'],
                ].map(([label, sample]) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQueryText(sample)}
                    className="text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                  >
                    {label}（{sample}）
                  </button>
                ))}
              </div>

              {searchError && (
                <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                  {searchError}
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-md">
                  {searchResults.map((res) => {
                    const imported = importedResultIds.has(res.id);
                    return (
                      <div
                        key={res.id}
                        className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-zinc-800/30"
                      >
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-snug">
                            {res.draft.title}
                          </h3>
                          <div className="text-xs text-slate-600 dark:text-zinc-400">
                            {formatShortAuthors(res.draft.authors)}
                          </div>
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                            {res.draft.journal && <span className="italic">{res.draft.journal}</span>}
                            {res.draft.year > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular">{res.draft.year}</span>
                              </>
                            )}
                            {res.draft.doi && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular">{res.draft.doi}</span>
                              </>
                            )}
                            {typeof res.citedByCount === 'number' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular">引用 {res.citedByCount} 次</span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={imported}
                          onClick={() => void handleImportOnlineResult(res)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md shrink-0 whitespace-nowrap transition-colors ${
                            imported
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900'
                              : 'bg-[#1E3A8A] text-white hover:bg-[#1E40AF]'
                          }`}
                        >
                          {imported ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>已收藏</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>加入書庫</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PDF UPLOAD */}
          {tab === 'pdf' && (
            <div className="space-y-5">
              <input
                ref={pdfFileInputRef}
                type="file"
                accept="application/pdf"
                multiple
                onChange={(e) => void handleProcessPdfFiles(e.target.files)}
                className="hidden"
              />
              <div
                onClick={() => pdfFileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleProcessPdfFiles(e.dataTransfer.files);
                }}
                className="border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-lg p-10 text-center cursor-pointer hover:border-[#1E3A8A] dark:hover:border-[#60A5FA] hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors"
              >
                {pdfBusy ? (
                  <Loader2 className="w-8 h-8 text-[#1E3A8A] dark:text-[#60A5FA] mx-auto animate-spin mb-3" />
                ) : (
                  <Upload className="w-8 h-8 text-slate-400 dark:text-zinc-500 mx-auto mb-3" />
                )}
                <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {pdfBusy ? '正在解析 PDF 並比對期刊書目...' : '點擊選擇或拖曳本機 PDF 論文至此處'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                  支援多檔同時匯入。系統會自動掃描 PDF 內的 DOI 與 arXiv 編號補全期刊書目，並將全文安全保存在您的瀏覽器離線保存庫供即時開啟閱讀。
                </p>
              </div>

              {pdfLogs.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-md text-xs">
                  {pdfLogs.map((log, i) => (
                    <div key={`${log.name}_${i}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                        {log.name}
                      </span>
                      <span
                        className={`shrink-0 ${
                          log.ok
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BIBTEX / RIS / ENDNOTE */}
          {tab === 'bibtex' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  貼上從 Google Scholar、IEEE Xplore、PubMed、Scopus 或 EndNote 匯出的 BibTeX（.bib）、RIS（.ris）或 EndNote（.enw）內容。
                </p>
                <input
                  ref={bibFileInputRef}
                  type="file"
                  accept=".bib,.ris,.enw,.txt"
                  onChange={(e) => void handleBibFileUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bibFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>載入 .bib / .ris / .enw 檔案</span>
                </button>
              </div>

              <textarea
                rows={9}
                value={rawBibText}
                onChange={(e) => setRawBibText(e.target.value)}
                placeholder={`@article{vaswani2017attention,\n  title={Attention Is All You Need},\n  author={Vaswani, Ashish and Shazeer, Noam},\n  journal={NeurIPS},\n  year={2017}\n}`}
                className="w-full p-3 text-xs font-mono-tabular bg-white dark:bg-[#0D1017] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
              />

              <div className="flex items-center justify-between gap-4 pt-1">
                <div className="text-xs text-slate-600 dark:text-zinc-400">
                  {parsedBib.entries.length > 0 ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium font-mono-tabular">
                      已偵測 {parsedBib.format.toUpperCase()} 格式：共 {parsedBib.entries.length} 篇文獻可供匯入
                    </span>
                  ) : rawBibText.trim() ? (
                    <span className="text-amber-700 dark:text-amber-400">
                      尚未辨識到有效的 BibTeX（@article...）、RIS（TY - ...）或 EndNote（%0 ...）段落
                    </span>
                  ) : (
                    <span>支援一次批次貼上多筆文獻</span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={parsedBib.entries.length === 0 || bibBusy}
                  onClick={() => void handleImportBibBatch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{bibBusy ? '匯入中...' : `匯入 ${parsedBib.entries.length} 篇文獻`}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: MANUAL ENTRY */}
          {tab === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  論文標題 *
                </label>
                <input
                  type="text"
                  required
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  placeholder="請輸入完整論文或專書標題"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    作者（以逗號、分號或換行分隔）
                  </label>
                  <input
                    type="text"
                    value={mAuthors}
                    onChange={(e) => setMAuthors(e.target.value)}
                    placeholder="例如：王小明, 李大華 或 Jane Doe; John Smith"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    發表年份
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={2100}
                    value={mYear}
                    onChange={(e) => setMYear(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    文獻類型
                  </label>
                  <select
                    value={mType}
                    onChange={(e) => setMType(e.target.value as ReferenceType)}
                    className={inputClass}
                  >
                    {ALLOWED_REFERENCE_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {REFERENCE_TYPE_LABELS[rt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    期刊 / 會議名稱 / 學校系所
                  </label>
                  <input
                    type="text"
                    value={mJournal}
                    onChange={(e) => setMJournal(e.target.value)}
                    placeholder="例如：Nature、IEEE TPAMI、國立臺灣大學資訊工程學研究所"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    卷（Volume）
                  </label>
                  <input
                    type="text"
                    value={mVolume}
                    onChange={(e) => setMVolume(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    期（Issue）
                  </label>
                  <input
                    type="text"
                    value={mIssue}
                    onChange={(e) => setMIssue(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    頁碼（Pages）
                  </label>
                  <input
                    type="text"
                    value={mPages}
                    onChange={(e) => setMPages(e.target.value)}
                    placeholder="102-118"
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    DOI
                  </label>
                  <input
                    type="text"
                    value={mDoi}
                    onChange={(e) => setMDoi(e.target.value)}
                    placeholder="10.1038/..."
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    關鍵字（以逗號分隔）
                  </label>
                  <input
                    type="text"
                    value={mTags}
                    onChange={(e) => setMTags(e.target.value)}
                    placeholder="Machine Learning, Medical Imaging"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  論文網址（URL）
                </label>
                <input
                  type="url"
                  value={mUrl}
                  onChange={(e) => setMUrl(e.target.value)}
                  placeholder="https://..."
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                  摘要（選填）
                </label>
                <textarea
                  rows={3}
                  value={mAbstract}
                  onChange={(e) => setMAbstract(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md whitespace-nowrap"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={manualBusy || !mTitle.trim()}
                  className="px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
                >
                  {manualBusy ? '建立中...' : '儲存至書庫'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
