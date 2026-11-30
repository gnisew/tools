# Soundit 優化交辦單（v61 之後）

日期：2026-11-30　｜　範圍：抖動噪聲整形、播放 LUFS、降噪／匯出流程後續、大型項目

## 0. 先讀這裡

**交辦原則**

- 請依編號**由上到下**依序做，前一項驗收通過再做下一項。
- 每次改程式，交付時請附「**修改／新增／刪除**」三類清單（原作者習慣，方便審查）。
- 每次發版都要**遞增 `sw.js` 的 `CACHE_NAME`**（目前為 `soundit-v61`，下一版用 `soundit-v62`），新增檔案要同步加進預快取清單。
- 行號都是「單獨檔案」的行號，不是合併檔的行號，請用函式名稱搜尋。
- 動到編碼 Worker 或匯出流程，**一定要跑第 6 節的位元組比對測試**（`tests-item4.zip`）。

**目前狀態：v58 → v61 的程式都已寫完，但「實機驗收」尚未做（見第 1 節）。**

| 階段 | 對應舊項目 | 檔案 | 修改內容 |
|---|---|---|---|
| v58 | 重採樣器 | `resample-sinc.js`（新）、`actions.js`、`engine.js`、`index.html`、`sw.js`、`eq.html`、`sp.html`、`mix.html`、`main.css`、`oneup.js` | 詳見 HANDOFF-v58（多相 sinc 重採樣、`TrimTo` 取樣點精度、24-bit 抖動、各視窗小修正） |
| A | 項目 2 | `ui-menu-file.js` | `setDitherFor`：24-bit 也可勾選抖動（原本只有 16-bit） |
| B | 項目 6 | `denoise-worker.js`、`engine.js`、`batch.js` | 降噪：非 48 kHz 先用 `PKResample.sinc` 轉 48k 再轉回；補償 wasm 約 10 ms 的輸出延遲；`engine.js` 改傳真實取樣率；批次降噪補延遲 |
| C | 項目 3 | `resample-worker.js`（新）、`actions.js`、`sw.js` | 匯出重採樣搬進 Worker，三聲道平行；失敗退回主執行緒 `PKResample.sinc`，最後才是 `OfflineAudioContext`；取消匯出時一併終止；單聲道轉立體聲只算一次 |
| D | 項目 4 | `pcm-convert.js`（新）、`wav.js`、`flac.js`、`lame.js`、`actions.js`、`sw.js` | 位元深度轉換與抖動搬進編碼 Worker（串流模式）；主執行緒不再配置全長整數陣列（詳見第 2 節） |

`sw.js`：`CACHE_NAME = 'soundit-v61'`；預快取清單新增 `./resample-worker.js`、`./pcm-convert.js`（`./resample-sinc.js`、`./denoise-worker.js` 先前已在）。

**已確認做完、請勿重做**

- v56：復原堆疊記憶體上限、降噪搬到 Worker、FLAC 16-bit 抖動、xorshift 亂數
- v57：播放時鐘 `pk-tick.js`、電平改讀輸出端、`snapTime` 多聲道零交越與接縫淡化、Service Worker stale-while-revalidate
- v58：見上表
- 項目 2、3、4、6（程式部分）：見上表與下面各節

---

## 1. 部署與驗收 v58～v61（先做，約 1 天）

**部署**：本次交付的所有檔案放到同一層目錄。`pcm-convert.js`、`resample-worker.js`、`resample-sinc.js` 必須存在，否則 `sw.js` 預快取會失敗。

**v58 項目**：沿用 HANDOFF-v58 第 1 節的 7 條驗收。

**項目 2（抖動勾選框）**
- [ ] 匯出視窗選 WAV：16、24-bit 可勾選抖動，32-bit 反灰。
- [ ] 24-bit 勾選後匯出，低電平有雜訊底；不勾選則與先前相同。

**項目 6（降噪）**——這項**需要用耳朵驗**，我只驗證了長度、延遲和不報錯
- [ ] 22.05k、44.1k、48k 人聲檔降噪後，聽感不劣於原本。
- [ ] 對選取範圍降噪，邊界不再偏移約 10 ms；復原正常。
- [ ] 批次降噪「輕度／中度」（乾濕混合）不再有金屬感。
- 若聽感變差：把 `denoise-worker.js` 的 `COMPENSATE` 改 `false` 可關閉延遲補償。

**項目 3（重採樣 Worker）**
- [ ] 匯出 10 分鐘以上檔案（44.1k→48k），轉換期間介面維持可操作。
- [ ] 結果與舊版逐點相同。
- [ ] 轉換途中取消，沒有錯誤，之後可重新匯出。
- [ ] 開發者工具 Network 有載入 `resample-worker.js`；`file://` 開啟時自動退回主執行緒仍可匯出。

**項目 4（編碼 Worker 串流）**
- [ ] 同一檔案、同樣設定，`STREAM_ENCODE = true` 與 `false` 各匯出一次（WAV 16／24／32-bit、FLAC、MP3），**用 `cmp` 或檔案雜湊比對，應完全相同**。
- [ ] 10 分鐘立體聲 24-bit WAV 匯出期間，Chrome 工作管理員（Shift+Esc）看記憶體峰值，應明顯低於 `false`。
- [ ] 匯出中途取消；之後可再次匯出。
- [ ] 匯出分割（`ExportSegments`，zip）、含標籤的 MP3／FLAC、響度正規化、取樣率轉換＋串流，各一次。
- [ ] 選取範圍匯出、「只匯出單一聲道」（`ActiveChannels`）、`mono_right` 兩聲道混音各一次。
- [ ] opus／aac 匯出不受影響（它們走 WebCodecs，沒有改）。
- [ ] 離線模式可匯出。

---

## 2. 項目 4 實作說明（供接手者理解，不用重做）

**流程順序（與舊交辦單的說法不同，請以此為準）**：實際順序是 **取樣率轉換（`resampleAll`）→ 響度正規化（`applyLoud`，在 `begin` 內）→ 位元深度轉換**。響度量測的是轉換後的實際輸出，所以這個順序是合理的，沒有改動。

**架構**

- `pcm-convert.js`：`PKPCM.create ( bits, dither )` → `{ convert }`。公式、xorshift32、固定種子 `0x9E3779B9`、「精確 0 維持 0」逐字沿用舊程式。亂數狀態屬於每個 `create()` 出來的轉換器，一次匯出一個。
- 主執行緒（`actions.js` → `streamStart`）：送標頭（帶 `stream: 1`、`dither: 0 | 16 | 24`），再把 `Float32Array` 小塊 `{ l, r, m }` 依序送出，最後送 `{ end: 1 }`。`m` 是 `mono_right`（要與 `l` 平均的另一聲道），**平均在 Worker 內以雙精度做**，才能與舊路徑位元組相同。
- 流量控制：Worker 每處理完一塊回 `{ ack: 1 }`；主執行緒最多同時 4 塊在途。沒有這個，主執行緒會比 FLAC 編碼快、把整份音訊複製成佇列。
- `wav.js`：標頭一次配置好最終 `ArrayBuffer`，邊轉換邊寫入（沒有 interleave 與 `Int16Array` 副本）。標頭寫入抽成 `writeHeader`，舊路徑 `encodeWAV` 也呼叫它。
- `flac.js`：逐塊轉 16-bit 後餵 `FLAC__stream_encoder_process(_interleaved)`；收尾抽成 `finalizeFlac`。
- `lame.js`：逐塊轉 16-bit，照原本 2304 點一塊餵 lamejs。

**不能動的常數**：主執行緒的塊長 `CH = 2304 * 113`。必須是 2304（mp3 一塊）的整數倍，`encodeBuffer` 的呼叫邊界才與舊路徑相同。改成別的數字 mp3 輸出可能不同。

**保留的退路**：`actions.js` 的 `STREAM_ENCODE = true`，改 `false` 即回到舊路徑（舊的 `convert16`／`convert24`、`fillChunk` 都還在）。三個 Worker 也仍可處理舊協定（不帶 `stream`）。

**記憶體（估算，待實測）**：10 分鐘立體聲 48 kHz，24-bit WAV 舊路徑約同時存在 230 MB（主執行緒整數陣列）＋230 MB（interleave）＋173 MB（輸出）；新路徑只剩約 173 MB 的輸出緩衝加幾 MB 的在途塊。

---

## 3. 抖動加入噪聲整形選項（原項目 5，約 1 天）

**前置**：項目 4 已完成，抖動邏輯現在集中在 **`pcm-convert.js` 一處**，這是這項工作最大的便利。

**做什麼**

- 匯出視窗新增「抖動類型」：無／TPDF／TPDF＋噪聲整形（預設維持 TPDF）。
- 噪聲整形用簡單的誤差回饋濾波器，**每聲道各自保存誤差狀態**；取樣率不同時係數要分別設計，至少支援 44.1k 與 48k，其他取樣率退回 TPDF。
- 語系檔（`lang-en.js`、`lang-zh-TW.js`、`lang-kasu.js`）同步加字串；匯出視窗的「TPDF dither」標籤目前是寫死的英文，請一併改走 `t()`。

**要注意的設計點**

1. 現有 `convert ( x )` **沒有聲道參數**，也只有一組亂數狀態。噪聲整形需要每聲道的誤差狀態，請改成 `convert ( x, ch )` 或 `convertL`／`convertR`；呼叫順序必須維持「左、右、左、右…」，TPDF 才會與先前逐位元組相同。
2. 標頭欄位 `dither` 目前是 `0 | 16 | 24`（同時代表是否抖動與位元深度）。建議新增 `dither_type`（`'none' | 'tpdf' | 'shaped'`），保留舊欄位相容。
3. 介面端 `ui-menu-file.js` 的 `setDitherFor` 要跟著調整。FLAC 目前固定自動套用 16-bit TPDF（`FLAC_AUTO_DITHER`），請決定它對應哪個類型，並在文件記下。
4. 舊路徑（`STREAM_ENCODE = false`）的轉換函式在 `actions.js` 內另有一份；若要讓退路也支援新類型，需同步改，或明確宣告「退路只支援 TPDF」。

**驗收**：對低電平正弦波匯出 16-bit，頻譜上高頻雜訊增加、中頻雜訊下降；選 TPDF 時，用 `tests-item4.zip` 的測試，結果與先前**位元組相同**。

---

## 4. 播放時的 LUFS 即時顯示（原項目 7，約 3 天）

**背景**：`lufs.js` 目前只有離線分析（`LU.analyze`、`LU.gainForTarget`），沒有播放時的即時顯示。

**做什麼**

- 在輸出端掛量測節點（優先 AudioWorklet，退路 AnalyserNode），做 K 加權後計算 Momentary（400 ms）與 Short-term（3 s）；Integrated 沿用 `lufs.js` 的閘控演算法，從播放起點開始累計。
- 顯示位置：混音視窗或工具列的電平區，單位 LUFS，並提供重置。
- 新增的 Worklet 檔要進 `sw.js` 預快取，並比照 `pk-tick.js` 以獨立檔案載入（不用 data URL）。

**驗收**：播放 EBU 標準測試訊號（例如 -23 LUFS 的粉紅噪聲），三個數值與 `lufs.js` 離線結果相差在 ±0.1 LU 以內。

---

## 5. 這一輪新發現的後續事項（各自獨立，優先序由上到下）

1. **`batch.js` 重採樣與降噪**：目前批次降噪仍在主執行緒呼叫 wasm（會凍結介面），且前後用 `OfflineAudioContext` 轉 44.1 kHz。建議改走 `denoise-worker.js`（它已會自己轉 48 kHz），並移除批次內的 `resample` 重複工作。
2. **opus／aac（WebCodecs）路徑**：`web_fmt` 仍在主執行緒配置全長 `Float32Array`。可沿用串流的塊切法，但編碼器介面（`webcodecs-encoder.js`）要看能不能接受分塊。
3. **FLAC 初始化失敗會讓匯出卡住**：`flac.js` 的 `initFLAC` 失敗時只回 `{ percentage: 0 }`，主執行緒沒有錯誤處理（舊行為，串流模式照樣）。建議回 `{ error }`，主執行緒顯示錯誤並呼叫 `callback ( 'done' )`。
4. **Worker 與主頁版本不一致**：目前靠 `sw.js` 預快取整批更新來保證 `actions.js` 與 `wav.js`／`flac.js`／`lame.js` 同版。若將來改成各檔獨立快取，要加版本交握（Worker 啟動時回報協定版本），否則新主頁配舊 Worker 會讀錯訊息。
5. **降噪聽感驗證**：項目 6 的品質結論來自合成訊號，沒有真人語音的聽感數據。建議蒐集 22.05k／44.1k／48k 各一份人聲，做 A/B 盲聽後再決定要不要把批次也統一成 48 kHz。

---

## 6. 大型項目（各自獨立立案，不併入上述批次）

- **RF64／BWF 匯出**：目前 WAV 標頭用 32 位元大小欄位，超過 4 GB 會壞；`wav.js` 串流模式已一次配置好最終緩衝，改 RF64 時請注意單一 `ArrayBuffer` 的大小上限（約 2 GB 以上就可能配置失敗），可能需要改成分段 Blob。BWF 時間碼中繼資料另算。
- **非破壞性效果鏈／片段**：目前效果直接改寫緩衝，多軌的片段波封已有基礎。先寫設計文件（資料結構、復原堆疊如何配合、專案存檔格式 `amss-format.js` 如何擴充），再排工。
- **局部編輯只存改動區段的復原狀態**：與上一項共用資料結構，建議一起設計。

---

## 附 A：驗證方法與已知事實（避免重查）

**位元組比對測試**（`tests-item4.zip`，Node 22，不需安裝套件）

| 檔案 | 內容 | 本輪結果 |
|---|---|---|
| `t_wav.js` | WAV 16／24／32-bit × 抖動開關 × 立體聲／單聲道／兩聲道混音，共 15 組 | 全部位元組相同 |
| `t_mp3.js` | MP3 三種聲道組合 | 全部位元組相同 |
| `t_flac.js` | FLAC 三種聲道組合，使用真實 `libflac.js` + `libflac.wasm` | 全部位元組相同 |
| `t_real.js` | 從 `actions.js` 抽出真實的 `streamStart` 程式碼，連同 `wav.js` 整合測試 | 相同；來源緩衝未被 detach |

測試用假 Worker（獨立 vm、結構化複製、transfer 後 detach 來源緩衝）。測試訊號含數位靜音段與超過 ±1 的削波，涵蓋 `n === 0` 與夾限分支；資料長度跨多個塊、起點非零。

**降噪（RNNoise）事實**

- wasm 的 `rate` 參數**確實有作用**（同一段音訊改標示 44100／48000，輸出不同）；各取樣率（8k～96k）輸出長度都等於輸入、沒有 NaN。
- 輸出固定延遲約一個影格：48k 約 479 點、44.1k 約 440 點、22.05k 約 219 點（≈ `round(rate/100) - 1`，±1 點）。
- 輸出緩衝要用 `wasm_freeBuffer()` 釋放，輸入要 `_free`。

**傳遞音訊給 Worker 的注意事項**

- 編輯器緩衝的一段（`subarray`）**不能直接 transfer**（會讓原音訊失效），也**不能直接傳 view**（結構化複製會把整個底層 `ArrayBuffer` 一起複製）。要先 `slice()` 再 transfer。
- `PKResample.sinc` 回傳完整大小的 `Float32Array`，可安全 transfer 其 `buffer`。

**回滾旗標**

| 旗標 | 位置 | 效果 |
|---|---|---|
| `STREAM_ENCODE` | `actions.js` → `DownloadFile` | `false`＝編碼回到主執行緒轉換的舊路徑 |
| `COMPENSATE` | `denoise-worker.js` | `false`＝不補償降噪延遲 |
| `FLAC_AUTO_DITHER` | `actions.js` → `DownloadFile` | `false`＝FLAC 不自動抖動 |

---

## 附 B：交付格式範本

每項完成後請回報：

1. **修改**：檔名、函式名、改了什麼
2. **新增**：新檔或新函式
3. **刪除**：移除了什麼（沒有就寫「無」）
4. 驗收結果（逐條勾選）
5. `CACHE_NAME` 新版號
