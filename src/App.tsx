import React, { useEffect, useMemo, useState } from 'react';
import {
  CopyCheck,
  Download,
  Languages,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LibraryFilterView, Sidebar } from './components/Sidebar';
import { PaperTable, SortDirection, SortField } from './components/PaperTable';
import { PaperInspector } from './components/PaperInspector';
import { ImportModal } from './components/ImportModal';
import { PdfViewerModal } from './components/PdfViewerModal';
import { DuplicatesModal } from './components/DuplicatesModal';
import { PaperTranslatorModal } from './components/PaperTranslatorModal';
import { useLibraryData } from './hooks/useLibraryData';
import {
  ALLOWED_REFERENCE_TYPES,
  CitationStyle,
  createEmptyPaperDraft,
  generateSafeDocId,
  PaperReference,
  READING_STATUS_LABELS,
  REFERENCE_TYPE_LABELS,
  ReferenceType,
} from './types/library';
import { findDuplicateGroups } from './utils/citationFormatter';
import {
  exportToBibTeX,
  exportToRIS,
  parseReferenceImportText,
  triggerTextDownload,
} from './utils/bibtexRisParser';
import { extractPdfMetadataFromFile, savePdfBlob } from './utils/pdfStorage';
import { lookupByArxiv, lookupByDoi } from './utils/academicLookup';

const THEME_STORAGE_KEY = 'folionote_theme_v1';

function WorkspaceApp() {
  const {
    cloudAvailable,
    user,
    authBusy,
    profile,
    papers,
    groups,
    loading,
    syncError,
    storedPdfIds,
    refreshStoredPdfIds,
    addPaper,
    addPapersBatch,
    updatePaper,
    deletePaperPermanently,
    createGroup,
    renameGroup,
    deleteGroup,
    seedStarterLibraryInCloud,
    updateCitationPreference,
    handleSignIn,
    handleSignOut,
  } = useLibraryData();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      try {
        localStorage.setItem(THEME_STORAGE_KEY, 'dark');
      } catch {
        // ignore
      }
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem(THEME_STORAGE_KEY, 'light');
      } catch {
        // ignore
      }
    }
  }, [darkMode]);

  const [activeView, setActiveView] = useState<LibraryFilterView>({ kind: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ReferenceType | 'all'>('all');
  const [sortField, setSortField] = useState<SortField>('createdAtMs');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');

  const [importOpen, setImportOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [translatorOpen, setTranslatorOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [pdfViewerPaperId, setPdfViewerPaperId] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.defaultCitationStyle) {
      setCitationStyle(profile.defaultCitationStyle);
    }
  }, [profile?.defaultCitationStyle]);

  const notify = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const duplicateClusters = useMemo(() => findDuplicateGroups(papers), [papers]);

  const filteredPapers = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const q = searchQuery.trim().toLowerCase();

    const list = papers.filter((p) => {
      if (activeView.kind === 'trash') {
        if (!p.trashed) return false;
      } else {
        if (p.trashed) return false;
        if (activeView.kind === 'recent' && p.createdAtMs < sevenDaysAgo) return false;
        if (activeView.kind === 'starred' && !p.starred) return false;
        if (activeView.kind === 'unfiled' && p.groupIds.length > 0) return false;
        if (activeView.kind === 'status' && p.status !== activeView.status) return false;
        if (activeView.kind === 'group' && !p.groupIds.includes(activeView.groupId)) return false;
        if (activeView.kind === 'tag' && !p.tags.includes(activeView.tag)) return false;
      }

      if (typeFilter !== 'all' && p.referenceType !== typeFilter) return false;

      if (q) {
        const haystack = [
          p.title,
          p.authors.join(' '),
          p.journal,
          String(p.year || ''),
          p.doi,
          p.arxivId,
          p.tags.join(' '),
          p.abstract,
          p.notes.personalNotes,
          p.notes.keyFindings,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'year':
          cmp = (a.year || 0) - (b.year || 0);
          break;
        case 'author':
          cmp = (a.authors[0] || '').localeCompare(b.authors[0] || '');
          break;
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'rating':
          cmp = a.rating - b.rating;
          break;
        default:
          cmp = a.createdAtMs - b.createdAtMs;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [papers, activeView, typeFilter, searchQuery, sortField, sortDir]);

  // Keep selectedPaperId valid
  useEffect(() => {
    if (filteredPapers.length === 0) {
      setSelectedPaperId(null);
      return;
    }
    if (!selectedPaperId || !filteredPapers.some((p) => p.id === selectedPaperId)) {
      setSelectedPaperId(filteredPapers[0].id);
    }
  }, [filteredPapers, selectedPaperId]);

  const selectedPaper = useMemo(
    () => papers.find((p) => p.id === selectedPaperId) || null,
    [papers, selectedPaperId],
  );

  const pdfViewerPaper = useMemo(
    () => papers.find((p) => p.id === pdfViewerPaperId) || null,
    [papers, pdfViewerPaperId],
  );

  const viewBreadcrumbTitle = useMemo(() => {
    switch (activeView.kind) {
      case 'all':
        return '全部文獻';
      case 'recent':
        return '最近匯入';
      case 'starred':
        return '星號收藏';
      case 'unfiled':
        return '未歸類文獻';
      case 'status':
        return `閱讀進度 / ${READING_STATUS_LABELS[activeView.status]}`;
      case 'group': {
        const g = groups.find((item) => item.id === activeView.groupId);
        return g ? `自訂群組 / ${g.name}` : '自訂群組';
      }
      case 'tag':
        return `關鍵字 / #${activeView.tag}`;
      case 'trash':
        return '回收桶';
    }
  }, [activeView, groups]);

  const handleSortChange = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'title' || field === 'author' ? 'asc' : 'desc');
    }
  };

  const handleToggleCheck = (paperId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(paperId)) next.delete(paperId);
      else next.add(paperId);
      return next;
    });
  };

  const handleToggleCheckAll = () => {
    const allChecked = filteredPapers.length > 0 && filteredPapers.every((p) => checkedIds.has(p.id));
    if (allChecked) {
      setCheckedIds(new Set());
    } else {
      setCheckedIds(new Set(filteredPapers.map((p) => p.id)));
    }
  };

  const handleBatchAssignGroup = async (paperIds: string[], groupId: string) => {
    for (const id of paperIds) {
      const p = papers.find((item) => item.id === id);
      if (!p || p.groupIds.includes(groupId)) continue;
      await updatePaper(id, { groupIds: [...p.groupIds, groupId] });
    }
  };

  const handleBatchTrash = async (paperIds: string[], trashed: boolean) => {
    for (const id of paperIds) {
      await updatePaper(id, { trashed });
    }
  };

  const handleBatchDeletePermanently = async (paperIds: string[]) => {
    for (const id of paperIds) {
      await deletePaperPermanently(id);
    }
  };

  const handleDropFilesOnTable = async (fileList: FileList) => {
    const files = Array.from(fileList);
    const defaultGroupIds = activeView.kind === 'group' ? [activeView.groupId] : [];
    let importedCount = 0;

    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        try {
          const hints = await extractPdfMetadataFromFile(file);
          let draft = createEmptyPaperDraft({
            title: hints.title,
            authors: hints.authors,
            year: hints.year,
            doi: hints.doi,
            arxivId: hints.arxivId,
            pdfFileName: file.name,
            groupIds: defaultGroupIds,
          });
          if (hints.doi) {
            try {
              const res = await lookupByDoi(hints.doi);
              draft = { ...res.draft, pdfFileName: file.name, groupIds: defaultGroupIds };
            } catch {
              // keep hints
            }
          } else if (hints.arxivId) {
            try {
              const res = await lookupByArxiv(hints.arxivId);
              draft = { ...res.draft, pdfFileName: file.name, groupIds: defaultGroupIds };
            } catch {
              // keep hints
            }
          }
          const paperId = generateSafeDocId('ref');
          await savePdfBlob(paperId, file);
          const created = await addPaper(draft, paperId);
          setSelectedPaperId(created.id);
          await refreshStoredPdfIds();
          importedCount++;
        } catch {
          // continue processing other files
        }
      } else if (lower.endsWith('.bib') || lower.endsWith('.ris') || lower.endsWith('.enw')) {
        const text = await file.text();
        const parsed = parseReferenceImportText(text);
        if (parsed.entries.length > 0) {
          const batch = parsed.entries.map((entry) => ({
            ...entry,
            groupIds: defaultGroupIds.length > 0 ? defaultGroupIds : entry.groupIds,
          }));
          await addPapersBatch(batch);
          importedCount += batch.length;
        }
      }
    }

    if (importedCount > 0) {
      notify(`拖曳匯入完成：共新增 ${importedCount} 篇文獻`);
    } else {
      notify('請拖曳有效的 .pdf、.bib、.ris 或 .enw 檔案');
    }
  };

  const handleCitationStyleChange = (style: CitationStyle) => {
    setCitationStyle(style);
    if (user) {
      void updateCitationPreference(style);
    }
  };

  const activeGroupIdForImport = activeView.kind === 'group' ? activeView.groupId : '';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F8F9FA] dark:bg-[#0D1017] text-slate-900 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <div className="hidden md:block h-full">
        <Sidebar
          activeView={activeView}
          onSelectView={(v) => {
            setActiveView(v);
            setCheckedIds(new Set());
          }}
          papers={papers}
          groups={groups}
          onCreateGroup={createGroup}
          onRenameGroup={renameGroup}
          onDeleteGroup={deleteGroup}
          user={user}
          cloudAvailable={cloudAvailable}
          authBusy={authBusy}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="relative z-10 h-full">
            <Sidebar
              activeView={activeView}
              onSelectView={(v) => {
                setActiveView(v);
                setCheckedIds(new Set());
              }}
              papers={papers}
              groups={groups}
              onCreateGroup={createGroup}
              onRenameGroup={renameGroup}
              onDeleteGroup={deleteGroup}
              user={user}
              cloudAvailable={cloudAvailable}
              authBusy={authBusy}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onCloseMobile={() => setMobileSidebarOpen(false)}
            />
          </div>
          <div
            className="flex-1 bg-slate-950/40"
            onClick={() => setMobileSidebarOpen(false)}
          />
        </div>
      )}

      {/* Center + Right Split Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top Workspace Header (SaaS Breadcrumb + Search + Primary Action Contract) */}
        <header className="h-14 px-4 sm:px-5 bg-white dark:bg-[#141821] border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          {/* Left: Mobile menu + Contextual Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="開啟側邊導覽列"
              className="md:hidden p-1.5 rounded-md text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {viewBreadcrumbTitle}
              </h1>
              <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                /
              </span>
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                {filteredPapers.length} 篇
              </span>
            </div>
          </div>

          {/* Right: Live Search, Tools, and Primary Import CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative hidden sm:block w-52 lg:w-64 xl:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋標題、作者、期刊、DOI、筆記..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#F8F9FA] dark:bg-[#11141C] border border-slate-200 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:bg-white dark:focus:bg-[#191D28]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as ReferenceType | 'all')}
              aria-label="依文獻類型篩選"
              className="hidden xl:block px-2.5 py-1.5 text-xs bg-[#F8F9FA] dark:bg-[#11141C] border border-slate-200 dark:border-zinc-700 rounded-md text-slate-700 dark:text-zinc-300 focus:outline-none"
            >
              <option value="all">全部類型</option>
              {ALLOWED_REFERENCE_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {REFERENCE_TYPE_LABELS[rt]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDuplicatesOpen(true)}
              title="檢查並清理重複文獻"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <CopyCheck className="w-3.5 h-3.5" />
              <span>
                重複檢查
                {duplicateClusters.length > 0 ? ` (${duplicateClusters.length})` : ''}
              </span>
            </button>

            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>匯出書庫</span>
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 py-1 bg-white dark:bg-[#1A1F2C] border border-slate-200 dark:border-zinc-700 rounded-md shadow-lg z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      if (filteredPapers.length === 0) {
                        notify('目前清單沒有可匯出的文獻');
                        return;
                      }
                      triggerTextDownload('folionote_library.bib', exportToBibTeX(filteredPapers));
                      notify(`已匯出目前清單共 ${filteredPapers.length} 篇（BibTeX）`);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    匯出目前清單為 BibTeX (.bib)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      if (filteredPapers.length === 0) {
                        notify('目前清單沒有可匯出的文獻');
                        return;
                      }
                      triggerTextDownload('folionote_library.ris', exportToRIS(filteredPapers));
                      notify(`已匯出目前清單共 ${filteredPapers.length} 篇（EndNote RIS）`);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    匯出目前清單為 EndNote (.ris)
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setTranslatorOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] bg-[#1E3A8A]/[0.08] dark:bg-[#60A5FA]/15 border border-[#1E3A8A]/20 dark:border-[#60A5FA]/30 rounded-md hover:bg-[#1E3A8A]/15 dark:hover:bg-[#60A5FA]/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>繁中翻譯</span>
            </button>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>匯入文獻</span>
            </button>
          </div>
        </header>

        {/* Mobile Search Bar */}
        <div className="sm:hidden px-4 py-2 bg-white dark:bg-[#141821] border-b border-slate-200 dark:border-zinc-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋標題、作者、期刊、DOI..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8F9FA] dark:bg-[#11141C] border border-slate-200 dark:border-zinc-700 rounded-md"
            />
          </div>
        </div>

        {/* Sync Error Alert if any */}
        {syncError && (
          <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
            <span>{syncError}</span>
          </div>
        )}

        {/* Main Content: Center Reference Table + Right Inspector */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <PaperTable
            papers={filteredPapers}
            groups={groups}
            selectedPaperId={selectedPaperId}
            checkedIds={checkedIds}
            storedPdfIds={storedPdfIds}
            isTrashView={activeView.kind === 'trash'}
            loading={loading}
            isCloudUser={Boolean(user)}
            canSeedStarter={Boolean(user && profile && !profile.seededDemo && papers.length === 0)}
            citationStyle={citationStyle}
            sortField={sortField}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            onSelectPaper={(id) => {
              setSelectedPaperId(id);
              setMobileInspectorOpen(true);
            }}
            onToggleCheck={handleToggleCheck}
            onToggleCheckAll={handleToggleCheckAll}
            onClearChecked={() => setCheckedIds(new Set())}
            onToggleStar={(p) => void updatePaper(p.id, { starred: !p.starred })}
            onOpenPdf={(p) => setPdfViewerPaperId(p.id)}
            onOpenTranslator={(p) => {
              setSelectedPaperId(p.id);
              setTranslatorOpen(true);
            }}
            onBatchAssignGroup={handleBatchAssignGroup}
            onBatchTrash={handleBatchTrash}
            onBatchDeletePermanently={handleBatchDeletePermanently}
            onOpenImport={() => setImportOpen(true)}
            onSeedStarter={seedStarterLibraryInCloud}
            onDropFiles={(files) => void handleDropFilesOnTable(files)}
            onNotify={notify}
          />

          {/* Desktop Right Inspector */}
          <div className="hidden lg:block h-full">
            <PaperInspector
              paper={selectedPaper}
              groups={groups}
              hasLocalPdf={Boolean(selectedPaper && storedPdfIds.has(selectedPaper.id))}
              citationStyle={citationStyle}
              onCitationStyleChange={handleCitationStyleChange}
              onUpdatePaper={updatePaper}
              onDeletePermanently={deletePaperPermanently}
              onOpenPdf={(p) => setPdfViewerPaperId(p.id)}
              onOpenTranslator={(p) => {
                setSelectedPaperId(p.id);
                setTranslatorOpen(true);
              }}
              onPdfAttached={() => void refreshStoredPdfIds()}
              onNotify={notify}
            />
          </div>
        </div>
      </div>

      {/* Mobile Inspector Slide-Over */}
      {mobileInspectorOpen && selectedPaper && (
        <div className="fixed inset-0 z-40 lg:hidden flex justify-end">
          <div
            className="flex-1 bg-slate-950/40"
            onClick={() => setMobileInspectorOpen(false)}
          />
          <div className="w-full max-w-md h-full bg-[#F8F9FA] dark:bg-[#11141C] shadow-2xl">
            <PaperInspector
              paper={selectedPaper}
              groups={groups}
              hasLocalPdf={storedPdfIds.has(selectedPaper.id)}
              citationStyle={citationStyle}
              onCitationStyleChange={handleCitationStyleChange}
              onUpdatePaper={updatePaper}
              onDeletePermanently={deletePaperPermanently}
              onOpenPdf={(p) => setPdfViewerPaperId(p.id)}
              onOpenTranslator={(p) => {
                setSelectedPaperId(p.id);
                setTranslatorOpen(true);
              }}
              onPdfAttached={() => void refreshStoredPdfIds()}
              onNotify={notify}
              onCloseMobile={() => setMobileInspectorOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <ImportModal
        open={importOpen}
        groups={groups}
        defaultGroupId={activeGroupIdForImport}
        onClose={() => setImportOpen(false)}
        onAddPaper={async (draft, id) => {
          const created = await addPaper(draft, id);
          setSelectedPaperId(created.id);
          return created;
        }}
        onAddPapersBatch={addPapersBatch}
        onPdfAttached={() => void refreshStoredPdfIds()}
        onNotify={notify}
      />

      <PdfViewerModal
        paper={pdfViewerPaper}
        onClose={() => setPdfViewerPaperId(null)}
        onUpdatePaper={updatePaper}
        onNotify={notify}
      />

      <PaperTranslatorModal
        open={translatorOpen}
        paper={selectedPaper}
        onClose={() => setTranslatorOpen(false)}
        onUpdatePaper={updatePaper}
        onNotify={notify}
      />

      <DuplicatesModal
        open={duplicatesOpen}
        clusters={duplicateClusters}
        storedPdfIds={storedPdfIds}
        onClose={() => setDuplicatesOpen(false)}
        onUpdatePaper={updatePaper}
        onNotify={notify}
      />

      {/* Quiet Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 rounded-md shadow-lg border border-slate-800 dark:border-zinc-300"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
