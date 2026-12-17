# 文獻閣 FolioNote — 學術論文數位圖書館

類 EndNote 學術文獻與論文期刊管理數位圖書館，支援 DOI / arXiv / 線上期刊檢索、本機 PDF 自動解析與閱讀器、BibTeX / RIS / EndNote 書目匯入匯出、多樣式引用格式與雲端書庫同步。

## 發佈至 GitHub Pages

本專案已內建相對路徑設定（`vite.config.ts`）與 GitHub Actions 自動部署流程（`.github/workflows/deploy-pages.yml`）：

1. 將此專案推送至您的 GitHub 儲存庫（`main` 分支）。
2. 前往 GitHub 儲存庫的 **Settings → Pages**。
3. 在 **Build and deployment → Source** 選擇 **GitHub Actions**。
4. 等待數十秒自動建置完成後，即可透過 `https://<您的帳號>.github.io/<儲存庫名稱>/` 開啟網頁。

### 啟用 Google 雲端同步（選用）

若希望在 GitHub Pages 網址上使用 Google 登入與 Firebase Firestore 雲端同步，請至 Firebase Console → **Authentication → Settings → Authorized domains** 新增 `<您的帳號>.github.io`。未設定前，網頁仍可於瀏覽器本機模式完整使用所有功能。
