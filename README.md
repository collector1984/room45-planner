# 45° 房間配置器 v0.12

靜態網頁版可放在 GitHub Pages；Python 版可在 Windows 本機試用。v0.9 只更新網頁版；Python 版停在 v0.8，**無法讀取 v0.9 匯出的 JSON**。

## 開始使用網頁版

[開啟 Room45 網頁版](https://collector1984.github.io/room45-planner/)。

在本機解壓縮後，雙擊 `index.html`。若瀏覽器限制本機檔案，可在此資料夾開 PowerShell，執行 `py -m http.server 8000`，再開啟 `http://localhost:8000`。

- 選類型（一般物件、牆面、門），輸入名稱與寬、深、高（最多一位小數），點地板放置。
- 用過的名稱會成為快捷按鈕，點一下帶入類型、尺寸與顏色；「移除快捷」可刪掉打錯的名稱。
- 一般物件可選形狀：矩形、圓形（寬深不同為橢圓）、半圓、直角三角、等腰三角。半圓與三角形用「旋轉 90°」轉向，旋轉鈕在新增區與選取區各有一顆；目前朝向會顯示在旁邊。牆面與門只能是矩形。
- 半圓以真實形狀判斷碰撞：兩個半圓平邊對平邊（直徑相同、對齊）可拼成圓；半圓的平邊貼在矩形的邊上也能合併，例如兩端半圓的長桌。圓形與三角形用外框判斷碰撞，不合併。
- 任何形狀都能往上疊。物件的底面碰到另一件物件的頂面（高度相同、占地真的有重疊）就算有支撐，可以大幅超出下層範圍，所以三根細桌腳可以撐一整片桌面。選取物件後，可在「離地」欄輸入高度，再按「更新尺寸」。
- 拖動時，跟著走的是「只靠它支撐」的物件：拖桌面，上面的杯子跟著走、桌腳不動；拖其中一根腳，只要桌面還有別的腳撐著，桌面就不動。刪除或縮小也一樣，會讓上層物件失去全部支撐時會被擋下。
- 「組合」：按「加選」後點物件（圖上或下方清單都可以）選多件，再按「組合」。拖動組合中任一件，整組（含組合上面的東西）一起移動；「拆開」解除。組合內其他件的刪除、旋轉、改尺寸仍然一次只作用在選取的那一件。
- 合併的物件整組同色（改色時整組一起改，合併時取被靠上的那件的顏色），**完全不畫線**，台階與高低差只靠明暗表示；選取時才會出現藍色框線。同名物件並排（可不同高度）或上下疊放，都會合併，例如樓梯。
- 同名物件在同一高度邊相貼會合併，靠近 0.3 格內自動吸附。合併後一起拖動、改名、刪除；顏色與尺寸只改點到的那一塊。可按「解除合併」。
- 點一般物件的頂面可往上疊放。拖下層時上層跟著走；上層可拖到別的頂面或地板。
- 選取後可在圖下方改尺寸、名稱、說明、顏色或刪除。
- 「牆面」以 40% 不透明度顯示；「門」必須完整放在牆面內，並隨牆移動。
- 先按「選取／拖動」再點物件，才會拖動。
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

GitHub Pages 發布的是**程式**。配置會自動保存在當前裝置、當前瀏覽器的 localStorage，不會隨 GitHub 自動同步。跨裝置請按「下載配置 JSON」，把 JSON 傳到另一裝置，再按「讀取配置 JSON」。清理瀏覽器資料前先備份 JSON。舊版 JSON 內的「床、桌、櫃、人物」會轉成同名的一般物件，「方塊」會轉成「牆面」；舊版若有互相重疊的物件，請先在舊版修正後匯入。

## Windows 本機 Python 版

在解壓資料夾開 PowerShell：

```powershell
py -m pip install -r requirements.txt
py Room45_Python_v0.8.py
```

此版只支援 v0.8 以前的資料格式。若 Windows 螢幕高度不夠，視窗中的地圖下緣可能需要調整螢幕縮放或提高解析度。

## 開發檢查

```powershell
node tests/model.test.js
node tests/app.test.js   # 需要 Playwright
py -m unittest discover -s tests -p test_python.py
```

Node 測試供開發時使用；一般使用者不需安裝 Node。規則與驗收案例見 `SPEC.md`。

## v0.13：視角切換與製圖匯出

- **視角**：水平轉角固定 45°，俯角可切換 45° 或 30°（30° 的地板格正好 2:1）。舊配置預設 45°；格座標與尺寸不因視角改變。視角隨配置 JSON 的 `angle` 儲存。
- **匯出製圖 PNG＋投影 JSON**：按一次下載兩個檔案，檔名含同一個匯出編號（`room45-clean-<編號>.png` / `.json`）。PNG 為 1600×900 透明底，只含地板、牆和物件（不含出口箭頭、標籤、UI）。
- **每格寬度固定**：預設 64 px（可在畫面上改），30° 與 45° 相同；內容超出 1600×900 時才等比縮小，並在 `exportScale` 與狀態列註明。
- **投影資料** `projection`：`origin`（格座標 (0,0,0) 在 PNG 的像素位置）、`axisX`／`axisY`／`axisZ`（每 +1 格或 +1 高度的像素位移）、`crop`、`cellWidthPx`、`game`（縮成 800×450、放在 1280×720 畫面的 (240, 80)）。換算：`像素 = origin + x*axisX + y*axisY + z*axisZ`；格 (cx, cy) 的腳底中心取 (cx+0.5, cy+0.5, 0)。JSON 也可重新讀入 Planner。
