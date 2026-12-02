# Soundit 優化交辦單（v58 之後）

日期：2026-11-30　｜　範圍：音訊匯出、選取精度、頻譜視窗、Service Worker

## 0. 先讀這裡

**交辦原則**

- 請依下列編號**由上到下**依序做，前一項驗收通過再做下一項。
- 每次改程式，交付時請附「**修改／新增／刪除**」三類清單（原作者習慣，方便審查）。
- 每次發版都要**遞增 `sw.js` 的 `CACHE_NAME`**（目前為 `soundit-v59`，下一版用 `soundit-v60`），新增檔案要同步加進預快取清單。
- 行號都是「單獨檔案」的行號，不是合併檔的行號，請用函式名稱搜尋。

**目前狀態（v58 已完成、待部署）**

| 檔案 | 修改內容 |
|---|---|
| `resample-sinc.js`（新檔） | 多相 windowed-sinc（Kaiser 窗）重採樣器，`PKResample.sinc ( Float32Array, 輸入率, 輸出率 )`，回傳 Promise；比例太怪回傳 `null` |
| `actions.js` | `resampleChannel` 優先用 `PKResample.sinc`，失敗才退回 `OfflineAudioContext`；`convert16` 加 `Math.round`；新增 24-bit 抖動 `convert24dith`／`wav_dither24` |
| `engine.js` | `TrimTo ( val, num )` 在 `num >= 3` 時改為取樣點精度（新增 `curRate()`） |
| `index.html` | `batch.js` 後面加 `<script src="resample-sinc.js"></script>`；`<meta charset>` 移到 `<head>` 最前面 |
| `sw.js` | `CACHE_NAME` → `soundit-v59`（含 v58 的重採樣器與 v59 的小修正）；預快取清單加 `'./resample-sinc.js'` |
| `eq.html`、`sp.html` | `<meta charset>` 移到 `<head>` 最前面；`lang` 跟隨主視窗語系；`eq.html` 峰值下降改依時間（`PEAK_FALL`） |
| `mix.html` | `lang` 跟隨主視窗語系 |
| `main.css` | 第 122、2029 行選單 `max-height` 補 `100dvh` |
| `oneup.js` | 提示氣泡加 `aria-live` 朗讀區塊（`announce()`） |

注意：`resampleChannel` 在 **`actions.js`**，不在 `engine.js`。

**已確認做完、請勿重做**

- 復原堆疊的記憶體上限、降噪搬到 Worker、FLAC 16-bit 抖動、xorshift 亂數（v56）
- 播放時鐘 `pk-tick.js`、電平改讀輸出端、`snapTime` 多聲道零交越與接縫淡化、Service Worker stale-while-revalidate（v57）
- `TrimTo` 的 `Math.floor`、`eq.html`／`sp.html` 對數頻率軸與 4096 點 FFT、`sp.html` 環形緩衝、`eq.html` 的 `fit()` 快取、`mix.html` 電平條寬度快取、三個視窗的 try/catch

---

## 1. 部署與驗收 v58（先做，約 0.5 天）

**做什麼**：把上表五個檔案放到同一層目錄（`resample-sinc.js` 必須存在，否則 `sw.js` 預快取失敗）。

**驗收**

1. 載入 44.1 kHz 檔，匯出 WAV 48 kHz；再載入 48 kHz 檔匯出 44.1 kHz。聽感正常、長度約等於 輸入長度 × 輸出率 ÷ 輸入率。
2. 主控台沒有錯誤；`window.PKResample` 存在。
3. 選一段範圍後「剪下」與「靜音」各一次，邊界沒有偏移、沒有爆音（驗證 `TrimTo` 取樣點精度）。
4. 重新整理後出現「新版本」提示並可更新（驗證 `soundit-v59`）。
5. 手機開啟頂端選單，最底下的項目不會被網址列切掉（驗證 `100dvh`）。
6. 用螢幕閱讀器操作剪下／刪除，會朗讀提示文字（驗證 `oneup.js`，需實測確認）。
7. 離線模式下仍可開啟、可匯出。

**已知風險**：`TrimTo` 的起點與長度各自取整，起點加長度與終點最多差 1 個取樣點。若有人要求絕對精確，需改成「以取樣點整數」傳遞選取範圍，工程較大，另開項目。

---

## 2. 確認 24-bit 抖動在介面上可勾選（約 0.5 天）

**背景**：`actions.js` 已支援 24-bit WAV 抖動，但開關 `dither` 由匯出視窗傳入。匯出視窗的程式（疑似 `ui-menu-file.js`）當初沒有看到，不確定位元深度選 24 時抖動勾選框是否還顯示。

**做什麼**

- 找到匯出視窗中「抖動」勾選框的顯示條件。
- 若只在 16-bit 顯示，改成 16-bit 與 24-bit 都顯示。
- 32-bit（浮點）不需要抖動，維持隱藏。

**驗收**：選 24-bit 並勾選抖動，匯出後以頻譜視窗或音訊分析軟體確認極低電平有雜訊底；不勾選則與先前結果一致。

---

## 3. 重採樣搬進 Worker（約 1 天）

**背景**：`resample-sinc.js` 目前在主執行緒分塊執行（每塊 131072 點，中間 `setTimeout` 讓出），介面不會凍結，但長檔案仍佔主執行緒時間。檔案本身純 JS、無相依，可直接在 Worker 使用。

**做什麼**

- 新增 `resample-worker.js`：`importScripts('resample-sinc.js')`，收到 `{ samples, in_rate, out_rate }`，回傳結果（用 transferable 傳遞）。
- `actions.js` 的 `resampleChannel` 改為：優先走 Worker；Worker 建立失敗再走現有主執行緒 `PKResample.sinc`；最後才是 `OfflineAudioContext`。
- 三個聲道（`data_left`、`data_right`、`mono_right`）可平行處理。
- `sw.js` 預快取加 `'./resample-worker.js'`，`CACHE_NAME` → v60。

**驗收**：匯出 10 分鐘以上的檔案，轉換期間介面維持可操作；結果與主執行緒版逐點相同。

---

## 4. 匯出位元深度轉換搬進 Worker（約 2 天）

**背景**：`DownloadFile` 內仍在主執行緒配置完整的 `Int16Array`／`Int32Array`（`dataArrLeft`、`dataArrRight`），再以 `fillChunk` 每 262144 點轉換並傳給編碼 Worker。長檔案會多佔一份完整記憶體。

**做什麼**

- 改成把 `Float32Array` 的 `subarray` 分塊傳給編碼 Worker，由 Worker 內做 16/24-bit 轉換與抖動（亂數種子、`rnd()` 一併搬過去，維持「固定種子、結果可重現」）。
- 保留舊路徑作退路。
- 注意 `mono_right` 混音（兩聲道平均）與 `loud`（響度正規化）這兩段目前在主執行緒做，搬移時順序不能變：先響度、再取樣率轉換、再位元深度轉換。

**驗收**：同一個檔案、同樣設定，新舊路徑匯出的 WAV 位元組完全相同（固定種子）；10 分鐘立體聲匯出期間記憶體峰值明顯下降。

---

## 5. 抖動加入噪聲整形選項（約 1 天）

**前置**：完成項目 2 與 4（抖動邏輯已穩定、位置確定）。

**做什麼**

- 匯出視窗新增「抖動類型」：無／TPDF／TPDF＋噪聲整形（預設維持 TPDF）。
- 噪聲整形用簡單的誤差回饋濾波器，每聲道各自保存誤差狀態；取樣率不同時係數要分別設計，至少支援 44.1k 與 48k，其他取樣率退回 TPDF。
- 語系檔（`lang-en.js`、`lang-zh-TW.js`、`lang-kasu.js`）同步加字串。

**驗收**：對低電平正弦波匯出 16-bit，頻譜上高頻雜訊增加、中頻雜訊下降；TPDF 選項結果與先前一致。

---

## 6. 降噪前後的 48 kHz 處理確認（約 0.5 天，先查再決定）

**背景**：RNNoise 需要 48 kHz。降噪已在 v56 搬進 `denoise-worker.js`，但是否在處理前重採樣到 48 kHz、處理後轉回，**目前沒有確認過**。

**做什麼**

- 讀 `engine.js` 的降噪流程與 `denoise-worker.js`，確認非 48 kHz 檔案的處理方式。
- 若沒有重採樣：用 `PKResample.sinc` 前後各轉一次，並注意結果長度要與原檔相同。
- 若已有：在這份文件回報「已確認」，結案。

**驗收**：22.05 kHz、44.1 kHz 的人聲檔降噪後，頻寬與音質不劣於 48 kHz 檔案。

---

## 7. 播放時的 LUFS 即時顯示（約 3 天）

**背景**：`lufs.js` 目前只看到離線分析（`LU.analyze`、`LU.gainForTarget`），沒有播放時的即時顯示。

**做什麼**

- 在輸出端掛量測節點（優先 AudioWorklet，退路 AnalyserNode），做 K 加權後計算 Momentary（400 ms）與 Short-term（3 s）；Integrated 沿用 `lufs.js` 的閘控演算法，從播放起點開始累計。
- 顯示位置：混音視窗或工具列的電平區，單位 LUFS，並提供重置。
- 新增的 Worklet 檔要進 `sw.js` 預快取，並比照 `pk-tick.js` 以獨立檔案載入（不用 data URL）。

**驗收**：播放 EBU 標準測試訊號（例如 -23 LUFS 的粉紅噪聲），三個數值與 `lufs.js` 離線結果相差在 ±0.1 LU 以內。

---

## 8. 大型項目（各自獨立立案，不併入上述批次）

- **RF64／BWF 匯出**：32-bit 浮點 WAV 從程式看來已支援，缺的是超過 4 GB 的 RF64，以及 BWF 時間碼中繼資料。
- **非破壞性效果鏈／片段**：目前效果直接改寫緩衝，多軌的片段波封已有基礎。先寫設計文件（資料結構、復原堆疊如何配合、專案存檔格式 `amss-format.js` 如何擴充），再排工。
- **局部編輯只存改動區段的復原狀態**：與上一項共用資料結構，建議一起設計。

---

## 附：交付格式範本

每項完成後請回報：

1. **修改**：檔名、函式名、改了什麼
2. **新增**：新檔或新函式
3. **刪除**：移除了什麼（沒有就寫「無」）
4. 驗收結果（逐條勾選）
5. `CACHE_NAME` 新版號
