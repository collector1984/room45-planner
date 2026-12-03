# 45° 房間配置器 v0.8

靜態網頁版可放在 GitHub Pages；Python 版可在 Windows 本機試用。兩版共用同一種 JSON 配置格式。

## 開始使用網頁版

[開啟 Room45 網頁版](https://collector1984.github.io/room45-planner/)。

在本機解壓縮後，雙擊 `index.html`。若瀏覽器限制本機檔案，可在此資料夾開 PowerShell，執行 `py -m http.server 8000`，再開啟 `http://localhost:8000`。

- 選物件並輸入寬、深、高（最多一位小數），點地板放置；「放在中央」使用目前物件種類與尺寸。
- 選好種類後，用「新增物件顏色」選色再放置。選取已放置的物件後，可用下方的「變更物件顏色」改色。每件物件的顏色各自存入 JSON，舊配置會沿用類型預設色。
- 「牆面」以 40% 不透明度顯示，家具、人物與門繪在牆面上方；「門」必須完整放在牆面內。其他物件不可疊加。
- 先按「選取／拖動」再點物件，才會拖動；下方清單也可選取與刪除。
- 選取後可在下方修改「顯示名稱」與「物件說明」，按「更新名稱與說明」。這些資料保存在配置 JSON；PNG 不包含文字清單、物件標籤或操作提示。
- 按「匯出 A1111 PNG」下載 1100 × 760 的透明背景 PNG。圖中保留地板、牆面、自訂色物件與出口箭頭，外圍與挖空區域透明。牆面在編輯和匯出都採 40% 不透明度。
- 選 ↑ → ↓ ← 後，點橘色候選格，或緊鄰它的邊緣地板；箭頭實際放在地板外。箭頭目前只標記出口，不會載入別張地圖。
- 「擦除地板」「補回地板」逐格修改房間形狀；JSON 保存物件、說明、缺口與出口。

## 更新既有 Room45 GitHub 儲存庫

1. 解壓縮 v0.8 ZIP。進入 [room45-planner](https://github.com/collector1984/room45-planner) 的 `main` 分支。
2. 按 `Add file → Upload files`，把解壓縮後最內層的檔案與 `tests` 資料夾拖到上傳框。確認 `index.html`、`app.js` 和 `model.js` 都在儲存庫根目錄，再提交更新。
3. 若已啟用 Pages，沿用現有發布設定。等 `Actions` 裡的 Pages 部署成功，再打開網頁。若仍看到舊介面，按 `Ctrl+F5` 重新整理。
4. 試放一個自訂色物件，加一支出口箭頭，按「匯出 A1111 PNG」。用能顯示透明度的圖檢視器確認外圍與挖空區域為透明。

## 上傳到 GitHub，取得可開啟的網頁

1. 解壓縮本 ZIP。**上傳解壓後的檔案，不能只上傳 ZIP。**
2. 登入 GitHub → 右上角 `+` → `New repository`。取名例如 `room45-planner`，選 **Public**；建立時不要先勾選新增 README，然後按 `Create repository`。GitHub Free 的 Pages 需用公開儲存庫。
3. 在新儲存庫按 `Add file` → `Upload files`，將解壓後資料夾**內部**的 `index.html`、`model.js`、`app.js`、`README.md`、`SPEC.md`、`Room45_Python_v0.8.py`、`requirements.txt` 和 `tests` 資料夾拖入，上傳到儲存庫根目錄。檢查網頁的檔案清單第一層直接看得到 `index.html`，再填提交訊息並提交。
4. 開啟儲存庫的 `Settings` → 側邊欄 `Pages`。在 `Build and deployment` 選 `Source: Deploy from a branch`，`Branch: main`，資料夾 `/(root)`，按 `Save`。
5. 等待 Pages 完成，回到 `Settings → Pages` 開啟 GitHub 顯示的網站網址（通常是 `https://帳號.github.io/room45-planner/`）。部署可能需要數分鐘。

官方步驟：[上傳檔案](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)、[設定 Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

### 不同裝置的配置

GitHub Pages 發布的是**程式**。配置會自動保存在當前裝置、當前瀏覽器的 localStorage，不會隨 GitHub 自動同步。跨裝置請按「下載配置 JSON」，把 JSON 傳到另一裝置，再按「讀取配置 JSON」。清理瀏覽器資料前先備份 JSON。舊版 JSON 內的「方塊」會轉成「牆面」；舊版若有互相重疊的物件，請先在舊版修正後匯入。

## Windows 本機 Python 版

在解壓資料夾開 PowerShell：

```powershell
py -m pip install -r requirements.txt
py Room45_Python_v0.8.py
```

此版的 Python 與網頁資料格式一致；讀取與匯出 PNG 都可操作。若 Windows 螢幕高度不夠，視窗中的地圖下緣可能需要調整螢幕縮放或提高解析度。

## 開發檢查

```powershell
node tests/model.test.js
node tests/app.test.js
py -m unittest discover -s tests -p test_python.py
```

Node 測試供開發時使用；一般使用者不需安裝 Node。規則與驗收案例見 `SPEC.md`。
