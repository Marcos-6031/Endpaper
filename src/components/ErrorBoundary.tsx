import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || '應用程式發生未預期的錯誤。',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = '讀取或寫入書庫資料時發生錯誤，請重新整理頁面或重新登入後再試。';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          if (String(parsed.error).toLowerCase().includes('quota')) {
            friendly = '雲端資料庫今日免費額度已達上限，系統將於明日太平洋時間午夜重置。';
          } else if (String(parsed.error).toLowerCase().includes('permission')) {
            friendly = '權限驗證未通過，請確認您已使用已驗證的 Google 帳號登入。';
          }
        }
      } catch {
        // Use generic friendly message
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] dark:bg-[#0D1017] px-6">
          <div className="max-w-md w-full bg-white dark:bg-[#141821] border border-slate-200 dark:border-zinc-800 rounded-lg p-6 space-y-4">
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-zinc-100">
              書庫連線異常
            </h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">{friendly}</p>
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium bg-[#1E3A8A] text-white rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
              >
                重新整理
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                嘗試恢復畫面
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
