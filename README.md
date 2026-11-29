# 旅途票簿 · GitHub Pages

此資料夾是可直接部署的靜態網站。發布整個資料夾內容到 LeHarold/ticket-album 的 main 分支根目錄，再於 Settings → Pages 選 main / (root)。預定網址 https://leharold.github.io/ticket-album/ 。

## Google 登入與同步

在 Google Cloud 啟用 Drive API，設定 OAuth 同意畫面，建立類型為 Web application 的 OAuth client。Authorized JavaScript origins 加入 https://leharold.github.io ，不含路徑。在 sync-config.js 填入 Web Client ID。此網站不需要 Client Secret。若同意畫面仍在 Testing，需將測試帳號加入 Test users。

同步使用 drive.appdata，只讀寫 Google Drive 的應用專用資料。Google 權杖僅保存在目前頁面記憶體。重新開頁或授權到期後需重新連線。登入會合併本機與雲端票簿，同一台電腦請使用獨立瀏覽器設定檔區隔不同人的票簿。

## 從舊站搬遷資料

在舊站確認原票簿已同步，再使用 Settings → 匯出備份，於新站還原後連線 Google Drive。舊站的瀏覽器儲存與 Supabase 資料不會跨網域自動轉移。備份檔含私人票根，勿提交至 GitHub。
