import React, { useState } from 'react';
import {
  BookOpen,
  Clock,
  Folder,
  FolderPlus,
  Inbox,
  Library,
  LogIn,
  LogOut,
  Moon,
  Pencil,
  Star,
  Sun,
  Tag,
  Trash2,
  Check,
  X,
  BookMarked,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { PaperReference, ReferenceGroup } from '../types/library';

export type LibraryFilterView =
  | { kind: 'all' }
  | { kind: 'recent' }
  | { kind: 'starred' }
  | { kind: 'unfiled' }
  | { kind: 'status'; status: 'unread' | 'reading' | 'read' }
  | { kind: 'group'; groupId: string }
  | { kind: 'tag'; tag: string }
  | { kind: 'trash' };

interface SidebarProps {
  activeView: LibraryFilterView;
  onSelectView: (view: LibraryFilterView) => void;
  papers: PaperReference[];
  groups: ReferenceGroup[];
  onCreateGroup: (name: string, description?: string) => Promise<unknown>;
  onRenameGroup: (groupId: string, name: string, description?: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  user: User | null;
  cloudAvailable: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  papers,
  groups,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  user,
  cloudAvailable,
  authBusy,
  onSignIn,
  onSignOut,
  darkMode,
  onToggleDarkMode,
  onCloseMobile,
}) => {
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activePapers = papers.filter((p) => !p.trashed);
  const trashedPapers = papers.filter((p) => p.trashed);
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const counts = {
    all: activePapers.length,
    recent: activePapers.filter((p) => p.createdAtMs >= sevenDaysAgo).length,
    starred: activePapers.filter((p) => p.starred).length,
    unfiled: activePapers.filter((p) => p.groupIds.length === 0).length,
    unread: activePapers.filter((p) => p.status === 'unread').length,
    reading: activePapers.filter((p) => p.status === 'reading').length,
    read: activePapers.filter((p) => p.status === 'read').length,
    trash: trashedPapers.length,
  };

  // Compute tag frequencies
  const tagMap = new Map<string, number>();
  for (const p of activePapers) {
    for (const t of p.tags) {
      tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
  }
  const topTags = Array.from(tagMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 16);

  const selectAndClose = (view: LibraryFilterView) => {
    onSelectView(view);
    onCloseMobile?.();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    await onCreateGroup(trimmed);
    setNewGroupName('');
    setCreatingGroup(false);
  };

  const handleRenameSubmit = async (groupId: string) => {
    const trimmed = editGroupName.trim();
    if (!trimmed) return;
    await onRenameGroup(groupId, trimmed);
    setEditingGroupId(null);
    setEditGroupName('');
  };

  const isSelected = (view: LibraryFilterView): boolean => {
    if (view.kind !== activeView.kind) return false;
    if (view.kind === 'group' && activeView.kind === 'group') return view.groupId === activeView.groupId;
    if (view.kind === 'tag' && activeView.kind === 'tag') return view.tag === activeView.tag;
    if (view.kind === 'status' && activeView.kind === 'status') return view.status === activeView.status;
    return true;
  };

  const navItemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 px-3 py-2 text-[13px] rounded-md transition-colors duration-150 ${
      active
        ? 'bg-[#1E3A8A]/10 text-[#1E3A8A] dark:bg-[#60A5FA]/15 dark:text-[#93C5FD] font-semibold'
        : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-800/70 font-medium'
    }`;

  return (
    <aside className="w-[256px] shrink-0 h-full flex flex-col bg-[#F3F5F8] dark:bg-[#11141C] border-r border-slate-200 dark:border-zinc-800 select-none">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-[#1E3A8A] dark:text-[#60A5FA] shrink-0" />
          <span className="font-display text-[17px] font-semibold tracking-tight text-slate-900 dark:text-zinc-100 whitespace-nowrap truncate">
            文獻閣 FolioNote
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? '切換淺色模式' : '切換深色模式'}
          title={darkMode ? '切換淺色模式' : '切換深色模式'}
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Scrollable navigation tree */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Core library views */}
        <section aria-label="核心館藏">
          <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
            我的書庫
          </div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'all' })}
              className={navItemClass(isSelected({ kind: 'all' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Library className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate">全部文獻</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.all}</span>
            </button>

            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'recent' })}
              className={navItemClass(isSelected({ kind: 'recent' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Clock className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate">最近匯入</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.recent}</span>
            </button>

            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'starred' })}
              className={navItemClass(isSelected({ kind: 'starred' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Star className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate">星號收藏</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.starred}</span>
            </button>

            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'unfiled' })}
              className={navItemClass(isSelected({ kind: 'unfiled' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Inbox className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate">未歸類文獻</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.unfiled}</span>
            </button>
          </nav>
        </section>

        {/* Reading workflow */}
        <section aria-label="閱讀進度">
          <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
            閱讀進度
          </div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'status', status: 'unread' })}
              className={navItemClass(isSelected({ kind: 'status', status: 'unread' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Circle className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate">待閱讀</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.unread}</span>
            </button>
            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'status', status: 'reading' })}
              className={navItemClass(isSelected({ kind: 'status', status: 'reading' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <BookMarked className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate">精讀中</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.reading}</span>
            </button>
            <button
              type="button"
              onClick={() => selectAndClose({ kind: 'status', status: 'read' })}
              className={navItemClass(isSelected({ kind: 'status', status: 'read' }))}
            >
              <span className="flex items-center gap-2.5 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate">已讀完</span>
              </span>
              <span className="font-mono-tabular text-xs opacity-70">{counts.read}</span>
            </button>
          </nav>
        </section>

        {/* Custom Groups (EndNote Groups) */}
        <section aria-label="文獻群組">
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              自訂群組
            </span>
            <button
              type="button"
              onClick={() => setCreatingGroup((v) => !v)}
              title="新增群組資料夾"
              aria-label="新增群組資料夾"
              className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {creatingGroup && (
            <form onSubmit={handleCreateSubmit} className="px-2 mb-2 flex items-center gap-1">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="輸入群組名稱..."
                maxLength={80}
                autoFocus
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded-md text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
              />
              <button
                type="submit"
                aria-label="確認新增"
                className="p-1.5 rounded-md bg-[#1E3A8A] text-white hover:bg-[#1E40AF] shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="取消新增"
                onClick={() => {
                  setCreatingGroup(false);
                  setNewGroupName('');
                }}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-zinc-800 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {groups.length === 0 ? (
              <p className="px-3 py-1.5 text-xs text-slate-400 dark:text-zinc-500">
                尚未建立研究群組
              </p>
            ) : (
              groups.map((grp) => {
                const count = activePapers.filter((p) => p.groupIds.includes(grp.id)).length;
                const active = isSelected({ kind: 'group', groupId: grp.id });

                if (editingGroupId === grp.id) {
                  return (
                    <div key={grp.id} className="px-2 py-1 flex items-center gap-1">
                      <input
                        type="text"
                        value={editGroupName}
                        onChange={(e) => setEditGroupName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRenameSubmit(grp.id);
                          if (e.key === 'Escape') setEditingGroupId(null);
                        }}
                        maxLength={80}
                        autoFocus
                        className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-[#191D28] border border-slate-300 dark:border-zinc-700 rounded text-slate-900 dark:text-zinc-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameSubmit(grp.id)}
                        className="p-1 text-emerald-700 dark:text-emerald-400 hover:bg-slate-200 dark:hover:bg-zinc-800 rounded"
                        aria-label="儲存名稱"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGroupId(null)}
                        className="p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-zinc-800 rounded"
                        aria-label="取消編輯"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                if (confirmDeleteId === grp.id) {
                  return (
                    <div
                      key={grp.id}
                      className="px-3 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-rose-700 dark:text-rose-300 truncate">刪除此群組？</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteGroup(grp.id);
                            setConfirmDeleteId(null);
                            if (active) selectAndClose({ kind: 'all' });
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-700 whitespace-nowrap"
                        >
                          刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-0.5 rounded text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={grp.id} className="group/item relative flex items-center">
                    <button
                      type="button"
                      onClick={() => selectAndClose({ kind: 'group', groupId: grp.id })}
                      className={`${navItemClass(active)} pr-12`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Folder className="w-4 h-4 shrink-0 opacity-75" />
                        <span className="truncate">{grp.name}</span>
                      </span>
                    </button>
                    <span className="pointer-events-none absolute right-3 font-mono-tabular text-xs text-slate-500 dark:text-zinc-400 group-hover/item:opacity-0 transition-opacity">
                      {count}
                    </span>
                    <div className="absolute right-1.5 flex items-center gap-0.5 opacity-0 group-hover/item:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        title="重新命名"
                        aria-label={`重新命名 ${grp.name}`}
                        onClick={() => {
                          setEditingGroupId(grp.id);
                          setEditGroupName(grp.name);
                        }}
                        className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-700"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="刪除群組"
                        aria-label={`刪除 ${grp.name}`}
                        onClick={() => setConfirmDeleteId(grp.id)}
                        className="p-1 rounded text-slate-500 hover:text-rose-600 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-zinc-700"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Tags index (clean unboxed text list, zero-pill discipline) */}
        {topTags.length > 0 && (
          <section aria-label="關鍵字標籤">
            <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
              關鍵字索引
            </div>
            <div className="px-3 flex flex-wrap gap-x-3 gap-y-1.5">
              {topTags.map(([tag, count]) => {
                const active = isSelected({ kind: 'tag', tag });
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => selectAndClose({ kind: 'tag', tag })}
                    className={`inline-flex items-center gap-1 text-xs transition-colors whitespace-nowrap ${
                      active
                        ? 'text-[#1E3A8A] dark:text-[#93C5FD] font-semibold underline underline-offset-4'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Tag className="w-3 h-3 opacity-60 shrink-0" />
                    <span>{tag}</span>
                    <span className="font-mono-tabular text-[11px] opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Trash */}
        <section aria-label="回收桶" className="pt-2 border-t border-slate-200/80 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={() => selectAndClose({ kind: 'trash' })}
            className={navItemClass(isSelected({ kind: 'trash' }))}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Trash2 className="w-4 h-4 shrink-0 opacity-75" />
              <span className="truncate">回收桶</span>
            </span>
            <span className="font-mono-tabular text-xs opacity-70">{counts.trash}</span>
          </button>
        </section>
      </div>

      {/* Account & Cloud Sync Panel */}
      <div className="p-3 border-t border-slate-200 dark:border-zinc-800 shrink-0 bg-[#ECEFF4]/70 dark:bg-[#0D1017]/60">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {user.displayName || '雲端書庫帳號'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              title="登出帳號"
              aria-label="登出帳號"
              className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : cloudAvailable ? (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
              目前為本機瀏覽模式。登入 Google 即可將文獻與筆記同步至雲端資料庫。
            </p>
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-white dark:bg-[#191D28] text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>{authBusy ? '登入中...' : '登入 Google 同步雲端'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
              本機書庫模式
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
              書目、筆記與 PDF 皆已安全保存於此瀏覽器，隨時可匯出 .bib / .ris 備份。
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
