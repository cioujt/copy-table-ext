# Copy Table（Tableau dashboard extension）

在網頁上，Tableau 的傳統 viz 是畫在 canvas 上的，數值沒辦法選取，Ctrl+C 也複製不到東西。這個 extension 是儀表板上的一個小按鈕：在任何工作表點選或框選標記後，按「複製全部」就會把選到的列（含表頭）複製成 TSV，貼進 Excel 欄位會自動分開。面板本身不顯示資料，要看資料還是看原本的表。

純 HTML/CSS/JS，不需 build。

## 為什麼不直接改用官方 Table viz

官方 Table viz extension 可以 Ctrl+C，但它的合計列是把畫面上的列直接加總，COUNTD、AVG、比率的合計會錯。用這個按鈕的話，表格保留傳統 viz，合計照樣用原生的「分析 → 合計」。

這個 extension 也**不做合計**，原因相同：API 給的是已經聚合過的列，加總也會錯。

## 檔案

| 檔案 | 用途 |
|------|------|
| `index.html`、`copy_table.js`、`copy_table.css`、`lib/` | extension 本體，放到 GitHub Pages |
| `copy_table.trex` | Tableau 載入用的 manifest，`<url>` 要指向 Pages 上的 `index.html` |

## 不開 Tableau 先試

用瀏覽器開 `index.html?mock=1`，會用一般明細的假資料；開 `index.html?mock=mv` 則是 Measure Names / Values 的假資料，用來測 crosstab 轉置。

## 發佈

1. 把 `index.html`、`copy_table.js`、`copy_table.css`、`lib/` 放到 GitHub repo 的根目錄，開啟 Pages（Settings → Pages）。
2. 把 `copy_table.trex` 裡的 `<url>` 改成 `https://<user>.github.io/<repo>/index.html`。
3. Tableau Cloud 管理員：Settings → Extensions → **Enable Specific Extensions** → 加入該 URL（這是 network-enabled extension，不是 sandboxed）。
4. 儀表板：拖一個 **Extension** 物件進來 → *My Extensions* → 選 `copy_table.trex`。畫面只有一個按鈕和一行狀態，放進篩選列那種矮框就夠。

GitHub Pages 的網址是公開的，但放在上面的只有程式碼；資料是 Tableau 在查看者的瀏覽器裡傳給 extension 的。

## 使用

- 會監聽儀表板上所有工作表，以最近一次有選取變動的那張表為準。狀態列會顯示「在表上選取」→「已選 N 列（工作表名稱）」→「已複製 N 列」。
- 複製的是 Tableau 格式化後的值，跟儀表板上看到的一致。
- 點選單列，Ctrl+點選或框選多列；多列一次複製最好用。
- **多個指標並排的表（Measure Names / Measure Values）**：API 回傳的是長表（維度… | Measure Names | Measure Values），複製前會自動轉成 crosstab：每組維度值一列、每個指標一欄，狀態顯示「已複製 N 列（crosstab）」。這類表的選取資料，API 回傳的順序跟畫面相反（列和指標都反了，2026-12-24 實測），所以轉置時會先倒過來；一般明細表（例如 R15）回傳的是畫面順序，不會反轉。不管畫面上 Measure Names 放在 Columns 還是 Rows，輸出一律是「指標在欄」；放在 Rows 的 view，複製出來會跟畫面轉置。
  - 偵測方式是比對欄位名稱 `Measure Names` / `Measure Values`（以及中文 `度量名稱` / `度量值`）。選取時 DevTools Console 會印出 `[copy_table] columns:`；如果某張表沒有轉置，先看這裡的實際欄位名稱，再補進 `copy_table.js` 的 `MEASURE_NAMES` / `MEASURE_VALUES`。
- 複製的欄位順序是 API 給的順序，不一定跟畫面一致，也可能多出排序用的欄位（例如 `MAX(SDK時間)`）。如果 Cloud 的 iframe 擋了剪貼簿，狀態會顯示「複製失敗」（2026-12-23 在 Cloud 實測沒有被擋）。

## 實測紀錄（2026-12-23，R15訂單明細）

- Polygon 表：點一格會選到整列，Ctrl+點選可以加選，面板都收得到。
- 「複製全部」在 Cloud 的 iframe 裡可以寫入剪貼簿。
