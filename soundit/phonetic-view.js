/* Soundit 語音頻譜分析視窗（頻譜圖＋音高線）
 *
 * 對選取範圍（沒選取就整段，上限 20 秒）畫出語音學常用的頻譜圖，並疊上音高線：
 *   - 寬頻／窄頻：短視窗（約 6 ms）看共振峰與聲門脈衝；長視窗（約 30 ms）看諧波
 *   - 頻率範圍 0–5000 Hz／0–2500 Hz
 *   - 音高線：沿用 timepitch-f0.js（PKF0.trackBuffer），右側自帶對數 Hz 軸，不與頻譜共用刻度
 *   - 點圖上任一處從該處播放；播放倍速（不變調）；Ctrl＋滾輪（或雙指）縮放；放大後可左右拖曳
 *   - 白底灰階，和一般語音學論文／詞典的頻譜圖相同
 *
 * [新增] 視窗開著時（尤其是停靠在側邊、主畫面仍可操作時），重新選取 20 秒內的範圍會自動重新分析
 * 載入方式：index.html 在 PKAudioEditor.init 之後呼叫 PKPhoneticView.attach ( editor )
 * 事件：RequestActionPhoneticView
 * 不修改任何現有模組；運算都在視窗內完成，關閉視窗即釋放。
 */
(function ( w, d ) {
	'use strict';

	var MAX_SEC = 20;                       /* 分析範圍上限（秒） */
	var BAND_SEC = { wide: 0.006, narrow: 0.030 };
	var FMAX_FULL = 5000;                   /* 算到 5 kHz；2.5 kHz 檢視只是裁切 */
	var DB_RANGE = 50;                      /* 低於最大值 50 dB 以下一律白色 */
	var RATES = [ 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2 ];
	var HOP_MIN = 0.001, MAX_COLS = 6000;
	var NAME = 'phonetic';
	var OPEN_KEY = 'pk_ph_open';      /* [新增] 記住「面板開著」，重新整理後自動再開 */

	/* [新增] 停靠（dock）：'f' 浮動（置中對話框）、'l' 左側、'r' 右側。模式與寬度記在 localStorage（pk_ph_dock、pk_ph_dw） */
	var DK_KEY = 'pk_ph_dock', DW_KEY = 'pk_ph_dw', DW_DEF = 520, DW_MIN = 340, EDGE = 72;
	var dMode = (function () { try { var v = w.localStorage.getItem ( DK_KEY ); return v === 'l' || v === 'r' ? v : 'f'; } catch (e) { return 'f'; } })();
	var dW = (function () { try { var v = parseInt ( w.localStorage.getItem ( DW_KEY ), 10 ); return v > 0 ? v : DW_DEF; } catch (e) { return DW_DEF; } })();
	var DK_SVG = {
		l: '<rect x="1" y="1" width="5" height="10" fill="currentColor"/>',
		r: '<rect x="10" y="1" width="5" height="10" fill="currentColor"/>',
		f: '<rect x="4.5" y="3.5" width="7" height="5" fill="none" stroke="currentColor"/>'
	};
	var DK_NEXT = { f: 'r', r: 'l', l: 'f' };       /* 點一下依序切換：浮動 → 右側 → 左側 → 浮動 */

	function tf ( key, zh, en ) {
		var s = w.PKLocale ? w.PKLocale.t ( key ) : key;
		if (s && s !== key) return s;
		var lang = '';
		try { lang = w.PKLocale.getLang (); } catch (e) {}
		return lang === 'en' ? en : zh;
	}

	/* ------------------------------------------------------------------
	 * 核心（純函式，不碰 DOM）
	 * ------------------------------------------------------------------ */
	var fft_cache = {};
	function getFFT ( n ) {
		if (fft_cache[ n ]) return fft_cache[ n ];
		var bits = Math.round ( Math.log ( n ) / Math.LN2 ), rev = new Uint32Array ( n ), i, b;
		for (i = 0; i < n; ++i) {
			var r = 0, x = i;
			for (b = 0; b < bits; ++b) { r = ( r << 1 ) | ( x & 1 ); x >>= 1; }
			rev[ i ] = r;
		}
		var cs = new Float64Array ( n >> 1 ), sn = new Float64Array ( n >> 1 );
		for (i = 0; i < ( n >> 1 ); ++i) { cs[ i ] = Math.cos ( 2 * Math.PI * i / n ); sn[ i ] = Math.sin ( 2 * Math.PI * i / n ); }
		return ( fft_cache[ n ] = function ( re, im ) {
			var i2, j, t;
			for (i2 = 0; i2 < n; ++i2) {
				j = rev[ i2 ];
				if (j > i2) { t = re[ i2 ]; re[ i2 ] = re[ j ]; re[ j ] = t; t = im[ i2 ]; im[ i2 ] = im[ j ]; im[ j ] = t; }
			}
			for (var size = 2; size <= n; size <<= 1) {
				var half = size >> 1, step = n / size;
				for (var st = 0; st < n; st += size) {
					for (var m = 0, tw = 0; m < half; ++m, tw += step) {
						var wr = cs[ tw ], wi = -sn[ tw ];
						var a = st + m, c = a + half;
						var xr = re[ c ] * wr - im[ c ] * wi, xi = re[ c ] * wi + im[ c ] * wr;
						re[ c ] = re[ a ] - xr; im[ c ] = im[ a ] - xi;
						re[ a ] += xr; im[ a ] += xi;
					}
				}
			}
		});
	}

	/* 以分段（每段約 12 ms）計算頻譜圖。回傳 { cancel, promise }
	 * 結果：{ cols, nb, df, hop(秒), db: Float32Array(cols*nb)（第 c 欄第 k 個頻帶 = db[c*nb+k]）, max } */
	function computeSpec ( mono, sr, mode, onprog ) {
		var cancelled = false;
		var promise = new Promise ( function ( resolve, reject ) {
			var wl = Math.max ( 16, Math.round ( BAND_SEC[ mode ] * sr ) );
			var nfft = 1; while (nfft < wl * 2 || nfft < sr / 25) nfft <<= 1;
			var df = sr / nfft;
			var nb = Math.max ( 2, Math.min ( nfft >> 1, Math.floor ( FMAX_FULL / df ) + 1 ) );
			var hopSec = Math.max ( HOP_MIN, mono.length / sr / MAX_COLS );
			var hop = Math.max ( 1, Math.round ( hopSec * sr ) );
			var cols = Math.max ( 1, Math.floor ( mono.length / hop ) );
			var data = new Float32Array ( cols * nb );

			/* 預強調（一階差分，6 dB/oct），讓高頻較容易看見 */
			var pre = new Float32Array ( mono.length );
			for (var i = 1; i < mono.length; ++i) pre[ i ] = mono[ i ] - 0.97 * mono[ i - 1 ];
			pre[ 0 ] = mono[ 0 ];

			var win = new Float64Array ( wl );
			for (var k = 0; k < wl; ++k) win[ k ] = 0.5 - 0.5 * Math.cos ( 2 * Math.PI * ( k + 0.5 ) / wl );

			var fft = getFFT ( nfft );
			var re = new Float64Array ( nfft ), im = new Float64Array ( nfft );
			var max = -1e9, c = 0;

			function step () {
				if (cancelled) return reject ( new Error ( 'cancelled' ) );
				var t0 = Date.now ();
				while (c < cols && Date.now () - t0 < 12) {
					var start = c * hop + ( hop >> 1 ) - ( wl >> 1 );
					re.fill ( 0 ); im.fill ( 0 );
					for (var j = 0; j < wl; ++j) {
						var idx = start + j;
						if (idx >= 0 && idx < pre.length) re[ j ] = pre[ idx ] * win[ j ];
					}
					fft ( re, im );
					var o = c * nb;
					for (var b = 0; b < nb; ++b) {
						var v = 10 * Math.log ( re[ b ] * re[ b ] + im[ b ] * im[ b ] + 1e-12 ) / Math.LN10;
						data[ o + b ] = v;
						if (v > max) max = v;
					}
					++c;
				}
				onprog && onprog ( c / cols );
				if (c < cols) setTimeout ( step, 0 );
				else resolve ({ cols: cols, nb: nb, df: df, hop: hop / sr, db: data, max: max });
			}
			step ();
		});
		return { promise: promise, cancel: function () { cancelled = true; } };
	}

	/* 把 dB 矩陣變成灰階圖（上方 = 高頻）。白 = 靜音、黑 = 最強 */
	function toImage ( spec ) {
		var cols = spec.cols, nb = spec.nb, db = spec.db;
		var img = new ImageData ( cols, nb );
		var px = img.data, floor = spec.max - DB_RANGE;
		for (var c = 0; c < cols; ++c) {
			for (var k = 0; k < nb; ++k) {
				var v = ( db[ c * nb + k ] - floor ) / DB_RANGE;
				v = v < 0 ? 0 : v > 1 ? 1 : v;
				var g = 255 - Math.round ( 245 * Math.pow ( v, 1.25 ) );
				var p = ( ( nb - 1 - k ) * cols + c ) * 4;
				px[ p ] = g; px[ p + 1 ] = g; px[ p + 2 ] = g + ( g < 250 ? 6 : 0 ); px[ p + 3 ] = 255;
			}
		}
		return img;
	}

	/* 選取範圍 → 單聲道 Float32Array */
	function monoOf ( buf, from, len ) {
		var out = new Float32Array ( len ), nch = buf.numberOfChannels, i, ch;
		for (ch = 0; ch < nch; ++ch) {
			var src = buf.getChannelData ( ch );
			for (i = 0; i < len; ++i) out[ i ] += src[ from + i ] / nch;
		}
		return out;
	}

	function wavBlob ( mono, sr ) {
		var n = mono.length, ab = new ArrayBuffer ( 44 + n * 2 ), v = new DataView ( ab ), i;
		function str ( o, s ) { for (var k = 0; k < s.length; ++k) v.setUint8 ( o + k, s.charCodeAt ( k ) ); }
		str ( 0, 'RIFF' ); v.setUint32 ( 4, 36 + n * 2, true ); str ( 8, 'WAVE' ); str ( 12, 'fmt ' );
		v.setUint32 ( 16, 16, true ); v.setUint16 ( 20, 1, true ); v.setUint16 ( 22, 1, true );
		v.setUint32 ( 24, sr, true ); v.setUint32 ( 28, sr * 2, true ); v.setUint16 ( 32, 2, true ); v.setUint16 ( 34, 16, true );
		str ( 36, 'data' ); v.setUint32 ( 40, n * 2, true );
		for (i = 0; i < n; ++i) {
			var s = mono[ i ]; s = s < -1 ? -1 : s > 1 ? 1 : s;
			v.setInt16 ( 44 + i * 2, s < 0 ? s * 32768 : s * 32767, true );
		}
		return new Blob ( [ ab ], { type: 'audio/wav' } );
	}

	/* 音高軸：對數刻度，範圍取有聲幀的 2%～98% 再各放寬一點 */
	function pitchAxis ( track ) {
		var vals = [];
		for (var i = 0; i < track.n; ++i) if (track.f0[ i ] > 0) vals.push ( track.f0[ i ] );
		if (vals.length < 2) return null;
		vals.sort ( function ( a, b ) { return a - b; } );
		var lo = vals[ Math.floor ( vals.length * 0.02 ) ], hi = vals[ Math.min ( vals.length - 1, Math.ceil ( vals.length * 0.98 ) ) ];
		if (hi / lo < 1.25) { var m = Math.sqrt ( hi * lo ); lo = m / 1.14; hi = m * 1.14; }
		return { lo: lo / 1.1, hi: hi * 1.1 };
	}
	var NICE_HZ = [ 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200, 220, 250, 300, 350, 400, 450, 500, 600, 700, 800, 1000 ];

	function niceTimeStep ( span, px ) {
		var steps = [ 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10 ];
		for (var i = 0; i < steps.length; ++i) if (steps[ i ] / span * px >= 70) return steps[ i ];
		return 10;
	}

	/* ------------------------------------------------------------------
	 * 視窗
	 * ------------------------------------------------------------------ */
	/* [修改] 面板外觀改用主程式的主題變數（--bg-* / --fg-* / --ac / --bd…，深色、淺色主題自動跟著換），
	 * 按鈕縮小成 24 px 高、4 px 圓角，和工具列風格一致。頻譜圖畫布本身仍是白底灰階（語音學慣例）。 */
	var CSS =
		'.pk_ph_back{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}' +
		'.pk_ph{background:var(--bg-1,#0e1013);color:var(--fg-0,#e8edf0);border:1px solid var(--bd,rgba(255,255,255,.07));border-radius:8px;width:min(1120px,96vw);max-height:96vh;overflow:auto;padding:10px 14px 8px;box-sizing:border-box;font:13px/1.4 var(--ff,system-ui),\"Noto Sans TC\",sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.45)}' +
		'.pk_ph_hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}' +
		'.pk_ph_ttl{font-size:14px;font-weight:600}.pk_ph_rngs{font-weight:400;color:var(--fg-2,#6a7380);font-size:12px;font-variant-numeric:tabular-nums}' +
		'.pk_ph_dur{color:var(--fg-2,#6a7380);font-size:12px;margin-right:4px;font-variant-numeric:tabular-nums}' +
		'.pk_ph_x{width:24px;height:24px;padding:0;border-radius:4px;border:1px solid transparent;background:none;color:var(--fg-1,#9aa3ad);font-size:13px;line-height:1;cursor:pointer;transition:background .15s,color .15s}' +
		'.pk_ph_x:hover{background:var(--bg-3,#1c2026);color:var(--fg-0,#e8edf0)}' +
		'.pk_ph_bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px}' +
		'.pk_ph_g{display:inline-flex;align-items:center;gap:3px}' +
		'.pk_ph_sep{width:1px;height:14px;background:var(--bd,rgba(255,255,255,.07));margin:0 2px}' +
		'.pk_ph_zm{margin-left:auto}' +
		'.pk_ph button.pk_ph_b{height:24px;padding:0 10px;border:1px solid var(--bd,rgba(255,255,255,.07));border-radius:4px;background:var(--bg-3,#1c2026);color:var(--fg-0,#e8edf0);font:12px/22px var(--ff,system-ui),\"Noto Sans TC\",sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}' +
		'.pk_ph button.pk_ph_b:hover:not(:disabled){background:var(--bg-4,#262b32);border-color:var(--bd-h,rgba(90,242,255,.4))}' +
		'.pk_ph button.pk_ph_b:focus-visible,.pk_ph_x:focus-visible{outline:2px solid var(--ac,#5af2ff);outline-offset:1px}' +
		'.pk_ph button.pk_ph_b:disabled{opacity:.35;cursor:default}' +
		'.pk_ph button.pk_ph_b.on{background:var(--ac-soft,rgba(90,242,255,.12));border-color:var(--bd-h,rgba(90,242,255,.4));color:var(--ac,#5af2ff)}' +
		'.pk_ph button.pk_ph_b.pc.on{background:rgba(255,51,85,.14);border-color:rgba(255,51,85,.45);color:var(--rec,#ff3355)}' +
		'.pk_ph button.pk_ph_b.sq{padding:0;width:24px;display:inline-flex;align-items:center;justify-content:center}' +
		'.pk_ph button.pk_ph_b svg{display:block}' +
		'.pk_ph_rate{min-width:26px;text-align:center;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--fg-1,#9aa3ad)}' +
		'.pk_ph_cv{width:100%;height:min(52vh,400px);min-height:220px;display:block;border:0;border-radius:4px;touch-action:none;cursor:crosshair;background:#fff}' +
		/* [新增] 已放大（可左右拖曳平移）時游標改成手型，拖曳中為抓取手型；完整範圍時不能拖，維持十字（點一下＝從該處播放） */
		'.pk_ph_cv.pan{cursor:grab}.pk_ph_cv.pan.gb{cursor:grabbing}' +
		/* [新增] 窄版面精簡：面板內容寬度 ≤ 600px 時，按鈕改用短標籤（播放只剩圖示、0–5000 Hz→5k、寬頻→寬…），並隱藏分隔線，讓工具列盡量擠在一行 */
		'.pk_ph{container-type:inline-size}.pk_ph_b .s{display:none}' +
		'@container (max-width:600px){.pk_ph_b .l{display:none}.pk_ph_b .s{display:inline}.pk_ph_sep{display:none}.pk_ph_bar{gap:5px}.pk_ph button.pk_ph_b{padding:0 8px}}' +
		'.pk_ph_ft{color:var(--fg-2,#6a7380);font-size:12px;margin-top:4px;display:flex;justify-content:flex-end;gap:12px}' +
		'.pk_ph_rd{color:var(--fg-1,#9aa3ad);font:11px/16px var(--ff-mono,ui-monospace,Menlo,Consolas,monospace);font-variant-numeric:tabular-nums;min-height:16px}' +
		'.pk_ph_st{color:var(--ac,#5af2ff);font-size:12px}' +
		/* [新增] 停靠：遮罩變成貼在工具列下方的側邊欄（沒有遮罩，主畫面可操作）；主畫面其他區塊用 margin 讓出同樣寬度 */
		'.pk_ph{position:relative}' +
		'.pk_ph_hd{flex-wrap:wrap;cursor:move;user-select:none;-webkit-user-select:none;touch-action:none}.pk_ph_hr{display:flex;align-items:center;gap:2px}' +
		'.pk_ph button.pk_ph_dk{width:24px;height:24px;padding:0;border:0;border-radius:4px;background:none;color:var(--ac,#5af2ff);line-height:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
		'.pk_ph button.pk_ph_dk:hover,.pk_ph button.pk_ph_dk:focus-visible{background:var(--ac-soft,rgba(90,242,255,.12));outline:0}' +
		'.pk_ph_back.pk_ph_docked{inset:auto;bottom:0;background:none;display:block;z-index:12;padding:0;pointer-events:none}' +
		'.pk_ph_back.pk_ph_dkl{left:0;right:auto}.pk_ph_back.pk_ph_dkr{right:0;left:auto}' +
		'.pk_ph_docked .pk_ph{pointer-events:auto;width:100%;height:100%;max-height:none;border-radius:0;box-shadow:none;display:flex;flex-direction:column;overflow:auto;border:solid var(--bd,rgba(255,255,255,.07));border-width:0 0 0 1px}' +
		'.pk_ph_docked.pk_ph_dkl .pk_ph{border-width:0 1px 0 0}' +
		'.pk_ph_docked .pk_ph>*{flex:none}' +
		'.pk_ph_docked .pk_ph_cv{flex:1 1 0;height:0;min-height:180px}' +
		'.pk_ph_sp{display:none;position:absolute;top:0;bottom:0;width:6px;z-index:6;cursor:ew-resize;touch-action:none;pointer-events:auto}.pk_ph_sp:hover,.pk_ph_sp.on{background:var(--ac,#5af2ff);opacity:.55}' +
		'.pk_ph_dkr .pk_ph_sp{display:block;left:0}.pk_ph_dkl .pk_ph_sp{display:block;right:0}' +
		'.pk_ph_drop{position:fixed;z-index:100001;display:none;pointer-events:none;box-sizing:border-box;background:rgba(90,242,255,.14);border:2px dashed var(--ac,#5af2ff)}' +
		'body.pk_phd_l #app>:not(.pk_hdr):not(.pk_tbc):not(.pk_ttip){margin-left:var(--pk_phw)}' +
		'body.pk_phd_r #app>:not(.pk_hdr):not(.pk_tbc):not(.pk_ttip){margin-right:var(--pk_phw)}' +
		'body.pk_phd_l #app>.pk_dck,body.pk_phd_r #app>.pk_dck{width:auto}';

	function attach ( app ) {
		if (!app || app._phAttached) return ;
		app._phAttached = true;

		var style = d.createElement ( 'style' );
		style.textContent = CSS;
		d.head.appendChild ( style );

		var open = null, booting = false;

		function wave () { return app.engine && app.engine.wavesurfer; }
		function isMulti () { var m = app.multitrack; return !!( m && m.IsOn && m.IsOn () ); }
		function say ( msg ) { if (!booting) w.OneUp && w.OneUp ( msg, 1800 ); }      /* [修改] 還原開啟時不彈提示 */

		app.listenFor ( 'RequestActionPhoneticView', function () {
			if (open) return ;
			var ws = wave ();
			if (isMulti ()) return say ( tf ( 'ph.single_only', '語音頻譜分析目前僅支援單軌編輯', 'Phonetic view supports single-track editing only' ) );
			if (!ws || !ws.backend || !ws.backend.buffer) return say ( tf ( 'uifx.load_first', '請先載入音訊', 'Load audio first' ) );

			var buf = ws.backend.buffer, sr = buf.sampleRate;
			var region = ws.regions && ws.regions.list && ws.regions.list[ 0 ];
			var selStart = region ? region.start : 0;
			var selDur = region ? region.end - region.start : buf.duration;
			if (!( selDur > 0.02 )) return say ( tf ( 'tp.too_short', '選取範圍太短', 'Selection too short' ) );
			if (selDur > MAX_SEC) return say ( tf ( 'ph.too_long', '請先選取 20 秒以內的範圍', 'Select a range of 20 seconds or less first' ) );
			if (app.ui && app.ui.InteractionHandler && !app.ui.InteractionHandler.checkAndSet ( NAME )) return ;

			try { app.fireEvent ( 'RequestPause' ); } catch (e) {}

			var from = Math.max ( 0, Math.round ( selStart * sr ) );
			var len = Math.min ( buf.length - from, Math.round ( selDur * sr ) );
			var mono = monoOf ( buf, from, len );
			var dur = len / sr;
			open = makeDialog ( app, buf, mono, sr, dur, selStart, function () { open = null; try { w.localStorage.removeItem ( OPEN_KEY ); } catch (e) {} } );      /* [修改] 關閉時一併清掉記號 */
			try { w.localStorage.setItem ( OPEN_KEY, '1' ); } catch (e) {}      /* [新增] 記住「面板開著」 */
		});

		/* [新增] 重新整理後還原面板（做法同「聲調轉換」）：頁面剛開起 20 秒內，第一次載入完音訊（自動還原上次音訊）時，
		 * 若上次離開時面板是開著的就重新開啟（等選取範圍還原完再開）。使用者按 ✕／Esc 關掉就不再還原；多軌模式不還原 */
		var bootAt = Date.now (), booted = false;
		function bootOpen () {
			if (booted) return ;
			booted = true;
			var on = false;
			try { on = w.localStorage.getItem ( OPEN_KEY ) === '1'; } catch (e) {}
			if (!on || open || Date.now () - bootAt > 20000) return ;
			w.setTimeout ( function () {
				if (open || isMulti ()) return ;
				booting = true;
				try { app.fireEvent ( 'RequestActionPhoneticView' ); } catch (e) { console.error ( e ); }
				booting = false;
			}, 500 );
		}
		app.listenFor ( 'DidLoadFile', bootOpen );

		/* [新增] 重新選取範圍 → 自動重新分析。
		 * 拖曳選取邊界時 DidCreateRegion 會連續觸發，所以等停手 350 ms 才處理；
		 * 範圍沒變就略過；超過 20 秒提示一次並保留目前的分析結果；清除選取（沒有範圍）也保留目前結果。 */
		var reselTimer = 0, warnKey = '';
		function reselect () {
			if (!open || !open.reload || isMulti ()) return ;
			var ws = wave ();
			if (!ws || !ws.backend || !ws.backend.buffer) return ;
			var region = ws.regions && ws.regions.list && ws.regions.list[ 0 ];
			if (!region) return ;
			var buf = ws.backend.buffer, sr = buf.sampleRate;
			var selStart = region.start, selDur = region.end - region.start;
			if (!( selDur > 0.02 )) return ;
			if (selDur > MAX_SEC) {
				var key = selStart.toFixed ( 3 ) + '-' + selDur.toFixed ( 3 );
				if (key !== warnKey) { warnKey = key; say ( tf ( 'ph.too_long', '請先選取 20 秒以內的範圍', 'Select a range of 20 seconds or less first' ) ); }
				return ;
			}
			warnKey = '';
			var cur = open.range ();
			if (Math.abs ( cur.start - selStart ) < 0.0005 && Math.abs ( cur.dur - selDur ) < 0.0005) return ;      /* 範圍沒變 */
			var from = Math.max ( 0, Math.round ( selStart * sr ) );
			var len = Math.min ( buf.length - from, Math.round ( selDur * sr ) );
			if (len < 1) return ;
			open.reload ( monoOf ( buf, from, len ), sr, len / sr, selStart );
		}
		app.listenFor ( 'DidCreateRegion', function () {
			if (!open) return ;
			w.clearTimeout ( reselTimer );
			reselTimer = w.setTimeout ( function () { reselTimer = 0; reselect (); }, 350 );
		});
	}

	function makeDialog ( app, srcBuf, mono, sr, dur, selStart, onclose ) {
		var S = { band: 'narrow', fmax: 5000, pitch: true, rate: 3 };     /* rate = RATES 的索引 */
		var specs = {};            /* mode → { spec, canvas } */
		var curJob = null, track = null, paxis = null, status = '';
		var view = { t0: 0, t1: dur };
		var playhead = -1, hoverX = -1, hoverY = -1, raf = 0, closed = false, jobMode = '';
		var gen = 0;      /* [新增] 分析世代：重新選取後，舊範圍還沒算完的結果一律丟棄 */

		/* ---------- DOM ---------- */
		var back = d.createElement ( 'div' );
		back.className = 'pk_ph_back';
		function fmt ( s ) { var m = ( s / 60 ) >> 0; return ( m ? m + ':' : '' ) + ( m && s - m * 60 < 10 ? '0' : '' ) + ( s - m * 60 ).toFixed ( 2 ); }
		function LS ( l, sh ) { return '<span class="l">' + l + '</span><span class="s">' + sh + '</span>'; }
		back.innerHTML =
			'<div class="pk_ph" role="dialog" aria-modal="true">' +
				'<div class="pk_ph_hd" data-k="hd"><div class="pk_ph_ttl">' + tf ( 'ph.title', '語音頻譜分析', 'Phonetic view' ) + ' <span data-k="rng" class="pk_ph_rngs">' + fmt ( selStart ) + ' – ' + fmt ( selStart + dur ) + '</span></div>' +
					'<div class="pk_ph_hr"><span class="pk_ph_dur" data-k="dur">' + dur.toFixed ( 2 ) + ' ' + tf ( 'ph.sec', '秒', 's' ) + '</span><button type="button" class="pk_ph_dk" data-k="dk"></button><button class="pk_ph_x" data-k="close" aria-label="Close">&#10005;</button></div></div>' +
				'<div class="pk_ph_bar">' +
					'<button class="pk_ph_b" data-k="play"></button>' +
					'<span class="pk_ph_g"><button class="pk_ph_b sq" data-k="slower" aria-label="Slower">&minus;</button><span class="pk_ph_rate" data-k="rate">1&times;</span><button class="pk_ph_b sq" data-k="faster" aria-label="Faster">+</button></span>' +
					'<span class="pk_ph_sep"></span>' +
					'<span class="pk_ph_g"><button class="pk_ph_b" data-k="f5000" title="0&ndash;5000 Hz">' + LS ( '0&ndash;5000 Hz', '5k' ) + '</button><button class="pk_ph_b" data-k="f2500" title="0&ndash;2500 Hz">' + LS ( '0&ndash;2500 Hz', '2.5k' ) + '</button></span>' +
					'<span class="pk_ph_sep"></span>' +
					'<span class="pk_ph_g"><button class="pk_ph_b" data-k="wide" title="' + tf ( 'ph.wide', '寬頻', 'Wideband' ) + '">' + LS ( tf ( 'ph.wide', '寬頻', 'Wideband' ), tf ( 'ph.wide_s', '寬', 'W' ) ) + '</button><button class="pk_ph_b" data-k="narrow" title="' + tf ( 'ph.narrow', '窄頻', 'Narrowband' ) + '">' + LS ( tf ( 'ph.narrow', '窄頻', 'Narrowband' ), tf ( 'ph.narrow_s', '窄', 'N' ) ) + '</button></span>' +
					'<span class="pk_ph_sep"></span>' +
					'<button class="pk_ph_b pc" data-k="pitch" title="' + tf ( 'ph.pitch', '音高線', 'Pitch' ) + '">' + LS ( tf ( 'ph.pitch', '音高線', 'Pitch' ), tf ( 'ph.pitch_s', '音高', 'Pitch' ) ) + '</button>' +
					'<span class="pk_ph_st" data-k="status"></span>' +
					/* [新增] 縮放按鈕（靠右）：縮小、放大、重設（回到完整範圍） */
					'<span class="pk_ph_g pk_ph_zm">' +
						'<button class="pk_ph_b sq" data-k="zout" title="' + tf ( 'ph.zoom_out', '縮小', 'Zoom out' ) + '" aria-label="' + tf ( 'ph.zoom_out', '縮小', 'Zoom out' ) + '"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4 6h4M9.3 9.3L12.5 12.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button>' +
						'<button class="pk_ph_b sq" data-k="zin" title="' + tf ( 'ph.zoom_in', '放大', 'Zoom in' ) + '" aria-label="' + tf ( 'ph.zoom_in', '放大', 'Zoom in' ) + '"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4 6h4M6 4v4M9.3 9.3L12.5 12.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button>' +
						'<button class="pk_ph_b sq" data-k="zreset" title="' + tf ( 'ph.zoom_reset', '重設縮放（顯示全部）', 'Reset zoom (show all)' ) + '" aria-label="' + tf ( 'ph.zoom_reset', '重設縮放（顯示全部）', 'Reset zoom (show all)' ) + '"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 1.8v3.6h3.6M2.5 8.4a5 5 0 1 0 1.2-4.3L2 5.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
					'</span>' +
				'</div>' +
				'<canvas class="pk_ph_cv" data-k="cv"></canvas>' +
				/* [修改] 底部說明文字已移除，只留游標處的讀值 */
				'<div class="pk_ph_ft"><span class="pk_ph_rd" data-k="readout"></span></div>' +
			'</div>';
		d.body.appendChild ( back );

		var el = {};
		[].forEach.call ( back.querySelectorAll ( '[data-k]' ), function ( n ) { el[ n.getAttribute ( 'data-k' ) ] = n; } );
		var cv = el.cv, ctx = cv.getContext ( '2d' );
		var pk = back.firstChild;
		var held = true;                 /* [新增] 是否握著 InteractionHandler 鎖（開啟前已由 attach 取得；停靠時放掉） */

		/* ---------- 播放（用 <audio>，倍速時音高不變） ---------- */
		var url = URL.createObjectURL ( wavBlob ( mono, sr ) );
		var au = new Audio ( url );
		au.preload = 'auto';
		au.preservesPitch = true; au.webkitPreservesPitch = true; au.mozPreservesPitch = true;
		function playing () { return !au.paused && !au.ended; }
		function setPlayLabel () {
			var pl = playing (), t = pl ? tf ( 'ph.pause', '暫停', 'Pause' ) : tf ( 'ph.play', '播放', 'Play' ), ic = pl ? '&#10074;&#10074;' : '&#9654;';
			el.play.innerHTML = ic + '<span class="l"> ' + t + '</span>';	/* 窄版面只留圖示 */
			el.play.title = t; el.play.setAttribute ( 'aria-label', t );
		}
		function tick () {
			raf = 0;
			if (closed) return ;
			playhead = au.currentTime;
			draw ();
			if (playing ()) raf = w.requestAnimationFrame ( tick );
		}
		function playFrom ( t ) {
			try { au.currentTime = Math.max ( 0, Math.min ( dur - 0.001, t ) ); } catch (e) {}
			au.playbackRate = RATES[ S.rate ];
			var p = au.play ();
			p && p.catch && p.catch ( function () {} );
		}
		au.addEventListener ( 'play', function () { setPlayLabel (); raf || ( raf = w.requestAnimationFrame ( tick ) ); } );
		au.addEventListener ( 'pause', function () { setPlayLabel (); playhead = au.currentTime; draw (); } );
		au.addEventListener ( 'ended', function () { setPlayLabel (); draw (); } );

		/* ---------- 分析 ---------- */
		function startSpec ( mode ) {
			if (specs[ mode ] || ( curJob && jobMode === mode )) return ;
			if (curJob) curJob.cancel ();
			jobMode = mode;
			var label = tf ( 'ph.analysing', '分析中', 'Analysing' );
			el.status.textContent = label + ' 0%';
			curJob = computeSpec ( mono, sr, mode, function ( p ) { if (!closed && jobMode === mode) el.status.textContent = label + ' ' + Math.round ( p * 100 ) + '%'; } );
			var job = curJob, g = gen;      /* [修改] 記下世代 */
			job.promise.then ( function ( spec ) {
				if (closed || g !== gen) return ;      /* [修改] 範圍已換掉就丟棄 */
				var c = d.createElement ( 'canvas' );
				c.width = spec.cols; c.height = spec.nb;
				c.getContext ( '2d' ).putImageData ( toImage ( spec ), 0, 0 );
				specs[ mode ] = { spec: spec, canvas: c };
				curJob = null; jobMode = '';
				el.status.textContent = '';
				draw ();
			}, function () {} );
		}

		function startPitch () {
			var F0 = w.PKF0;
			if (!F0 || !F0.trackBuffer) { status = tf ( 'ph.no_f0', '找不到音高追蹤模組', 'Pitch tracker not loaded' ); return ; }
			var ab = null;
			try { ab = new w.AudioBuffer ({ numberOfChannels: 1, length: mono.length, sampleRate: sr }); } catch (e) {}
			if (!ab) {
				try { ab = w.PKAudioEditor.engine.wavesurfer.backend.ac.createBuffer ( 1, mono.length, sr ); } catch (e2) {}
			}
			if (!ab) return ;
			ab.copyToChannel ( mono, 0 );
			var g = gen;      /* [新增] */
			F0.trackBuffer ( ab ).then ( function ( tr ) {
				if (closed || g !== gen) return ;      /* [修改] 範圍已換掉就丟棄 */
				track = tr; paxis = pitchAxis ( tr );
				draw ();
			}, function () {} );
		}

		/* ---------- 繪製 ---------- */
		var M = { l: 54, t: 10, b: 30 };
		function plot () {
			var W = cv.clientWidth, H = cv.clientHeight;
			return { W: W, H: H, l: M.l, t: M.t, r: W - ( paxis ? 62 : 14 ), b: H - M.b };
		}
		function sizeCanvas () {
			var r = Math.min ( w.devicePixelRatio || 1, 2 );
			var pw = Math.round ( cv.clientWidth * r ), ph = Math.round ( cv.clientHeight * r );
			if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
			ctx.setTransform ( r, 0, 0, r, 0, 0 );
		}
		function xOf ( t, P ) { return P.l + ( t - view.t0 ) / ( view.t1 - view.t0 ) * ( P.r - P.l ); }
		function tOf ( x, P ) { return view.t0 + ( x - P.l ) / ( P.r - P.l ) * ( view.t1 - view.t0 ); }
		function yPitch ( hz, P ) { return P.b - Math.log ( hz / paxis.lo ) / Math.log ( paxis.hi / paxis.lo ) * ( P.b - P.t ); }

		function draw () {
			if (closed) return ;
			sizeCanvas ();
			var P = plot ();
			ctx.fillStyle = '#fff';
			ctx.fillRect ( 0, 0, P.W, P.H );
			ctx.font = '12px system-ui,sans-serif';

			var item = specs[ S.band ];
			ctx.save ();
			ctx.beginPath (); ctx.rect ( P.l, P.t, P.r - P.l, P.b - P.t ); ctx.clip ();
			if (item) {
				var sp = item.spec;
				var nbView = Math.max ( 2, Math.min ( sp.nb, Math.round ( S.fmax / sp.df ) ) );
				var sx = view.t0 / sp.hop, sw = ( view.t1 - view.t0 ) / sp.hop;
				ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
				/* 來源超出範圍的部分（時間軸邊緣）以白底留白 */
				var cx0 = Math.max ( 0, sx ), cx1 = Math.min ( sp.cols, sx + sw );
				if (cx1 > cx0) {
					var dx0 = P.l + ( cx0 - sx ) / sw * ( P.r - P.l ), dx1 = P.l + ( cx1 - sx ) / sw * ( P.r - P.l );
					ctx.drawImage ( item.canvas, cx0, sp.nb - nbView, cx1 - cx0, nbView, dx0, P.t, dx1 - dx0, P.b - P.t );
				}
			}

			/* 頻率格線（虛線） */
			ctx.restore ();
			ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1; ctx.setLineDash ( [ 3, 3 ] );
			ctx.fillStyle = '#555'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
			var fstep = S.fmax > 3000 ? 1000 : 500;
			for (var f = 0; f <= S.fmax + 1; f += fstep) {
				var y = Math.round ( P.b - f / S.fmax * ( P.b - P.t ) ) + 0.5;
				if (f > 0 && f < S.fmax) { ctx.beginPath (); ctx.moveTo ( P.l, y ); ctx.lineTo ( P.r, y ); ctx.stroke (); }
				var lab = f >= 1000 ? ( f / 1000 ) + 'k' : String ( f );
				if (f === S.fmax) lab += ' Hz';
				ctx.fillText ( lab, P.l - 6, Math.max ( P.t + 6, Math.min ( P.b, y ) ) );
			}
			ctx.setLineDash ( [] );

			/* 外框 */
			ctx.strokeStyle = '#bbb';
			ctx.strokeRect ( P.l + 0.5, P.t + 0.5, P.r - P.l, P.b - P.t );

			/* 時間軸 */
			var span = view.t1 - view.t0, ts = niceTimeStep ( span, P.r - P.l );
			var dec = ts >= 1 ? 0 : ts >= 0.1 ? 1 : ts >= 0.01 ? 2 : 3;
			ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#555';
			for (var t = Math.ceil ( view.t0 / ts ) * ts; t <= view.t1 + 1e-9; t += ts) {
				var x = Math.round ( xOf ( t, P ) ) + 0.5;
				ctx.strokeStyle = '#bbb';
				ctx.beginPath (); ctx.moveTo ( x, P.b ); ctx.lineTo ( x, P.b + 4 ); ctx.stroke ();
				ctx.fillText ( t.toFixed ( dec ), x, P.b + 7 );
			}

			/* 音高線 */
			if (track && paxis) {
				if (S.pitch) {
				ctx.save ();
				ctx.beginPath (); ctx.rect ( P.l, P.t, P.r - P.l, P.b - P.t ); ctx.clip ();
				ctx.strokeStyle = '#d93025'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
				var pen = false, i0 = Math.max ( 0, Math.floor ( view.t0 * track.rate ) - 1 ), i1 = Math.min ( track.n - 1, Math.ceil ( view.t1 * track.rate ) + 1 );
				ctx.beginPath ();
				for (var i = i0; i <= i1; ++i) {
					var hz = track.f0[ i ];
					if (!( hz > 0 )) { pen = false; continue; }
					var px = xOf ( i / track.rate, P ), py = yPitch ( hz, P );
					if (pen) ctx.lineTo ( px, py ); else { ctx.moveTo ( px, py ); pen = true; }
				}
				ctx.stroke ();
				ctx.restore ();
				}	/* 只有「音高線」開啟時才畫線；右側音高軸一律保留 */

				/* 右側音高軸（對數） */
				ctx.fillStyle = '#c5221f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
				var ticks = [], last = 1e9;
				for (var n = NICE_HZ.length - 1; n >= 0; --n) {
					var hv = NICE_HZ[ n ];
					if (hv < paxis.lo * 1.03 || hv > paxis.hi / 1.03) continue;
					var ty = yPitch ( hv, P );
					if (Math.abs ( ty - last ) < 34) continue;
					ticks.push ( [ hv, ty ] ); last = ty;
				}
				for (var q = 0; q < ticks.length; ++q) {
					ctx.fillText ( ticks[ q ][ 0 ] + ( q === 0 ? ' Hz' : '' ), P.r + 8, ticks[ q ][ 1 ] );
				}
			}

			/* 播放位置 */
			if (playhead >= view.t0 && playhead <= view.t1 && ( playing () || playhead > 0 )) {
				var hx = Math.round ( xOf ( playhead, P ) ) + 0.5;
				ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 1.5;
				ctx.beginPath (); ctx.moveTo ( hx, P.t ); ctx.lineTo ( hx, P.b ); ctx.stroke ();
			}

			/* 游標處的讀值 */
			if (hoverX >= P.l && hoverX <= P.r && hoverY >= P.t && hoverY <= P.b) {
				var ht = tOf ( hoverX, P ), hf = ( P.b - hoverY ) / ( P.b - P.t ) * S.fmax;
				var txt = ht.toFixed ( 3 ) + ' s   ' + Math.round ( hf ) + ' Hz';
				if (track && S.pitch) {
					var j = Math.round ( ht * track.rate );
					if (j >= 0 && j < track.n && track.f0[ j ] > 0) txt += '   F0 ' + track.f0[ j ].toFixed ( 1 ) + ' Hz';
				}
				el.readout.textContent = txt;
			} else el.readout.textContent = '';
			syncZoom ();      /* [新增] 依目前縮放狀態啟用／停用按鈕 */
		}

		/* [新增] 縮放按鈕：已是完整範圍時「縮小」「重設」停用；已放到最大時「放大」停用 */
		var zstate = -1;
		function syncZoom () {
			var span = view.t1 - view.t0, full = span >= dur - 1e-6, mn = span <= Math.min ( 0.1, dur ) + 1e-6;
			var k = ( full ? 1 : 0 ) + ( mn ? 2 : 0 );
			if (k === zstate) return ;
			zstate = k;
			cv.classList.toggle ( 'pan', !full );
			el.zout.disabled = full; el.zreset.disabled = full; el.zin.disabled = mn;
		}

		/* ---------- 工具列 ---------- */
		function sync () {
			el.f5000.classList.toggle ( 'on', S.fmax === 5000 );
			el.f2500.classList.toggle ( 'on', S.fmax === 2500 );
			el.wide.classList.toggle ( 'on', S.band === 'wide' );
			el.narrow.classList.toggle ( 'on', S.band === 'narrow' );
			el.pitch.classList.toggle ( 'on', S.pitch );
			el.rate.textContent = RATES[ S.rate ] + '\u00d7';
			el.slower.disabled = S.rate === 0; el.faster.disabled = S.rate === RATES.length - 1;
			setPlayLabel ();
		}
		function setBand ( b ) { S.band = b; startSpec ( b ); sync (); draw (); }
		function setRate ( i ) { S.rate = Math.max ( 0, Math.min ( RATES.length - 1, i ) ); au.playbackRate = RATES[ S.rate ]; sync (); }
		/* [新增] 換成新的選取範圍並重新分析（頻譜圖、音高線、播放音訊、標題與秒數全部更新） */
		function reload ( newMono, newSr, newDur, newStart ) {
			if (closed) return ;
			++gen;
			if (curJob) { curJob.cancel (); curJob = null; jobMode = ''; }
			try { au.pause (); } catch (e) {}
			mono = newMono; sr = newSr; dur = newDur; selStart = newStart;
			specs = {}; track = null; paxis = null;
			view = { t0: 0, t1: dur }; playhead = -1;
			var oldUrl = url;
			url = URL.createObjectURL ( wavBlob ( mono, sr ) );
			au.src = url;
			try { URL.revokeObjectURL ( oldUrl ); } catch (e) {}
			el.rng.textContent = fmt ( selStart ) + ' \u2013 ' + fmt ( selStart + dur );
			el.dur.textContent = dur.toFixed ( 2 ) + ' ' + tf ( 'ph.sec', '秒', 's' );
			sync ();
			startSpec ( S.band );
			startPitch ();
			draw ();
		}

		function close () {
			if (closed) return ;
			closed = true;
			if (curJob) curJob.cancel ();
			try { au.pause (); } catch (e) {}
			au.removeAttribute ( 'src' ); URL.revokeObjectURL ( url );
			raf && w.cancelAnimationFrame ( raf );
			w.removeEventListener ( 'keydown', onKey, true );
			w.removeEventListener ( 'resize', draw );
			dockCleanup ();      /* [新增] 拿掉主畫面讓出的寬度、監聽與提示框 */
			back.parentNode && back.parentNode.removeChild ( back );
			/* [修改] 只有還握著鎖時才放（停靠中已放掉，不能再 forceUnset，否則會誤彈別人的鎖） */
			if (held) { held = false; try { app.ui.InteractionHandler.forceUnset ( NAME ); } catch (e) {} }
			onclose && onclose ();
		}

		el.close.onclick = close;
		back.addEventListener ( 'mousedown', function ( e ) { if (e.target === back) close (); } );
		el.play.onclick = function () {
			if (playing ()) au.pause ();
			else playFrom ( au.ended || playhead < 0 || playhead >= dur - 0.01 ? view.t0 : au.currentTime );
		};
		el.slower.onclick = function () { setRate ( S.rate - 1 ); };
		el.faster.onclick = function () { setRate ( S.rate + 1 ); };
		el.f5000.onclick = function () { S.fmax = 5000; sync (); draw (); };
		el.f2500.onclick = function () { S.fmax = 2500; sync (); draw (); };
		el.wide.onclick = function () { setBand ( 'wide' ); };
		el.narrow.onclick = function () { setBand ( 'narrow' ); };
		el.pitch.onclick = function () { S.pitch = !S.pitch; sync (); draw (); };

		/* ---------- [新增] 停靠（dock）----------
		 * 停靠時面板貼在工具列下方的畫面左／右側，沒有遮罩，主畫面照常操作；其他區塊用 margin 讓出同樣寬度
		 * （body.pk_phd_l / pk_phd_r），再送 RequestResize 讓波形重算。標題列可拖：拖到左右邊緣放開＝停靠，停靠後拖離＝浮動。
		 * 邊緣分隔條可拖曳調寬，雙擊還原。 */
		var applied = 'f', offx = 0, offy = 0, lastTop = -1, lastW = -1, dropEl = null, dkTimer = 0, dkRo = null, drawRaf = 0;

		function lockMain ( on ) {
			var h = app.ui && app.ui.InteractionHandler;
			if (!h) return ;
			if (on) { if (!held && h.checkAndSet ( NAME )) held = true; }
			else if (held) { held = false; if (h.on && h.by === NAME) { h.on = false; h.by = null; } }
		}
		function canDock () { return w.innerWidth > 760; }
		function dockW () { return Math.max ( DW_MIN, Math.min ( dW, w.innerWidth - 480, 760 ) ); }
		function topPx () {
			var tb = d.querySelector ( '#app .pk_tbc' ), r = tb && tb.getBoundingClientRect ();
			return r ? Math.max ( 0, Math.round ( r.bottom ) ) : 0;
		}
		function fireResize () { try { app.fireEvent ( 'RequestResize' ); } catch (e) {} }
		/* 這一側是否已被「標記清單」「聲調轉換」「時間與音高」佔用（兩個面板不能疊在同一側） */
		function sideTaken ( sd ) {
			try {
				var P = w.PKAudioEditor, m = ( P && P._deps && P._deps.mrkpanel ) || ( app._deps && app._deps.mrkpanel );
				if (m && m.isOpen && m.isOpen () && m.side () === sd) return true;
			} catch (e) {}
			var b = d.body.classList;
			return b.contains ( 'pk_tcd_' + sd ) || b.contains ( 'pk_tpd_' + sd );
		}
		function resolveSide () {
			if (dMode === 'f' || !canDock ()) return 'f';
			var other = dMode === 'l' ? 'r' : 'l';
			if (!sideTaken ( dMode )) return dMode;
			return sideTaken ( other ) ? 'f' : other;
		}
		function layoutDock ( force ) {
			if (applied === 'f') return ;
			var t = topPx (), wd = dockW ();
			if (!force && t === lastTop && wd === lastW) return ;
			lastTop = t; lastW = wd;
			back.style.top = t + 'px'; back.style.width = wd + 'px';
			d.documentElement.style.setProperty ( '--pk_phw', wd + 'px' );
		}
		function soonDraw () { if (drawRaf || closed) return ; drawRaf = w.requestAnimationFrame ( function () { drawRaf = 0; if (!closed) draw (); } ); }
		function syncDk ( m ) {
			var nx = DK_NEXT[ m ] || 'f';
			var nm = { f: tf ( 'tc.dk_now_f', '浮動', 'floating' ), l: tf ( 'tc.dk_now_l', '停靠左側', 'docked left' ), r: tf ( 'tc.dk_now_r', '停靠右側', 'docked right' ) };
			var tip = tf ( 'tc.dk_cur', '版面：', 'Layout: ' ) + nm[ m ] + tf ( 'tc.dk_next', '（點一下改成', ' (click for ' ) + nm[ nx ] + tf ( 'tc.dk_end', '）', ')' );
			el.dk.innerHTML = '<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x=".5" y=".5" width="15" height="11" rx="1.5" fill="none" stroke="currentColor"/>' + DK_SVG[ m ] + '</svg>';
			el.dk.title = tip; el.dk.setAttribute ( 'aria-label', tip );
			el.dk.style.display = canDock () ? '' : 'none';
			pk.setAttribute ( 'aria-modal', m === 'f' ? 'true' : 'false' );
		}
		function applyMode () {
			if (closed) return ;
			var m = resolveSide (), prev = applied, b = d.body;
			b.classList.toggle ( 'pk_phd_l', m === 'l' );
			b.classList.toggle ( 'pk_phd_r', m === 'r' );
			back.classList.toggle ( 'pk_ph_docked', m !== 'f' );
			back.classList.toggle ( 'pk_ph_dkl', m === 'l' );
			back.classList.toggle ( 'pk_ph_dkr', m === 'r' );
			applied = m; lastTop = lastW = -1;
			if (m === 'f') {
				back.style.top = back.style.width = '';
				if (prev !== 'f') { offx = offy = 0; pk.style.left = pk.style.top = ''; }
				d.documentElement.style.removeProperty ( '--pk_phw' );
				lockMain ( true );
			}
			else { pk.style.left = pk.style.top = ''; layoutDock ( true ); lockMain ( false ); }
			syncDk ( m );
			if (prev !== m) { fireResize (); soonDraw (); }
		}
		function setMode ( m ) {
			if (m !== 'f' && m !== 'l' && m !== 'r') return ;
			dMode = m;
			try { w.localStorage.setItem ( DK_KEY, m ); } catch (e) {}
			applyMode ();
		}
		function relayout () { if (closed) return ; if (resolveSide () !== applied) applyMode (); else layoutDock (); }
		function showDrop ( z ) {
			if (!dropEl) { dropEl = d.createElement ( 'div' ); dropEl.className = 'pk_ph_drop'; d.body.appendChild ( dropEl ); }
			if (!z) { dropEl.style.display = 'none'; return ; }
			dropEl.style.cssText = 'display:block;top:' + topPx () + 'px;bottom:0;width:' + dockW () + 'px;' + ( z === 'l' ? 'left:0' : 'right:0' );
		}

		el.dk.onclick = function () { setMode ( DK_NEXT[ applied ] || 'f' ); };

		/* 標題列拖曳：浮動時移動視窗（拖到左右邊緣放開＝停靠）；停靠時拖離邊緣＝變回浮動 */
		el.hd.addEventListener ( 'pointerdown', function ( e ) {
			if (( e.button !== undefined && e.button !== 0 ) || ( e.target.closest && e.target.closest ( 'button,select,input,a' ) )) return ;
			e.preventDefault ();
			var sx = e.clientX, sy = e.clientY, started = applied === 'f', ox0 = offx, oy0 = offy, zone = null;
			try { el.hd.setPointerCapture ( e.pointerId ); } catch (er) {}
			function place () {
				pk.style.left = offx + 'px'; pk.style.top = offy + 'px';
				var r = pk.getBoundingClientRect ();          /* 標題列不可拖出畫面 */
				if (r.top < 0) offy -= r.top;
				if (r.top > w.innerHeight - 40) offy -= r.top - ( w.innerHeight - 40 );
				if (r.left > w.innerWidth - 80) offx -= r.left - ( w.innerWidth - 80 );
				if (r.right < 80) offx += 80 - r.right;
				pk.style.left = offx + 'px'; pk.style.top = offy + 'px';
			}
			function begin () {
				setMode ( 'f' );                                /* 同步套用：面板回到置中，offx/offy 歸零 */
				var r = pk.getBoundingClientRect ();
				offx = ( sx - 80 ) - r.left; offy = ( sy - 14 ) - r.top;
				ox0 = offx; oy0 = offy; started = true;
			}
			function move ( ev ) {
				if (!started) {
					if (Math.abs ( ev.clientX - sx ) + Math.abs ( ev.clientY - sy ) < 6) return ;
					begin ();
				}
				offx = ox0 + ( ev.clientX - sx ); offy = oy0 + ( ev.clientY - sy );
				place ();
				zone = canDock () ? ( ev.clientX < EDGE ? 'l' : ev.clientX > w.innerWidth - EDGE ? 'r' : null ) : null;
				showDrop ( zone );
			}
			function up () {
				el.hd.removeEventListener ( 'pointermove', move );
				el.hd.removeEventListener ( 'pointerup', up );
				el.hd.removeEventListener ( 'pointercancel', up );
				try { el.hd.releasePointerCapture ( e.pointerId ); } catch (er) {}
				showDrop ( null );
				if (started && zone) setMode ( zone );
			}
			el.hd.addEventListener ( 'pointermove', move );
			el.hd.addEventListener ( 'pointerup', up );
			el.hd.addEventListener ( 'pointercancel', up );
		});

		/* 側邊分隔條（放在 back 裡，不會被面板的捲動帶走）：拖曳調寬、雙擊還原 */
		var spl = d.createElement ( 'div' );
		spl.className = 'pk_ph_sp';
		spl.title = tf ( 'tc.dk_sp', '拖曳調整寬度，雙擊還原', 'Drag to resize, double-click to reset' );
		back.appendChild ( spl );
		spl.addEventListener ( 'pointerdown', function ( e ) {
			if (e.button !== undefined && e.button !== 0) return ;
			e.preventDefault (); e.stopPropagation ();
			spl.classList.add ( 'on' );
			try { spl.setPointerCapture ( e.pointerId ); } catch (er) {}
			var raf = 0;
			function move ( ev ) {
				dW = Math.round ( applied === 'r' ? w.innerWidth - ev.clientX : ev.clientX );
				dW = Math.max ( DW_MIN, Math.min ( dW, w.innerWidth - 480, 760 ) );
				layoutDock ();
				if (!raf) raf = w.requestAnimationFrame ( function () { raf = 0; fireResize (); } );
			}
			function up () {
				spl.removeEventListener ( 'pointermove', move );
				spl.removeEventListener ( 'pointerup', up );
				spl.removeEventListener ( 'pointercancel', up );
				spl.classList.remove ( 'on' );
				try { spl.releasePointerCapture ( e.pointerId ); } catch (er) {}
				try { w.localStorage.setItem ( DW_KEY, String ( dW ) ); } catch (er) {}
				fireResize ();
			}
			spl.addEventListener ( 'pointermove', move );
			spl.addEventListener ( 'pointerup', up );
			spl.addEventListener ( 'pointercancel', up );
		});
		spl.addEventListener ( 'dblclick', function () {
			dW = DW_DEF;
			try { w.localStorage.removeItem ( DW_KEY ); } catch (er) {}
			layoutDock (); fireResize ();
		});

		/* 面板大小變了（拖曳調寬、換邊、視窗縮放）頻譜圖要跟著重畫 */
		if (w.ResizeObserver) { dkRo = new w.ResizeObserver ( soonDraw ); dkRo.observe ( cv ); }
		w.addEventListener ( 'resize', relayout );
		app.listenFor ( 'RequestResize', relayout );
		dkTimer = w.setInterval ( function () { if (applied !== 'f') layoutDock (); }, 500 );      /* 工具列高度改變時跟著動 */

		function dockCleanup () {
			w.clearInterval ( dkTimer );
			dkRo && dkRo.disconnect ();
			drawRaf && w.cancelAnimationFrame ( drawRaf );
			w.removeEventListener ( 'resize', relayout );
			try { app.stopListeningFor ( 'RequestResize', relayout ); } catch (e) {}
			dropEl && dropEl.parentNode && dropEl.parentNode.removeChild ( dropEl );
			var was = applied !== 'f';
			d.body.classList.remove ( 'pk_phd_l' ); d.body.classList.remove ( 'pk_phd_r' );
			d.documentElement.style.removeProperty ( '--pk_phw' );
			if (was) fireResize ();            /* 主畫面把讓出的寬度拿回來 */
		}

		/* 視窗開著時，鍵盤不要漏給編輯器（避免誤按刪除等快捷鍵）；空白鍵＝播放／暫停，Esc＝關閉 */
		function onKey ( e ) {
			if (applied !== 'f' && !pk.contains ( d.activeElement )) return ;      /* [新增] 停靠時，焦點不在面板內的按鍵交還主畫面（空白鍵播放、快捷鍵照常） */
			if (e.key === 'Escape') { e.preventDefault (); close (); }
			else if (e.key === ' ' || e.keyCode === 32) { e.preventDefault (); if (!e.repeat) el.play.onclick (); }
			e.stopPropagation ();
		}
		w.addEventListener ( 'keydown', onKey, true );
		w.addEventListener ( 'resize', draw );

		/* ---------- 滑鼠／觸控：點擊播放、拖曳平移、Ctrl＋滾輪／雙指縮放 ---------- */
		var ptrs = {}, down = null, pinch0 = null;
		function clampView () {
			var span = Math.max ( Math.min ( 0.1, dur ), Math.min ( dur, view.t1 - view.t0 ) );
			if (view.t0 < 0) view.t0 = 0;
			view.t1 = view.t0 + span;
			if (view.t1 > dur) { view.t1 = dur; view.t0 = Math.max ( 0, dur - span ); }
		}
		function zoomAt ( t, newSpan ) {
			var span = view.t1 - view.t0, f = ( t - view.t0 ) / span;
			newSpan = Math.max ( Math.min ( 0.1, dur ), Math.min ( dur, newSpan ) );
			view.t0 = t - f * newSpan; view.t1 = view.t0 + newSpan;
			clampView (); draw ();
		}
		function pos ( e ) { var r = cv.getBoundingClientRect (); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

		cv.addEventListener ( 'pointerdown', function ( e ) {
			cv.setPointerCapture && cv.setPointerCapture ( e.pointerId );
			var p = pos ( e ); ptrs[ e.pointerId ] = p;
			var ids = Object.keys ( ptrs );
			if (ids.length === 2) {
				var a = ptrs[ ids[ 0 ] ], b = ptrs[ ids[ 1 ] ];
				pinch0 = { dist: Math.abs ( a.x - b.x ) || 1, span: view.t1 - view.t0 };
				down = null;
			} else down = { x: p.x, t0: view.t0, moved: false };
		});
		cv.addEventListener ( 'pointermove', function ( e ) {
			var p = pos ( e );
			if (ptrs[ e.pointerId ]) ptrs[ e.pointerId ] = p;
			var P = plot (), ids = Object.keys ( ptrs );
			if (pinch0 && ids.length === 2) {
				var a = ptrs[ ids[ 0 ] ], b = ptrs[ ids[ 1 ] ];
				zoomAt ( tOf ( ( a.x + b.x ) / 2, P ), pinch0.span * pinch0.dist / ( Math.abs ( a.x - b.x ) || 1 ) );
				return ;
			}
			if (down) {
				if (Math.abs ( p.x - down.x ) > 4) down.moved = true;
				if (down.moved && view.t1 - view.t0 < dur - 1e-6) {
					cv.classList.add ( 'gb' );
					var span = view.t1 - view.t0;
					view.t0 = down.t0 - ( p.x - down.x ) / ( P.r - P.l ) * span; view.t1 = view.t0 + span;
					clampView (); draw ();
					return ;
				}
			}
			hoverX = p.x; hoverY = p.y; draw ();
		});
		function up ( e ) {
			var p = pos ( e ), P = plot ();
			if (down && !down.moved && ptrs[ e.pointerId ] && p.x >= P.l && p.x <= P.r) playFrom ( tOf ( p.x, P ) );
			delete ptrs[ e.pointerId ];
			if (Object.keys ( ptrs ).length < 2) pinch0 = null;
			down = null; cv.classList.remove ( 'gb' );
		}
		/* [新增] 縮放按鈕：以目前顯示範圍的中心縮放；重設＝回到完整範圍 */
		el.zin.onclick = function () { zoomAt ( ( view.t0 + view.t1 ) / 2, ( view.t1 - view.t0 ) * 0.5 ); };
		el.zout.onclick = function () { zoomAt ( ( view.t0 + view.t1 ) / 2, ( view.t1 - view.t0 ) * 2 ); };
		el.zreset.onclick = function () { view.t0 = 0; view.t1 = dur; draw (); };
		cv.addEventListener ( 'pointerup', up );
		cv.addEventListener ( 'pointercancel', function ( e ) { delete ptrs[ e.pointerId ]; pinch0 = null; down = null; cv.classList.remove ( 'gb' ); } );
		cv.addEventListener ( 'pointerleave', function () { hoverX = hoverY = -1; draw (); } );
		cv.addEventListener ( 'wheel', function ( e ) {
			var P = plot (), p = pos ( e );
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault ();
				zoomAt ( tOf ( p.x, P ), ( view.t1 - view.t0 ) * ( e.deltaY > 0 ? 1.25 : 0.8 ) );
			} else if (view.t1 - view.t0 < dur - 1e-6 && ( e.deltaX || e.shiftKey )) {
				e.preventDefault ();
				var span = view.t1 - view.t0, dx = ( e.deltaX || e.deltaY ) / ( P.r - P.l ) * span;
				view.t0 += dx; view.t1 = view.t0 + span; clampView (); draw ();
			}
		}, { passive: false } );

		applyMode ();      /* [新增] 依上次記住的模式開啟（預設浮動，與原本相同） */
		sync ();
		startSpec ( 'wide' );
		startPitch ();
		w.requestAnimationFrame ( draw );
		return { close: close, reload: reload, range: function () { return { start: selStart, dur: dur }; } };      /* [修改] 多回傳 reload、range */
	}

	w.PKPhoneticView = { attach: attach, _core: { computeSpec: computeSpec, toImage: toImage, pitchAxis: pitchAxis } };

})( window, document );
