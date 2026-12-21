import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Languages,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_CITATION_STYLES,
  ALLOWED_READING_STATUSES,
  ALLOWED_REFERENCE_TYPES,
  CITATION_STYLE_LABELS,
  CitationStyle,
  PaperDraft,
  PaperExcerpt,
  PaperNotes,
  PaperReference,
  READING_STATUS_LABELS,
  REFERENCE_TYPE_LABELS,
  ReferenceGroup,
} from '../types/library';
import { formatCitation, formatInTextCitation } from '../utils/citationFormatter';
import { exportToBibTeX, exportToRIS, triggerTextDownload } from '../utils/bibtexRisParser';
import { lookupByDoi } from '../utils/academicLookup';
import { savePdfBlob } from '../utils/pdfStorage';
import { TranslationPanel } from './TranslationPanel';

interface PaperInspectorProps {
  paper: PaperReference | null;
  groups: ReferenceGroup[];
  hasLocalPdf: boolean;
  citationStyle: CitationStyle;
  onCitationStyleChange: (style: CitationStyle) => void;
  onUpdatePaper: (paperId: string, patch: Partial<PaperDraft>) => Promise<void>;
  onDeletePermanently: (paperId: string) => Promise<void>;
  onOpenPdf: (paper: PaperReference) => void;
  onOpenTranslator: (paper: PaperReference) => void;
  onPdfAttached: () => void;
  onNotify: (msg: string) => void;
  onCloseMobile?: () => void;
}

type InspectorTab = 'metadata' | 'citation' | 'notes' | 'translate';

export const PaperInspector: React.FC<PaperInspectorProps> = ({
  paper,
  groups,
  hasLocalPdf,
  citationStyle,
  onCitationStyleChange,
  onUpdatePaper,
  onDeletePermanently,
  onOpenPdf,
  onOpenTranslator,
  onPdfAttached,
  onNotify,
  onCloseMobile,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('metadata');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [enrichingDoi, setEnrichingDoi] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');

  // Editable bibliographic state
  const [formTitle, setFormTitle] = useState('');
  const [formAuthors, setFormAuthors] = useState('');
  const [formYear, setFormYear] = useState('');
  const [formType, setFormType] = useState<PaperReference['referenceType']>('journal');
  const [formJournal, setFormJournal] = useState('');
  const [formVolume, setFormVolume] = useState('');
  const [formIssue, setFormIssue] = useState('');
  const [formPages, setFormPages] = useState('');
  const [formDoi, setFormDoi] = useState('');
  const [formArxiv, setFormArxiv] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formPdfUrl, setFormPdfUrl] = useState('');
  const [formCiteKey, setFormCiteKey] = useState('');
  const [formAbstract, setFormAbstract] = useState('');

  // Reading notes local draft state (explicit Save to avoid per-keystroke Firestore writes)
  const [notesDraft, setNotesDraft] = useState<PaperNotes>({
    researchQuestion: '',
    methodology: '',
    keyFindings: '',
    personalNotes: '',
  });
  const [notesDirty, setNotesDirty] = useState(false);

  // Excerpt draft
  const [addingExcerpt, setAddingExcerpt] = useState(false);
  const [excerptPage, setExcerptPage] = useState('');
  const [excerptQuote, setExcerptQuote] = useState('');
  const [excerptComment, setExcerptComment] = useState('');

  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditing(false);
    setAddingExcerpt(false);
    setNewTagInput('');
    if (!paper) return;

    setFormTitle(paper.title);
    setFormAuthors(paper.authors.join('\n'));
    setFormYear(paper.year > 0 ? String(paper.year) : '');
    setFormType(paper.referenceType);
    setFormJournal(paper.journal);
    setFormVolume(paper.volume);
    setFormIssue(paper.issue);
    setFormPages(paper.pages);
    setFormDoi(paper.doi);
    setFormArxiv(paper.arxivId);
    setFormUrl(paper.url);
    setFormPdfUrl(paper.pdfUrl);
    setFormCiteKey(paper.citeKey);
    setFormAbstract(paper.abstract);

    setNotesDraft({ ...paper.notes });
    setNotesDirty(false);
  }, [paper?.id, paper?.updatedAtMs]);

  if (!paper) {
    return (
      <aside className="w-[400px] xl:w-[430px] shrink-0 h-full bg-[#F8F9FA] dark:bg-[#11141C] border-l border-slate-200 dark:border-zinc-800 flex flex-col items-center justify-center px-8 text-center">
        <BookOpen className="w-8 h-8 text-slate-300 dark:text-zinc-600 mb-3" />
        <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
          點選左側文獻以檢視詳情
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
          在此編輯期刊書目、切換 APA / IEEE / GB/T 7714 引用格式、閱讀 PDF 全文並記錄研究筆記。
        </p>
      </aside>
    );
  }

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const authors = formAuthors
        .split(/\r?\n|;/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedYear = Number(formYear.trim());
      await onUpdatePaper(paper.id, {
        title: formTitle.trim() || paper.title,
        authors,
        year: Number.isFinite(parsedYear) && parsedYear >= 1000 && parsedYear <= 2100 ? parsedYear : 0,
        referenceType: formType,
        journal: formJournal,
        volume: formVolume,
        issue: formIssue,
        pages: formPages,
        doi: formDoi,
        arxivId: formArxiv,
        url: formUrl,
        pdfUrl: formPdfUrl,
        citeKey: formCiteKey,
        abstract: formAbstract,
      });
      setEditing(false);
      onNotify('已更新論文書目資訊');
    } finally {
      setSaving(false);
    }
  };

  const handleEnrichFromDoi = async () => {
    const targetDoi = (editing ? formDoi : paper.doi).trim();
    if (!targetDoi) {
      onNotify('請先填入 DOI 編號再進行自動補全');
      return;
    }
    setEnrichingDoi(true);
    try {
      const result = await lookupByDoi(targetDoi);
      const d = result.draft;
      await onUpdatePaper(paper.id, {
        title: d.title || paper.title,
        authors: d.authors.length > 0 ? d.authors : paper.authors,
        year: d.year || paper.year,
        journal: d.journal || paper.journal,
        volume: d.volume || paper.volume,
        issue: d.issue || paper.issue,
        pages: d.pages || paper.pages,
        doi: d.doi || paper.doi,
        url: d.url || paper.url,
        pdfUrl: d.pdfUrl || paper.pdfUrl,
        abstract: d.abstract || paper.abstract,
        referenceType: d.referenceType,
      });
      onNotify('已透過 Crossref 自動補全最新書目欄位');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'DOI 補全失敗');
    } finally {
      setEnrichingDoi(false);
    }
  };

  const handleAttachPdfFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await savePdfBlob(paper.id, file);
      await onUpdatePaper(paper.id, { pdfFileName: file.name });
      onPdfAttached();
      onNotify(`已附加 PDF 檔案：${file.name}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '附加 PDF 失敗');
    } finally {
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleToggleGroup = async (groupId: string) => {
    const exists = paper.groupIds.includes(groupId);
    const next = exists
      ? paper.groupIds.filter((id) => id !== groupId)
      : [...paper.groupIds, groupId];
    await onUpdatePaper(paper.id, { groupIds: next });
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = newTagInput.trim();
    if (!t || paper.tags.includes(t)) {
      setNewTagInput('');
      return;
    }
    await onUpdatePaper(paper.id, { tags: [...paper.tags, t] });
    setNewTagInput('');
  };

  const handleRemoveTag = async (tag: string) => {
    await onUpdatePaper(paper.id, { tags: paper.tags.filter((t) => t !== tag) });
  };

  const handleSaveNotes = async () => {
    setSaving(true);
    try {
      await onUpdatePaper(paper.id, { notes: notesDraft });
      setNotesDirty(false);
      onNotify('閱讀筆記已儲存');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExcerpt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excerptQuote.trim() && !excerptComment.trim()) return;
    const item: PaperExcerpt = {
      id: `ex_${Date.now()}`,
      page: excerptPage.trim(),
      quote: excerptQuote.trim(),
      comment: excerptComment.trim(),
    };
    await onUpdatePaper(paper.id, { excerpts: [item, ...paper.excerpts] });
    setExcerptPage('');
    setExcerptQuote('');
    setExcerptComment('');
    setAddingExcerpt(false);
    onNotify('已新增文獻重點摘錄');
  };

  const handleDeleteExcerpt = async (excerptId: string) => {
    await onUpdatePaper(paper.id, {
      excerpts: paper.excerpts.filter((ex) => ex.id !== excerptId),
    });
  };

  const copyToClipboard = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已複製${label}`);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const formattedBib = formatCitation(paper, citationStyle);
  const formattedInText = formatInTextCitation(paper, citationStyle);
  const bibtexPreview = exportToBibTeX([paper]);
  const hasReadablePdf = hasLocalPdf || Boolean(paper.pdfUrl);

  const inputClass =
    'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30';

  return (
    <aside className="w-full lg:w-[400px] xl:w-[430px] shrink-0 h-full flex flex-col bg-[#F8F9FA] dark:bg-[#11141C] border-l border-slate-200 dark:border-zinc-800">
      {/* Inspector Top Tabs */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-[#141821]">
        <div className="flex items-center gap-4 h-full overflow-x-auto">
          {(
            [
              ['metadata', '書目資訊'],
              ['translate', '繁中翻譯'],
              ['citation', '引用格式'],
              ['notes', '閱讀筆記'],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`relative h-full inline-flex items-center text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tabKey
                  ? 'text-[#1E3A8A] dark:text-[#93C5FD]'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              }`}
            >
              <span>{label}</span>
              {tabKey === 'notes' &&
                (paper.notes.researchQuestion ||
                  paper.notes.methodology ||
                  paper.notes.keyFindings ||
                  paper.notes.personalNotes ||
                  paper.excerpts.length > 0) && (
                  <span className="ml-1 font-mono-tabular text-[10px] opacity-65">
                    ({paper.excerpts.length + (paper.notes.personalNotes ? 1 : 0)})
                  </span>
                )}
              {activeTab === tabKey && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1E3A8A] dark:bg-[#60A5FA]" />
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'metadata' && !paper.trashed && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                editing
                  ? 'bg-slate-200 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100'
                  : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{editing ? '檢視' : '編輯'}</span>
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="關閉詳情面板"
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {/* Paper Title & Quick Actions Header */}
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-display text-[17px] font-semibold leading-snug text-slate-900 dark:text-zinc-100">
              {paper.title}
            </h2>
            <button
              type="button"
              onClick={() => void onUpdatePaper(paper.id, { starred: !paper.starred })}
              aria-label={paper.starred ? '取消星號' : '加入星號'}
              className={`p-1 rounded shrink-0 transition-colors ${
                paper.starred
                  ? 'text-amber-500'
                  : 'text-slate-300 dark:text-zinc-600 hover:text-amber-500'
              }`}
            >
              <Star className="w-4 h-4" fill={paper.starred ? 'currentColor' : 'none'} />
            </button>
          </div>

          <div className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
            {paper.authors.length > 0 ? paper.authors.join(' · ') : '未填寫作者'}
          </div>

          {/* Primary PDF & External Actions */}
          <div className="flex items-center flex-wrap gap-2 pt-1">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              onChange={handleAttachPdfFile}
              className="hidden"
            />
            {hasReadablePdf ? (
              <button
                type="button"
                onClick={() => onOpenPdf(paper)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>開啟 PDF 閱讀器</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>附加本機 PDF</span>
              </button>
            )}

            {hasReadablePdf && (
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-white dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>更換 PDF</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenTranslator(paper)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] bg-[#1E3A8A]/[0.08] dark:bg-[#60A5FA]/15 rounded-md hover:bg-[#1E3A8A]/15 dark:hover:bg-[#60A5FA]/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>開啟繁中翻譯室</span>
            </button>

            {(paper.doi || paper.url) && (
              <a
                href={paper.url || `https://doi.org/${paper.doi}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-white dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>期刊原文網頁</span>
              </a>
            )}
          </div>
        </div>

        {/* Reading Status & Star Rating Bar */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-zinc-800/80 rounded-md">
            {ALLOWED_READING_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void onUpdatePaper(paper.id, { status: st })}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  paper.status === st
                    ? 'bg-white dark:bg-[#191D28] text-slate-900 dark:text-zinc-100 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {READING_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5" aria-label="論文重要度評分">
            {[1, 2, 3, 4, 5].map((starVal) => (
              <button
                key={starVal}
                type="button"
                onClick={() =>
                  void onUpdatePaper(paper.id, {
                    rating: paper.rating === starVal ? 0 : starVal,
                  })
                }
                aria-label={`評分 ${starVal} 顆星`}
                className={`p-0.5 transition-colors ${
                  starVal <= paper.rating
                    ? 'text-amber-500'
                    : 'text-slate-300 dark:text-zinc-700 hover:text-amber-400'
                }`}
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={starVal <= paper.rating ? 'currentColor' : 'none'}
                />
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: METADATA */}
        {activeTab === 'metadata' && (
          <div className="space-y-6">
            {editing ? (
              <form onSubmit={handleSaveMetadata} className="space-y-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    論文標題
                  </label>
                  <textarea
                    rows={2}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    required
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    作者群（每行一位作者）
                  </label>
                  <textarea
                    rows={3}
                    value={formAuthors}
                    onChange={(e) => setFormAuthors(e.target.value)}
                    placeholder="Ashish Vaswani&#10;Noam Shazeer"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      文獻類型
                    </label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as PaperReference['referenceType'])}
                      className={inputClass}
                    >
                      {ALLOWED_REFERENCE_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {REFERENCE_TYPE_LABELS[rt]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      發表年份
                    </label>
                    <input
                      type="number"
                      min={1000}
                      max={2100}
                      value={formYear}
                      onChange={(e) => setFormYear(e.target.value)}
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    期刊 / 會議名稱 / 出版單位
                  </label>
                  <input
                    type="text"
                    value={formJournal}
                    onChange={(e) => setFormJournal(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      卷（Vol）
                    </label>
                    <input
                      type="text"
                      value={formVolume}
                      onChange={(e) => setFormVolume(e.target.value)}
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      期（Issue）
                    </label>
                    <input
                      type="text"
                      value={formIssue}
                      onChange={(e) => setFormIssue(e.target.value)}
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      頁碼
                    </label>
                    <input
                      type="text"
                      value={formPages}
                      onChange={(e) => setFormPages(e.target.value)}
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      DOI
                    </label>
                    <input
                      type="text"
                      value={formDoi}
                      onChange={(e) => setFormDoi(e.target.value)}
                      placeholder="10.1038/..."
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                      arXiv ID
                    </label>
                    <input
                      type="text"
                      value={formArxiv}
                      onChange={(e) => setFormArxiv(e.target.value)}
                      placeholder="1706.03762"
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    原文網址（URL）
                  </label>
                  <input
                    type="url"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    線上 PDF 連結（選填）
                  </label>
                  <input
                    type="url"
                    value={formPdfUrl}
                    onChange={(e) => setFormPdfUrl(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    BibTeX Cite Key
                  </label>
                  <input
                    type="text"
                    value={formCiteKey}
                    onChange={(e) => setFormCiteKey(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">
                    摘要（Abstract）
                  </label>
                  <textarea
                    rows={5}
                    value={formAbstract}
                    onChange={(e) => setFormAbstract(e.target.value)}
                    className={`${inputClass} leading-relaxed`}
                  />
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? '儲存中...' : '儲存修改'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 rounded-md whitespace-nowrap"
                  >
                    取消
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Structured Bibliographic Table (flat hairline dividers, no card-within-card) */}
                <dl className="divide-y divide-slate-200/70 dark:divide-zinc-800/70 text-xs">
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-zinc-400 shrink-0">文獻類型</dt>
                    <dd className="text-slate-900 dark:text-zinc-100 text-right font-medium">
                      {REFERENCE_TYPE_LABELS[paper.referenceType]}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-zinc-400 shrink-0">期刊 / 會議</dt>
                    <dd className="text-slate-900 dark:text-zinc-100 text-right italic">
                      {paper.journal || '—'}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-zinc-400 shrink-0">年份 / 卷期頁碼</dt>
                    <dd className="font-mono-tabular text-slate-900 dark:text-zinc-100 text-right">
                      {[
                        paper.year > 0 ? String(paper.year) : '',
                        paper.volume ? `Vol. ${paper.volume}` : '',
                        paper.issue ? `No. ${paper.issue}` : '',
                        paper.pages ? `pp. ${paper.pages}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 dark:text-zinc-400 shrink-0">DOI</dt>
                    <dd className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-tabular text-slate-900 dark:text-zinc-100 truncate">
                        {paper.doi || '—'}
                      </span>
                      {paper.doi && (
                        <button
                          type="button"
                          onClick={() => void handleEnrichFromDoi()}
                          disabled={enrichingDoi}
                          title="從 Crossref 自動更新並補全書目欄位"
                          className="inline-flex items-center gap-1 text-[11px] text-[#1E3A8A] dark:text-[#93C5FD] hover:underline shrink-0 whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3 h-3 ${enrichingDoi ? 'animate-spin' : ''}`} />
                          <span>補全</span>
                        </button>
                      )}
                    </dd>
                  </div>
                  {paper.arxivId && (
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-zinc-400 shrink-0">arXiv ID</dt>
                      <dd className="font-mono-tabular text-slate-900 dark:text-zinc-100 text-right">
                        {paper.arxivId}
                      </dd>
                    </div>
                  )}
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-zinc-400 shrink-0">BibTeX Key</dt>
                    <dd className="font-mono-tabular text-slate-900 dark:text-zinc-100 text-right">
                      {paper.citeKey || '—'}
                    </dd>
                  </div>
                  {paper.pdfFileName && (
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-zinc-400 shrink-0">本機附件</dt>
                      <dd className="text-slate-900 dark:text-zinc-100 text-right truncate max-w-[230px]">
                        {paper.pdfFileName}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Abstract */}
                <section className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-zinc-800/80">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">摘要</h3>
                  <p className="text-[13px] text-slate-600 dark:text-zinc-400 leading-relaxed whitespace-pre-line">
                    {paper.abstract || '尚無摘要內容。點擊上方「編輯」或透過 DOI 自動補全書目。'}
                  </p>
                </section>

                {/* Assigned Groups */}
                <section className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-zinc-800/80">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    所屬研究群組
                  </h3>
                  {groups.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-zinc-500">
                      尚未建立群組，可於左側欄位新增群組資料夾。
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {groups.map((grp) => {
                        const checked = paper.groupIds.includes(grp.id);
                        return (
                          <label
                            key={grp.id}
                            className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer hover:text-slate-900 dark:hover:text-zinc-100"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => void handleToggleGroup(grp.id)}
                              className="rounded border-slate-300 dark:border-zinc-600 accent-[#1E3A8A]"
                            />
                            <Folder className="w-3.5 h-3.5 opacity-60 shrink-0" />
                            <span className="truncate">{grp.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Tags */}
                <section className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-zinc-800/80">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    關鍵字標籤
                  </h3>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                    {paper.tags.length === 0 ? (
                      <span className="text-slate-400 dark:text-zinc-500">尚無標籤</span>
                    ) : (
                      paper.tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-zinc-300"
                        >
                          <span>#{tag}</span>
                          <button
                            type="button"
                            onClick={() => void handleRemoveTag(tag)}
                            aria-label={`移除標籤 ${tag}`}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleAddTag} className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="新增關鍵字並按 Enter..."
                      maxLength={60}
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      aria-label="新增關鍵字"
                      className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </section>

                {/* Danger / Trash Actions */}
                <section className="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                  {paper.trashed ? (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdatePaper(paper.id, { trashed: false });
                          onNotify('已從回收桶還原文獻');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-white dark:hover:bg-zinc-800 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>還原文獻</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeletePermanently(paper.id);
                          onNotify('已永久刪除該篇文獻');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>永久刪除</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdatePaper(paper.id, { trashed: true });
                        onNotify('已將文獻移至回收桶');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>移至回收桶</span>
                    </button>
                  )}
                </section>
              </>
            )}
          </div>
        )}

        {/* TAB 2: TRADITIONAL CHINESE TRANSLATION */}
        {activeTab === 'translate' && (
          <TranslationPanel
            paper={paper}
            hasLocalPdf={hasLocalPdf}
            onUpdatePaper={onUpdatePaper}
            onNotify={onNotify}
          />
        )}

        {/* TAB 3: CITATION FORMATTER & EXPORT */}
        {activeTab === 'citation' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-2">
                引用格式規範
              </div>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 dark:bg-zinc-800/80 rounded-md">
                {ALLOWED_CITATION_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onCitationStyleChange(style)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      citationStyle === style
                        ? 'bg-white dark:bg-[#191D28] text-[#1E3A8A] dark:text-[#93C5FD] shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {CITATION_STYLE_LABELS[style]}
                  </button>
                ))}
              </div>
            </div>

            {/* Full Reference */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  參考文獻書目（Bibliography）
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('full', formattedBib, '參考文獻格式')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  {copiedKey === 'full' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'full' ? '已複製' : '複製書目'}</span>
                </button>
              </div>
              <div className="p-3.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md text-[13px] text-slate-800 dark:text-zinc-200 leading-relaxed select-all">
                {formattedBib}
              </div>
            </div>

            {/* In-Text Citation */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  文中引用（In-Text Citation）
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('intext', formattedInText, '文中引用')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  {copiedKey === 'intext' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'intext' ? '已複製' : '複製'}</span>
                </button>
              </div>
              <div className="px-3.5 py-2.5 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md text-xs font-mono-tabular text-slate-800 dark:text-zinc-200 select-all">
                {formattedInText}
              </div>
            </div>

            {/* BibTeX & RIS Export */}
            <div className="space-y-2 pt-3 border-t border-slate-200/80 dark:border-zinc-800/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  BibTeX / EndNote 原始碼
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('bib', bibtexPreview, 'BibTeX 程式碼')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  {copiedKey === 'bib' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'bib' ? '已複製' : '複製 BibTeX'}</span>
                </button>
              </div>
              <pre className="p-3 bg-white dark:bg-[#0D1017] border border-slate-200 dark:border-zinc-800 rounded-md text-[11px] font-mono-tabular text-slate-700 dark:text-zinc-300 overflow-x-auto leading-relaxed">
                {bibtexPreview}
              </pre>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(`${paper.citeKey || 'reference'}.bib`, bibtexPreview);
                    onNotify('已下載 BibTeX (.bib) 檔案');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載 .bib</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(`${paper.citeKey || 'reference'}.ris`, exportToRIS([paper]));
                    onNotify('已下載 EndNote RIS (.ris) 檔案');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載 .ris（EndNote）</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: READING NOTES & EXCERPTS */}
        {activeTab === 'notes' && (
          <div className="space-y-5">
            <div className="space-y-3.5">
              {(
                [
                  ['researchQuestion', '研究問題與動機', '這篇論文試圖解決的核心問題或研究缺口是什麼？'],
                  ['methodology', '研究方法與架構', '實驗設計、模型架構、資料集或分析方法重點...'],
                  ['keyFindings', '關鍵發現與主要貢獻', '核心數據結果、突破與結論摘要...'],
                  ['personalNotes', '個人評註與寫作應用', '批判思考、研究限制、預計引用於論文哪一章節...'],
                ] as const
              ).map(([field, label, placeholder]) => (
                <div key={field}>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {label}
                  </label>
                  <textarea
                    rows={field === 'personalNotes' ? 4 : 3}
                    value={notesDraft[field]}
                    onChange={(e) => {
                      setNotesDraft((prev) => ({ ...prev, [field]: e.target.value }));
                      setNotesDirty(true);
                    }}
                    placeholder={placeholder}
                    className={`${inputClass} leading-relaxed`}
                  />
                </div>
              ))}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {notesDirty ? '有尚未儲存的筆記變更' : '筆記已同步'}
                </span>
                <button
                  type="button"
                  disabled={!notesDirty || saving}
                  onClick={() => void handleSaveNotes()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] disabled:opacity-45 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? '儲存中...' : '儲存筆記'}</span>
                </button>
              </div>
            </div>

            {/* Key Quotes & Excerpts */}
            <section className="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  重點摘錄與頁碼標註
                </h3>
                <button
                  type="button"
                  onClick={() => setAddingExcerpt((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增摘錄</span>
                </button>
              </div>

              {addingExcerpt && (
                <form
                  onSubmit={handleAddExcerpt}
                  className="p-3 bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-md space-y-2.5"
                >
                  <input
                    type="text"
                    value={excerptPage}
                    onChange={(e) => setExcerptPage(e.target.value)}
                    placeholder="頁碼或章節（例如：p. 4 / Sec. 3.2）"
                    maxLength={40}
                    className={inputClass}
                  />
                  <textarea
                    rows={3}
                    value={excerptQuote}
                    onChange={(e) => setExcerptQuote(e.target.value)}
                    placeholder="貼上論文原文重點句..."
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={excerptComment}
                    onChange={(e) => setExcerptComment(e.target.value)}
                    placeholder="您的註解（選填）"
                    className={inputClass}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      儲存摘錄
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingExcerpt(false)}
                      className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md whitespace-nowrap"
                    >
                      取消
                    </button>
                  </div>
                </form>
              )}

              {paper.excerpts.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-zinc-500">
                  尚未儲存原文摘錄，可紀錄論文金句與對應頁碼以便撰稿引用。
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                  {paper.excerpts.map((ex) => (
                    <div key={ex.id} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                        <span className="font-mono-tabular font-medium">
                          {ex.page || '摘錄'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteExcerpt(ex.id)}
                          aria-label="刪除此摘錄"
                          className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {ex.quote && (
                        <blockquote className="text-xs text-slate-800 dark:text-zinc-200 italic leading-relaxed">
                          「{ex.quote}」
                        </blockquote>
                      )}
                      {ex.comment && (
                        <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                          {ex.comment}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
