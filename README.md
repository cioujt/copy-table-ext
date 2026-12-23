# Copy Table（Tableau dashboard extension）

在網頁上，Tableau 的傳統 viz 是畫在 canvas 上的，數值沒辦法選取，Ctrl+C 也複製不到東西。這個 extension 是儀表板上的一塊面板：在任何工作表點選或框選標記後，面板會把選到的值顯示成一般的 HTML 表格，可以框選後按 Ctrl+C，或按「複製全部」，貼進 Excel 欄位會自動分開。

純 HTML/CSS/JS，不需 build。

## 為什麼不直接改用官方 Table viz

官方 Table viz extension 可以 Ctrl+C，但它的合計列是把畫面上的列直接加總，COUNTD、AVG、比率的合計會錯。用這個面板的話，表格保留傳統 viz，合計照樣用原生的「分析 → 合計」。

面板本身**不做合計列**，原因相同：API 給的是已經聚合過的列，在面板上加總也會錯。

## 檔案

| 檔案 | 用途 |
|------|------|
| `index.html`、`copy_table.js`、`copy_table.css`、`lib/` | extension 本體，放到 GitHub Pages |
| `copy_table.trex` | Tableau 載入用的 manifest，`<url>` 要指向 Pages 上的 `index.html` |

## 不開 Tableau 先試

用瀏覽器開 `index.html?mock=1`，會顯示假資料。

## 發佈

1. 把 `index.html`、`copy_table.js`、`copy_table.css`、`lib/` 放到 GitHub repo 的根目錄，開啟 Pages（Settings → Pages）。
2. 把 `copy_table.trex` 裡的 `<url>` 改成 `https://<user>.github.io/<repo>/index.html`。
3. Tableau Cloud 管理員：Settings → Extensions → **Enable Specific Extensions** → 加入該 URL（這是 network-enabled extension，不是 sandboxed）。
4. 儀表板：拖一個 **Extension** 物件進來 → *My Extensions* → 選 `copy_table.trex`。設成浮動（Floating）疊在表格角落，看起來就像常駐的 tooltip。

GitHub Pages 的網址是公開的，但放在上面的只有程式碼；資料是 Tableau 在查看者的瀏覽器裡傳給 extension 的。

## 使用

- 會監聽儀表板上所有工作表，顯示最近一次有選取變動的那張表。取消選取後，面板會回到提示文字。
- 顯示的是 Tableau 格式化後的值，跟儀表板上看到的一致。
- 在傳統表上一次框選多列最好用：面板會列出整批資料，可以一次複製。在面板裡也能只框選單一格。
- 「複製全部」會複製含表頭的 TSV。如果 Cloud 的 iframe 擋了剪貼簿，會顯示「複製失敗」，這時改用框選加 Ctrl+C。

## 待實測

- Polygon 做的表（例如 R15訂單明細）：點列表頭是否能選到該列的標記。
- 「複製全部」在 Tableau Cloud iframe 裡能不能寫入剪貼簿。
