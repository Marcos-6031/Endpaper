# 文獻閣 FolioNote — 學術論文數位圖書館

一套專為研究者打造的**類 EndNote 網頁版學術文獻管理系統**，整合期刊書目擷取、本機 PDF 收藏閱讀、多格式引用排版與雲端跨裝置同步。

**線上網頁版（GitHub Pages）**：[`https://marcos-6031.github.io/Endpaper/`](https://marcos-6031.github.io/Endpaper/)

---

## 核心功能

| 功能模組 | 說明 |
| :--- | :--- |
| **DOI / arXiv / 線上期刊檢索** | 串接 Crossref 與 OpenAlex 開放學術資料庫，輸入 DOI、arXiv 編號或論文關鍵字即可一鍵擷取完整書目與摘要。 |
| **本機 PDF 拖曳匯入與閱讀器** | 直接將電腦中的 `.pdf` 論文拖曳至書庫清單，自動掃描 PDF 內嵌 DOI 補全期刊資訊，並保存於瀏覽器 IndexedDB 隨時開啟內建分割式 PDF 閱讀器。 |
| **BibTeX / RIS / EndNote 相容** | 支援匯入與批次匯出 `.bib`（BibTeX）、`.ris`（EndNote / Scopus / Web of Science）及 `.enw`（Google Scholar EndNote 格式）。 |
| **五種主流學術引用格式** | 即時產生 **APA 7th**、**IEEE**、**MLA 9th**、**Chicago 17th** 與 **GB/T 7714** 參考文獻與文中引用，支援單篇與批次一鍵複製。 |
| **三欄式工作台與文獻整理** | 提供自訂研究群組資料夾、關鍵字索引、星號收藏、5 星評分、閱讀進度追蹤（待閱讀／精讀中／已讀完）、回收桶還原與 **重複文獻檢查**。 |
| **結構化研究筆記與原文摘錄** | 每篇論文皆可記錄「研究問題與動機」、「研究方法與架構」、「關鍵發現與貢獻」、「個人評註」及附帶頁碼的重點原文摘錄。 |
| **本機離線 ＋ 雲端同步** | 免登入即可於本機完整使用；登入 Google 帳號後自動透過 Firebase Firestore 跨裝置同步個人論文書庫與筆記。 |

---

## 快速開始（本機開發）

需要 **Node.js 20+** 環境：

```bash
# 1. 安裝相依套件
npm install

# 2. 啟動本機開發伺服器（預設 http://localhost:3000）
npm run dev

# 3. 建置正式環境靜態網頁（輸出至 dist/）
npm run build
```

---

## GitHub Pages 自動部署設定

本儲存庫已內建相對資源路徑（`vite.config.ts`）與自動化部署流程（`.github/workflows/deploy-pages.yml`）：

1. 確認最新程式碼已推送至 `main` 分支。
2. 開啟儲存庫的 **Settings → Pages**。
3. 在 **Build and deployment → Source** 選擇 **GitHub Actions**（請勿選擇 *Deploy from a branch*，否則會只顯示本頁 README）。
4. 等待 **Actions** 分頁中的 *Deploy FolioNote to GitHub Pages* 執行完成，即可透過以下網址開啟完整介面：
   `https://marcos-6031.github.io/Endpaper/`

### 在 GitHub Pages 啟用 Google 雲端同步（選用）

若希望在 GitHub Pages 網址上使用 Google 登入與雲端資料庫同步，請前往 **Firebase Console → Authentication → Settings → Authorized domains** 新增：

```text
marcos-6031.github.io
```

未新增前，網頁版仍可於本機瀏覽器模式正常收藏論文、匯入 PDF 與匯出引用格式。

---

## 技術架構

- **前端框架**：React 19、TypeScript、Vite 8、Tailwind CSS v4
- **資料持久化**：Firebase Auth & Cloud Firestore（雲端同步）、IndexedDB（本機 PDF 檔案庫）、localStorage（離線模式）
- **學術書目 API**：Crossref REST API、OpenAlex API
