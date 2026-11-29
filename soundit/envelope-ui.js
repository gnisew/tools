/* --------------------------------------------------------------------------
 * envelope-ui.js — 單軌「波封工具」（Audacity 式音量包絡線編輯）
 *
 * 需要：envelope.js（PKAudioEditor._deps.envelope）
 * 載入：app.js 的 init 內  q.envui = q._deps.envui ? new q._deps.envui ( q ) : null;
 *
 * 用法：
 *   1. [修改] 顯示工具列：「檢視 → 工具列 → 波封工具列」只負責顯示／隱藏（也可在「自訂工具列」按鈕目錄找到「∿」）。
 *      波封工具列和其他面板一樣：可在「調整排列」裡拖曳換位置、拖出工具列區浮動。
 *   2. [修改] 工具列上的按鈕：
 *      [∿ 波封]              本身就是編輯開關（亮起＝編輯中，再按一次停止）；停止編輯後波形恢復正常操作
 *      [刪點]                刪除選取的控制點（編輯中、有選取點時才能按；也可按 Delete 或在點上按右鍵）
 *      [線]                  顯示／隱藏波封線（亮起＝顯示）；停止編輯時才能切換（編輯中一定顯示）；只影響畫面，不影響聲音
 *      [波封｜原音]          播放與匯出，二選一：依曲線改變音量／忽略曲線（曲線資料保留）
 *      [定型]                把波封永久寫進整個音訊（可復原，會先跳確認視窗）；寫入後控制點清除
 *      [清除]                刪除全部控制點（會先跳確認視窗，無法復原）
 *   3. 編輯中：在波形上點一下 = 新增控制點，拖曳調整時間與音量；
 *      右鍵（或選取後按 Delete）刪除；按住 Shift 拖曳 = 只調音量（鎖定時間）；靠近 0 dB 會自動吸附。
 *   4. [修改] 垂直刻度：和波形相同的線性刻度，聲道中線 = 0（無聲）、頂端 = 增益 1.0（0 dB），上下對稱；
 *      控制點的高度 = 波形上看到的振幅比例（時間軸的高度不算在聲道區內）。
 *   5. 波封是「非破壞性」的：控制點只是資料，原始音訊不動。
 *      一般播放（含循環、變速）就會依控制點音量播放，拖曳控制點時即時生效。
 *      匯出時，選「套用波封」就匯出套用後的結果（所聽即所得）；選「原音」則匯出原始音量。
 *      復原／重做會一併還原控制點；剪下、刪除、貼上、插入空白時，控制點跟著位移。
 *   波封點的時間是整個檔案的絕對時間（秒）。
 *
 * 事件：RequestEnvelopeTool（無參數 = 切換編輯；true/false = 指定）→ DidEnvelopeState
 *       [新增] RequestEnvelopeRemap ( at, 刪除長度, 插入長度 )：編輯時由 engine.js 發出，控制點跟著位移
 * 對外：app.envui.get () → { on, use, points }；setPoints ( [{time, val}] )；clear ()；edit ( v )（啟用／停止編輯；toggle 為舊名稱）
 *       [新增] 重新整理後還原用：serialize () → { p:[[時間,增益]…], u:1|0（波封／原音）, l:1|0（顯示線）} 或 null（沒有控制點）；
 *       restore ( rec )（把 serialize 的結果還原回來）；stage ( rec ) + flushStage ()（載入音訊前先預約，載入完成後套用，因為載入會清掉控制點）
 *       [新增] 事件 DidEnvelopeEdit：控制點、顯示線、波封／原音有變動時發出（local.js 據此把波封記到 localStorage）
 *       [新增] use ( bool )、isActive ()、Baked ()（匯出用：套用波封後的 AudioBuffer 副本，不需要則 null）
 * -------------------------------------------------------------------------- */
(function ( w, d, PKAE ) {
	'use strict';

	/* [修改] 原本用 dB 刻度（中線 -48 dB、頂端 +6 dB），但波形是「線性振幅」顯示，兩者不一致：
	 * 控制點拉到波形的 1/3 高度，實際增益卻只有約 -30 dB（極小聲）。改成和波形相同的線性刻度：
	 * 控制點的高度 ＝ 增益 ÷ GAIN_TOP，聲道區頂端 ＝ GAIN_TOP（預設 1.0 = 0 dB = 波形滿刻度）。
	 * 想要能放大，把 GAIN_TOP 改成 2（頂端 = +6 dB，但 0 dB 線會落在半高）。 */
	var GAIN_TOP = 1;
	var SNAP_LIN = 0.04;			/* [修改] 靠近 0 dB（增益 1.0）時吸附（原 SNAP_DB） */
	var RULER_PX = 20;				/* [新增] 時間軸開啟時，wavesurfer 在每個聲道頂端留的高度（與 wavesurfer.js 的 offsetY += 20 相同） */
	var HIT = 9;					/* 點擊判定半徑（CSS px） */
	var GAP = 0.001;				/* 相鄰控制點最小時間差（秒） */

	function tf ( key, zh, en ) {
		var s = w.PKLocale ? w.PKLocale.t ( key ) : key;
		if (s && s !== key) return s;
		var lang = '';
		try { lang = w.PKLocale.getLang (); } catch (e) {}
		return lang === 'en' ? en : zh;
	}

	/* [修改] 波封是工具列系統（ui-toolbar-layout.js）裡的一個面板：可顯示／隱藏、拖曳換位置、浮動 */
	var CSS =
		'.pk_envtb{display:inline-flex;align-items:center;gap:2px;height:24px;box-sizing:border-box;padding:0 2px;float:none;vertical-align:middle;' +
		'color:var(--fg-0,#e8edf0);font:12px/1 var(--ff,sans-serif);white-space:nowrap;user-select:none;-webkit-user-select:none}' +
		'.pk_envtb .pk_env_sep{width:1px;height:14px;margin:0 5px;background:var(--bd,#2a2f36)}' +
		'.pk_envtb .pk_env_st{margin-left:6px;opacity:.8}' +
		/* [修改] 按鈕樣式和工具列其他按鈕一致：無框、透明底、滑過用主題色、亮起用主題強調色 */
		'.pk_env_b{height:22px;min-width:24px;margin:0;padding:0 7px;box-sizing:border-box;border:0;border-radius:var(--r,4px);outline:0;' +
		'background:transparent;color:var(--fg-0,#e8edf0);font:600 12px/22px var(--ff,sans-serif);cursor:pointer;' +
		'transition:background var(--tr,.15s),color var(--tr,.15s),box-shadow var(--tr,.15s)}' +
		'.pk_env_b:not(.pk_act):not(.pk_dis):hover{background:var(--ac-soft,rgba(90,242,255,.12));color:var(--ac,#5af2ff);box-shadow:0 0 0 1px var(--bd-h,#3a414a)}' +
		'.pk_env_b:active{background:var(--bg-0,#111);box-shadow:inset 0 0 10px rgba(0,0,0,.6)}' +
		'.pk_env_b.pk_act{background:var(--ac,#5af2ff);color:var(--ac-ink,#041014);box-shadow:0 0 10px var(--ac-glow,rgba(90,242,255,.35))}' +
		'.pk_env_b.pk_dis{opacity:.35;pointer-events:none}' +
		/* 「波封｜原音」二選一：凹進去的小軌道，亮起的那顆浮出來 */
		'.pk_envtb .pk_env_seg{display:inline-flex;padding:1px;border-radius:var(--r,4px);background:var(--bg-0,#111);box-shadow:inset 0 0 0 1px var(--bd-s,#2a2f36)}' +
		'.pk_envtb .pk_env_seg .pk_env_b{height:20px;line-height:20px;padding:0 8px}' +
		'.pk_tb.pk_tbl .pk_envtb.pk_tbl_float{height:auto;flex-wrap:wrap;gap:4px;padding:6px 10px;border-radius:var(--r,6px);border:1px solid var(--bd,#2a2f36)}' +
		'.pk_env_info{position:absolute;z-index:7;pointer-events:none;display:none;padding:1px 6px;border-radius:3px;' +
		'background:rgba(0,0,0,.78);color:#fff;font:11px/1.5 sans-serif;white-space:nowrap}';

	function fmtTime ( t ) {
		var m = Math.floor ( t / 60 ), s = t - m * 60;
		return m + ':' + (s < 10 ? '0' : '') + s.toFixed ( 3 );
	}
	function fmtDb ( g ) {
		if (!(g > 0)) return '-\u221E dB';
		var db = 20 * Math.log ( g ) / Math.LN10;
		return (db > 0 ? '+' : '') + db.toFixed ( 1 ) + ' dB';
	}

	var PKENVUI = function ( app ) {
		var q = this;

		var on = false, pts = [], sel = null, hover = null, drag = null;
		var overlay = null, ctx = null, bar = null, info = null;
		var btnEdit = null, btnDel = null, btnLine = null, btnOn = null, btnOff = null, btnApply = null, btnClear = null, st = null;	/* [修改] 獨立工具列的元件 */
		var stMsg = '', stT = 0, attached = false, style_ = null;
		var lineOn = true;	/* [新增] 停止編輯時，要不要顯示波封點線（編輯中一律顯示） */
		var player = null, baked = null;	/* [新增] 播放控制器（envelope.js）；匯出用的烘焙副本快取 */
		var view = null, raf = 0, upd_t = 0, bound = false;

		function E () { return PKAE._deps.envelope; }
		function ws () { return app.engine && app.engine.wavesurfer; }
		function mtOn () { var m = app.multitrack; return !!(m && m.IsOn && m.IsOn ()); }
		/* [新增] 多軌模式：同一個波封工具列改為操作「目前選取的片段」，實際動作由 multitrack.js 的 Env* 介面執行 */
		function mt_ () { return mtOn () ? app.multitrack : null; }
		function mts () { var m = mt_ (); return m && m.EnvState ? m.EnvState () : null; }
		function player_ () {	/* [新增] 延遲建立：envelope.js 已載入、wavesurfer 還沒建好也沒關係 */
			if (!player && E () && E ().createPlayer) player = E ().createPlayer ( function () { var wv = ws (); return wv && wv.backend; }, mtOn );
			return player;
		}
		/* [修改] 狀態文字：短暫訊息（3.5 秒後自動消失）優先，否則顯示控制點數量 */
		function say ( s ) {
			stMsg = s || '';
			if (stT) { w.clearTimeout ( stT ); stT = 0; }
			if (stMsg) stT = w.setTimeout ( function () { stT = 0; stMsg = ''; updateBar (); }, 3500 );
			updateBar ();
		}

		/* ---------- 增益 <-> 垂直位置（0 = 中線，1 = 頂端） ---------- */
		/* [修改] 線性刻度（原本是 dB 刻度） */
		function gainP ( g ) {
			if (!(g > 0)) return 0;
			return Math.max (0, Math.min (1, g / GAIN_TOP));
		}
		function pGain ( p ) {
			if (p < 0.012) return 0;
			var g = p * GAIN_TOP;
			if (Math.abs ( g - 1 ) < SNAP_LIN) g = 1;
			return g;
		}

		/* ---------- DOM ---------- */
		function btn ( fn ) {
			var b = d.createElement ('button');
			b.type = 'button';
			b.className = 'pk_env_b';
			b.tabIndex = -1;
			b.addEventListener ('click', function ( e ) { e.preventDefault (); fn (); });
			return b;
		}

		function buildBar () {
			if (bar) return ;
			style_ = d.createElement ('style');
			style_.textContent = CSS;
			d.head.appendChild ( style_ );

			bar = d.createElement ('div');
			bar.className = 'pk_envtb';
			bar.setAttribute ('role', 'toolbar');

			function grp ( cls ) { var g = d.createElement ('span'); g.className = cls || 'pk_env_grp'; return g; }
			function sep () { var x = d.createElement ('span'); x.className = 'pk_env_sep'; return x; }

			/* [修改] 「∿ 波封」本身就是編輯開關（亮起＝編輯中，再按一次停止）；其他按鈕文字盡量精簡，說明放在提示文字 */
			btnEdit = btn ( function () { var m = mt_ (); if (m) m.EnvEdit (); else q.edit ( !on ); } );
			btnDel = btn ( function () { var m = mt_ (); if (m) m.EnvDelSel (); else if (on && sel) removePoint ( sel ); } );
			btnLine = btn ( function () { var m = mt_ (); if (m) { if (!m.EnvState ().editing) { m.EnvLine (); updateBar (); } return ; } if (!on) { lineOn = !lineOn; updateBar (); redraw (); app.fireEvent ('DidEnvelopeEdit'); } } );	/* 只有停止編輯時才能切換 */
			bar.appendChild ( btnEdit ); bar.appendChild ( btnDel ); bar.appendChild ( btnLine );
			bar.appendChild ( sep () );

			/* 播放與匯出：波封＝依曲線改變音量；原音＝忽略曲線（兩者擇一，曲線資料都保留） */
			var seg = grp ('pk_env_seg');
			btnOn = btn ( function () { var m = mt_ (); if (m) m.EnvUse ( true ); else q.use ( true ); } );
			btnOff = btn ( function () { var m = mt_ (); if (m) m.EnvUse ( false ); else q.use ( false ); } );
			seg.appendChild ( btnOn ); seg.appendChild ( btnOff );
			bar.appendChild ( seg );
			bar.appendChild ( sep () );

			/* 定型（把波封寫進音訊）、清除（刪除全部控制點）；兩者都會先跳確認視窗 */
			btnApply = btn ( bake );
			btnClear = btn ( askClear );
			bar.appendChild ( btnApply ); bar.appendChild ( btnClear );

			st = d.createElement ('span');
			st.className = 'pk_env_st';
			bar.appendChild ( st );

			/* [刪除] 原本在這裡對 mousedown／click／pointerdown／contextmenu 等事件呼叫 stopPropagation。
			 * 工具列面板在 .pk_tb 裡，不需要擋；擋了反而讓工具列的右鍵選單開不出來，
			 * 也讓「調整排列」裡拖曳這個面板（pointerdown）失效。 */

			info = d.createElement ('div');
			info.className = 'pk_env_info';
			labels ();
		}

		function labels () {
			if (!bar) return ;
			btnEdit.textContent = '\u223F ' + tf ('env.tool', '波封', 'Envelope');
			btnDel.textContent = tf ('env.del_pt', '刪點', 'Del');
			btnDel.title = tf ('env.del_pt_tip', '刪除選取的控制點（也可按 Delete，或在點上按右鍵）', 'Delete the selected point (or press Delete, or right-click a point)');
			btnLine.textContent = tf ('env.line', '線', 'Line');
			btnOn.textContent = tf ('env.mode_env', '波封', 'Env');
			btnOn.title = tf ('env.mode_env_tip', '播放與匯出：依波封曲線改變音量', 'Playback & export: volume follows the envelope');
			btnOff.textContent = tf ('env.mode_orig', '原音', 'Orig');
			btnOff.title = tf ('env.mode_orig_tip', '播放與匯出：忽略波封，用原始音量（曲線保留）', 'Playback & export: ignore the envelope, original volume (curve is kept)');
			btnApply.textContent = tf ('env.bake', '定型', 'Apply');
			btnApply.title = tf ('env.bake_tip', '把波封永久寫進音訊（可復原）', 'Write the envelope into the audio permanently (undoable)');
			btnClear.textContent = tf ('env.clear', '清除', 'Clear');
			btnClear.title = tf ('env.clear_tip', '刪除全部控制點', 'Remove all points');
			updateBar ();
		}

		/* [修改] 依目前狀態更新工具列：
		 *   編輯鈕：停止編輯時顯示「啟用編輯」，編輯中顯示「停止編輯」（亮起）
		 *   刪除點：編輯中且有選取的點才能按
		 *   波封線：只有停止編輯、且有控制點時才能切換（編輯中一律顯示，鈕反灰）
		 *   套用波封／原音：二選一，亮起的是目前生效的；沒有控制點時反灰
		 *   定型、清除：沒有控制點時反灰 */
		function updateBar () {
			if (!bar) return ;
			var ms = mts (), p = player_ ();
			/* [修改] 多軌模式讀「選取片段」的狀態，單軌讀自己的 */
			var onE = ms ? ms.editing : on;
			var use = ms ? ms.use : (!p || p.isEnabled ());
			var has = ms ? ms.has : pts.length > 0;
			var hasSel = ms ? ms.sel : !!sel;
			var line = ms ? ms.line : lineOn;
			btnEdit.title = onE ? tf ('env.edit_stop_tip', '停止編輯', 'Stop editing') : tf ('env.edit_start_tip', '啟用編輯：在波形上點一下新增控制點、拖曳調整', 'Start editing: click the waveform to add points, drag to adjust');
			btnEdit.className = 'pk_env_b' + (onE ? ' pk_act' : '');
			btnDel.className = 'pk_env_b' + (onE && hasSel ? '' : ' pk_dis');
			btnLine.title = onE ? tf ('env.line_tip_edit', '編輯中一定會顯示波封線；停止編輯後才能隱藏', 'The curve is always shown while editing; stop editing to hide it') : (line ? tf ('env.line_hide', '隱藏波封線', 'Hide curve') : tf ('env.line_show', '顯示波封線', 'Show curve'));
			btnLine.className = 'pk_env_b' + (onE || line ? ' pk_act' : '') + (onE || !has ? ' pk_dis' : '');
			btnOn.className = 'pk_env_b' + (use ? ' pk_act' : '') + (has ? '' : ' pk_dis');
			btnOff.className = 'pk_env_b' + (!use ? ' pk_act' : '') + (has ? '' : ' pk_dis');
			btnApply.className = 'pk_env_b' + (has ? '' : ' pk_dis');
			btnClear.className = 'pk_env_b' + (has ? '' : ' pk_dis');
			st.textContent = stMsg;	/* [修改] 不再顯示控制點數量，只顯示短暫訊息 */
		}
		function useBtn () { updateBar (); }

		/* [新增] 把工具列交給工具列系統（ui-toolbar-layout.js 的 attachEnvelope）：
		 * 之後顯示／隱藏（檢視選單）、拖曳換位置、浮動都由它管；是否編輯則由工具列上的「啟用編輯／停止編輯」決定 */
		function toolbarApi () { var T = PKAE._deps.tbl; return T && T.attachEnvelope ? T : null; }
		function tryAttach () {
			var T = toolbarApi ();
			if (!T) return false;
			buildBar ();
			if (!attached) {
				attached = true;
				T.attachEnvelope ( bar );
			}
			return true;
		}

		function ensureOverlay ( wv ) {
			var wrapper = wv.drawer && wv.drawer.wrapper;
			if (!wrapper) return false;

			if (!overlay) {
				overlay = d.createElement ('canvas');
				overlay.className = 'pk_env';
				overlay.style.cssText = 'position:absolute;left:0;top:0;z-index:4;pointer-events:none;display:none;touch-action:none;' +
					'opacity:1;transition:none;';	/* [修改] 蓋過 main.css 的「.pk_av canvas{opacity:0}」（波形淡入用），否則控制點與曲線永遠是透明的 */
				ctx = overlay.getContext ('2d');
				tryAttach ();	/* 確保工具列（含 info 提示框）已建好 */
				bindOverlay ();
			}

			if (overlay.parentNode !== wrapper) {
				wrapper.appendChild ( overlay );
				wrapper.appendChild ( info );
			}
			return true;
		}

		function hide () {
			if (overlay) overlay.style.display = 'none';
			if (info) info.style.display = 'none';
		}

		/* ---------- 版面 ---------- */
		function xOf ( t ) { return (t - view.left) * view.pxs; }
		/* [修改] 聲道區 ＝ 每個聲道方塊扣掉頂端的時間軸高度（view.tl）；原本把整個方塊當聲道區，點會偏上、跑進時間軸 */
		function half () { return (view.laneH - view.tl) / 2 - 5 * view.pr; }
		function cyOf ( lane ) { return lane * view.laneH + view.tl + (view.laneH - view.tl) / 2; }

		/* [新增] 控制點的畫面位置：貼在檔案頭尾的錨點往內縮，才看得到也點得到（時間值不變） */
		function cxOf ( t ) {
			var x = xOf ( t ), m = 13 * view.pr;
			if (t <= 0.0005 && x > -2 * view.pr && x < m) return m;
			if (t >= view.dur - 0.0005 && x < view.W + 2 * view.pr && x > view.W - m) return view.W - m;
			return x;
		}

		function redraw () { if (!raf) raf = w.requestAnimationFrame ( draw ); }

		function draw () {
			raf = 0;
			var wv = ws ();
			var buf = wv && wv.backend && wv.backend.buffer;

			if (!buf || !wv.drawer || mtOn () || !ensureOverlay ( wv )) { hide (); return ; }
			bindWave ();

			var pr = wv.drawer.params.pixelRatio || 1;
			var W = Math.round ( wv.drawer.getWidth () ), H = Math.round ( wv.drawer.height );
			if (!(W > 0) || !(H > 0)) { hide (); return ; }

			updateBar ();	/* [修改] 原本在這裡設定浮動面板的顯示 */
			if (!on && (!pts.length || !lineOn)) { overlay.style.display = 'none'; return ; }	/* [修改] 停止編輯時可隱藏波封線 */
			var use = !player_ () || player_ ().isEnabled (), act = on && use, COL = act ? '#ffd646' : '#8a939c';	/* [修改] 只有「編輯中且套用波封」是黃色；停止編輯或原音一律灰色 */

			var vis = wv.VisibleDuration || wv.getDuration () || buf.duration;
			var left = wv.LeftProgress || 0;
			var n = (wv.params && wv.params.splitChannels === false) ? 1 : Math.max (1, buf.numberOfChannels);

			var dp = wv.drawer.params || wv.params || {};
			var tl = dp.timeline ? RULER_PX : 0;	/* [新增] 時間軸開著才留位置 */
			view = { W: W, H: H, pr: pr, left: left, vis: vis, pxs: W / vis, n: n, laneH: H / n, tl: tl, dur: buf.duration };

			if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
			overlay.style.width = (W / pr) + 'px';
			overlay.style.height = (H / pr) + 'px';
			overlay.style.display = 'block';
			overlay.style.pointerEvents = on ? 'auto' : 'none';
			overlay.style.cursor = on ? (hover ? 'pointer' : 'crosshair') : '';

			ctx.clearRect (0, 0, W, H);
			ctx.lineJoin = 'round';

			var hf = half (), lane, cy, i, p, x, yT, yB;

			for (lane = 0; lane < n; ++lane) {
				cy = cyOf ( lane );

				/* 參考線：0 dB（原音量）、-6 dB（一半）、-12 dB（1/4）；[修改] 線性刻度下的位置 */
				ctx.save ();
				ctx.setLineDash ([4 * pr, 4 * pr]);
				ctx.lineWidth = 1;
				ctx.font = (10 * pr) + 'px Arial';
				ctx.textBaseline = 'middle';
				[[1, '0 dB', 0.4], [0.5012, '-6', 0.2], [0.2512, '-12', 0.18]].forEach ( function ( ref ) {
					var y = cy - gainP ( ref[0] ) * hf;
					ctx.strokeStyle = 'rgba(217,217,85,' + ref[2] + ')';
					ctx.beginPath (); ctx.moveTo (0, y); ctx.lineTo (W, y);
					y = cy + gainP ( ref[0] ) * hf;
					ctx.moveTo (0, y); ctx.lineTo (W, y);
					ctx.stroke ();
					if (on) {
						ctx.fillStyle = 'rgba(217,217,85,0.75)';
						ctx.fillText (ref[1], 4 * pr, cy - gainP ( ref[0] ) * hf - 6 * pr);
					}
				});
				ctx.restore ();

				if (!pts.length) continue;

				/* 波封區域（上下對稱） */
				ctx.beginPath ();
				ctx.moveTo (0, cy - gainP ( pts[0].val ) * hf);
				for (i = 0; i < pts.length; ++i) ctx.lineTo ( xOf ( pts[i].time ), cy - gainP ( pts[i].val ) * hf );
				ctx.lineTo (W, cy - gainP ( pts[pts.length - 1].val ) * hf);
				ctx.lineTo (W, cy + gainP ( pts[pts.length - 1].val ) * hf);
				for (i = pts.length - 1; i >= 0; --i) ctx.lineTo ( xOf ( pts[i].time ), cy + gainP ( pts[i].val ) * hf );
				ctx.lineTo (0, cy + gainP ( pts[0].val ) * hf);
				ctx.closePath ();
				ctx.fillStyle = act ? 'rgba(255,214,70,0.10)' : 'rgba(138,147,156,0.08)';
				ctx.fill ();

				ctx.strokeStyle = COL;
				ctx.lineWidth = 1.5 * pr;
				[-1, 1].forEach ( function ( sgn ) {
					ctx.beginPath ();
					ctx.moveTo (0, cy + sgn * gainP ( pts[0].val ) * hf);
					for (var k = 0; k < pts.length; ++k) ctx.lineTo ( xOf ( pts[k].time ), cy + sgn * gainP ( pts[k].val ) * hf );
					ctx.lineTo (W, cy + sgn * gainP ( pts[pts.length - 1].val ) * hf);
					ctx.stroke ();
				});

				/* 控制點 */
				for (i = 0; i < pts.length; ++i) {
					x = cxOf ( pts[i].time );
					if (x < -12 * pr || x > W + 12 * pr) continue;
					p = gainP ( pts[i].val );
					yT = cy - p * hf; yB = cy + p * hf;
					ctx.fillStyle = pts[i] === sel ? '#ffffff' : pts[i] === hover ? '#5af2ff' : COL;
					ctx.strokeStyle = 'rgba(0,0,0,0.75)';
					ctx.lineWidth = 1 * pr;
					[yT, yB].forEach ( function ( y ) {
						ctx.beginPath ();
						ctx.arc (x, y, (pts[i] === sel ? 5.5 : 4.5) * pr, 0, 2 * Math.PI);
						ctx.fill (); ctx.stroke ();
					});
				}
			}
		}

		/* ---------- 滑鼠 ---------- */
		function pos ( e ) {
			if (!view || !overlay) return null;
			var r = overlay.getBoundingClientRect ();
			if (!r.width || !r.height) return null;
			var px = (e.clientX - r.left) * view.W / r.width, py = (e.clientY - r.top) * view.H / r.height;
			var lane = Math.max (0, Math.min (view.n - 1, Math.floor ( py / view.laneH )));
			var p = Math.max (0, Math.min (1, Math.abs ( py - cyOf ( lane ) ) / half ()));
			var ruler = (py - lane * view.laneH) < view.tl;	/* [新增] 在時間軸那一條上 */
			return { px: px, py: py, lane: lane, p: p, ruler: ruler, t: Math.max (0, Math.min (view.dur, view.left + px / view.pxs)), cx: e.clientX - r.left, cy: e.clientY - r.top };
		}

		function hitPoint ( px, py ) {
			var rad = HIT * view.pr, hf = half (), i, lane, x, y, cy;
			for (i = 0; i < pts.length; ++i) {
				x = cxOf ( pts[i].time );
				if (Math.abs ( x - px ) > rad) continue;
				for (lane = 0; lane < view.n; ++lane) {
					cy = cyOf ( lane );
					y = gainP ( pts[i].val ) * hf;
					if (Math.abs ( py - (cy - y) ) <= rad || Math.abs ( py - (cy + y) ) <= rad) return pts[i];
				}
			}
			return null;
		}

		function sortPts () {
			pts.sort ( function ( a, b ) { return a.time - b.time; } );
			for (var i = 1; i < pts.length; ++i)
				if (pts[i].time - pts[i - 1].time < GAP) pts[i].time = pts[i - 1].time + GAP;
		}

		function showInfo ( p, pt ) {
			if (!info) return ;
			if (!p || !pt) { info.style.display = 'none'; return ; }
			info.textContent = fmtTime ( pt.time ) + '   ' + fmtDb ( pt.val );
			info.style.left = Math.min (p.cx + 14, overlay.clientWidth - 150) + 'px';
			info.style.top = Math.max (2, p.cy - 26) + 'px';
			info.style.display = 'block';
		}

		function bindOverlay () {
			overlay.addEventListener ('pointerdown', function ( e ) {
				if (!on || e.button > 0) return ;
				var p = pos ( e );
				if (!p) return ;
				if (p.ruler && !hitPoint ( p.px, p.py )) return ;	/* [新增] 時間軸上不新增控制點，事件放行（照常點時間軸跳播） */
				e.preventDefault (); e.stopPropagation ();
				try { overlay.setPointerCapture ( e.pointerId ); } catch (x) {}

				var pt = hitPoint ( p.px, p.py );
				if (!pt) {
					/* [新增] 第一次點：先在檔案頭尾放兩個 0 dB 錨點，點一下只會做出一個凹陷，不會整段變小聲 */
					if (!pts.length) pts.push ({ time: 0, val: 1 }, { time: view.dur, val: 1 });
					pt = { time: p.t, val: pGain ( p.p ) };
					pts.push ( pt );
					sortPts ();
					if (player_ () && !player_ ().isEnabled ()) { player_ ().enable ( true ); }	/* [新增] 新增控制點 = 想聽波封，自動開啟 */
				}
				sel = pt;
				drag = { pt: pt, lock: pt.time <= 0.0005 || pt.time >= view.dur - 0.0005 };	/* [新增] 頭尾錨點只動音量、時間鎖住 */
				say ('');
				showInfo ( p, pt );
				changed ();
				redraw ();
			});

			overlay.addEventListener ('pointermove', function ( e ) {
				if (!on) return ;
				var p = pos ( e );
				if (!p) return ;

				if (drag) {
					e.preventDefault (); e.stopPropagation ();
					var i = pts.indexOf ( drag.pt );
					var lo = i > 0 ? pts[i - 1].time + GAP : 0;
					var hi = i < pts.length - 1 ? pts[i + 1].time - GAP : view.dur;
					if (!e.shiftKey && !drag.lock) drag.pt.time = Math.max (lo, Math.min (hi, p.t));
					drag.pt.val = pGain ( p.p );
					showInfo ( p, drag.pt );
					changed ();
					redraw ();
					return ;
				}

				var h = hitPoint ( p.px, p.py );
				if (h !== hover) { hover = h; redraw (); }
				showInfo ( p, h );
			});

			function end ( e ) {
				if (!drag) return ;
				e.stopPropagation ();
				drag = null;
				try { overlay.releasePointerCapture ( e.pointerId ); } catch (x) {}
				changed ( true );
				redraw ();
			}
			overlay.addEventListener ('pointerup', end);
			overlay.addEventListener ('pointercancel', end);

			overlay.addEventListener ('pointerleave', function () {
				if (drag) return ;
				if (hover) { hover = null; redraw (); }
				if (info) info.style.display = 'none';
			});

			/* [新增] 右鍵刪除點：波形的 wavesurfer.regions 在 mousedown／mouseup 就會自己開右鍵選單（pk_ctxmn），
			 * 所以要在 mousedown 就處理並擋下，不能等 contextmenu 事件（那時選單已開，點也刪不掉） */
			var rc_eat = false;
			overlay.addEventListener ('mousedown', function ( e ) {
				rc_eat = false;
				if (!on || e.button !== 2) return ;
				var p = pos ( e );
				var pt = p && hitPoint ( p.px, p.py );
				if (!pt) return ;	/* 沒點到控制點：維持原本的右鍵選單 */
				e.preventDefault (); e.stopPropagation ();
				rc_eat = true;
				removePoint ( pt );
			});
			overlay.addEventListener ('mouseup', function ( e ) {
				if (!rc_eat || e.button !== 2) return ;
				rc_eat = false;
				e.preventDefault (); e.stopPropagation ();
			});

			overlay.addEventListener ('contextmenu', function ( e ) {
				if (!on) return ;
				e.preventDefault (); e.stopPropagation ();
				var p = pos ( e );
				var pt = p && hitPoint ( p.px, p.py );
				if (pt) removePoint ( pt );
			});
		}

		function removePoint ( pt ) {
			var i = pts.indexOf ( pt );
			if (i < 0) return ;
			pts.splice ( i, 1 );
			if (sel === pt) sel = null;
			if (hover === pt) hover = null;
			if (info) info.style.display = 'none';
			changed ( true );
			redraw ();
		}

		w.addEventListener ('keydown', function ( e ) {
			var m = mt_ (), ms = m && m.EnvState ();
			if (ms ? !(ms.editing && ms.sel) : (!on || !sel)) return ;
			if (e.key !== 'Delete' && e.key !== 'Backspace') return ;
			var tg = e.target;
			if (tg && (tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || (tg.tagName === 'INPUT' && /^(text|number|search)$/.test ( tg.type )))) return ;
			e.preventDefault (); e.stopImmediatePropagation ();
			if (m) m.EnvDelSel (); else removePoint ( sel );
		}, true);

		/* ---------- 同步到播放（[修改] 取代原本的「試聽」） ---------- */
		function region () {
			var wv = ws (), r = wv && wv.regions && wv.regions.list && wv.regions.list[0];
			var dur = wv && wv.getDuration ? wv.getDuration () : 0;
			return r ? { start: r.start, len: r.end - r.start } : { start: 0, len: dur };
		}

		/* 轉成「相對起點」的 FX 值：[[{time, val}, ...]]；烘焙一律處理整個檔案（起點 0、長度＝總長度） */
		function fxValueWhole () {
			var e = E (), wv = ws (), dur = wv && wv.getDuration ? wv.getDuration () : 0, n, out = [], i;
			if (!e || !pts.length || !(dur > 0)) return null;
			n = e.normalize ( pts );
			out.push ({ time: 0, val: e.at ( n, 0 ) });
			for (i = 0; i < n.length; ++i)
				if (n[i].time > 1e-6 && n[i].time < dur - 1e-6) out.push ({ time: n[i].time, val: n[i].val });
			out.push ({ time: dur, val: e.at ( n, dur ) });
			return [out];
		}

		/* 控制點有變動：同步給播放控制器（拖曳中 60ms 節流；放開／刪除立即） */
		function changed ( final ) {
			baked = null;
			var p = player_ ();
			if (!p) { if (final) app.fireEvent ('DidEnvelopeEdit'); return ; }
			if (final) {
				if (upd_t) { w.clearTimeout ( upd_t ); upd_t = 0; }
				p.set ( pts );
				app.fireEvent ('DidEnvelopeEdit');	/* [新增] 讓 local.js 記住波封（拖曳中不發，放開才發） */
			}
			else if (!upd_t) {
				upd_t = w.setTimeout ( function () { upd_t = 0; player_ () && player_ ().set ( pts ); }, 60 );
			}
		}

		/* [新增] 自訂確認視窗（沿用 PKSimpleModal；Esc 取消、Enter 確認） */
		var cfm = null;
		function confirmDlg ( title, msg, okLabel, onOk ) {
			if (cfm) return ;
			if (!w.PKSimpleModal || !app.ui) { if (w.confirm ( msg )) onOk (); return ; }
			var ih = app.ui.InteractionHandler, kh = app.ui.KeyHandler, closed = 0;
			function done () {
				if (closed) return ;
				closed = 1;
				try { kh.removeCallback ('KeyEnvCfmEsc'); kh.removeCallback ('KeyEnvCfmEnter'); } catch (x) {}
				ih.forceUnset ('envcfm');
				cfm = null;
			}
			cfm = new w.PKSimpleModal ({
				title: title,
				clss: 'pk_env_cfm',
				buttons: [{ title: okLabel, clss: 'pk_modal_a_accpt', callback: function ( m ) { m.Destroy (); onOk (); } }],
				ondestroy: done,
				setup: function ( m ) {
					m.el_body.textContent = msg;
					ih.forceSet ('envcfm');
					kh.addCallback ('KeyEnvCfmEsc', function () { m.Destroy (); }, [27]);
					kh.addCallback ('KeyEnvCfmEnter', function ( k, map, ev ) {
						if (ev && ev.repeat) return ;
						m.els && m.els.bottom[0] && m.els.bottom[0].click ();
					}, [13]);
				}
			});
			cfm.el_back.style.zIndex = 60;
			cfm.Show ();
		}

		/* [修改] 定型（原「烘焙」）：先檢查，再跳確認視窗，按確定才真的寫進音訊 */
		function bake () {
			var m = mt_ ();
			if (m) {		/* [新增] 多軌：烘焙選取的片段 */
				if (!m.EnvState ().has) { say ( tf ('env.need_points', '先在波形上新增控制點', 'Add some points first') ); return ; }
				confirmDlg (
					tf ('env.bake_title', '定型波封', 'Apply envelope'),
					tf ('env.bake_msg_clip', '要把波封永久寫進這個片段的音訊嗎？完成後控制點會清除，可用復原還原。', 'Write the envelope into this clip permanently? The points will be cleared afterwards. You can undo this.'),
					tf ('env.bake', '定型', 'Apply'),
					function () { m.EnvBake (); updateBar (); }
				);
				return ;
			}
			var e = E (), v = fxValueWhole ();
			if (!e || !v) { say ( tf ('env.need_points', '先在波形上新增控制點', 'Add some points first') ); return ; }
			if (e.isUnity ( v )) { say ( tf ('env.unity', '波封全是 0 dB，不需要定型', 'Envelope is all 0 dB, nothing to apply') ); return ; }
			confirmDlg (
				tf ('env.bake_title', '定型波封', 'Apply envelope'),
				tf ('env.bake_msg', '要把波封永久寫進整個音訊嗎？完成後控制點會清除，可用復原還原。', 'Write the envelope into the whole audio permanently? The points will be cleared afterwards. You can undo this.'),
				tf ('env.bake', '定型', 'Apply'),
				doBake
			);
		}

		/* [新增] 清除：先跳確認視窗（清除控制點無法用復原還原） */
		function askClear () {
			var m = mt_ ();
			if (m) { m.EnvClear (); updateBar (); return ; }	/* [新增] 多軌：清除可用復原還原，不用確認 */
			if (!pts.length) return ;
			confirmDlg (
				tf ('env.clear_title', '清除波封', 'Clear envelope'),
				tf ('env.clear_msg', '要刪除全部 {n} 個控制點嗎？這個動作無法復原。', 'Remove all {n} points? This cannot be undone.').replace ('{n}', pts.length),
				tf ('env.clear', '清除', 'Clear'),
				function () { q.clear (); }
			);
		}

		/* [新增] 實際定型（原 bake 的後半，內容不變）：整個檔案寫進音訊（沿用既有 Gain 效果，可復原）；之後控制點清除，避免重複套用 */
		function doBake () {
			var e = E (), v = fxValueWhole (), wv = ws (), r0, saved = null;
			if (!e || !v) return ;

			/* Gain 效果會處理「選取範圍」；烘焙要整個檔案，所以先暫時取消選取，做完再還原 */
			r0 = wv && wv.regions && wv.regions.list && wv.regions.list[0];
			if (r0) { saved = { start: r0.start, end: r0.end }; wv.regions.clear (); }

			app.fireEvent ('RequestActionFX_GAIN', v);	/* 推入復原紀錄時，StateRequestPush 會把目前的控制點存進去 */

			if (saved) { try { wv.regions.clear (); wv.regions.add ({ start: saved.start, end: saved.end, id: 't' }); } catch (x) {} }	/* 引擎做完會留下整段選取，這裡換回原本的選取 */

			pts = []; sel = hover = null;
			changed ( true );
			say ( tf ('env.baked', '已定型寫進音訊（可復原）', 'Applied to the audio (undoable)') );
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		}

		/* ---------- 編輯時控制點跟著位移（engine.js 發出 RequestEnvelopeRemap） ----------
		 * at：位置；removed：被刪除（或被取代）的長度；inserted：插入的長度。皆為秒。
		 * 做法：at 之前不動；at 之後的點平移 (inserted - removed)；被刪掉範圍內的點移除，
		 * 並在接縫處補點，讓兩側音量延續（刪除：左側音量接右側音量；插入：插入的區段沿用左側音量）。 */
		function remap ( at, removed, inserted ) {
			var e = E (), n, v1, v2, out = [], i, d, G = 0.005, endOld, endNew;
			at = at / 1; removed = Math.max (0, removed / 1 || 0); inserted = Math.max (0, inserted / 1 || 0);
			if (!e || !pts.length || !isFinite ( at ) || (!removed && !inserted)) return ;

			n = e.normalize ( pts );
			v1 = e.at ( n, at );
			v2 = e.at ( n, at + removed );
			d = inserted - removed;
			endOld = at + removed; endNew = at + inserted;

			for (i = 0; i < n.length; ++i)
				if (n[i].time < at) out.push ({ time: n[i].time, val: n[i].val });

			/* 接縫：永遠在 at 補一個點（保留左側延續到接縫的音量）；插入時，插入區段沿用左側音量；
			 * 左右音量不同時，在接縫後面再補右側音量的點 */
			out.push ({ time: at, val: v1 });
			if (inserted > 0) out.push ({ time: endNew, val: v1 });
			if (Math.abs ( v1 - v2 ) > 1e-4) out.push ({ time: endNew + G, val: v2 });

			for (i = 0; i < n.length; ++i)
				if (n[i].time > endOld) {
					var tm = n[i].time + d;
					if (tm > endNew + G + 1e-6) out.push ({ time: tm, val: n[i].val });
				}

			/* 整理：拿掉「前後音量都相同」的多餘中間點，避免編輯幾次後點越來越多 */
			out = out.filter ( function ( p, k ) {
				return !(k > 0 && k < out.length - 1 && Math.abs ( p.val - out[k - 1].val ) < 1e-4 && Math.abs ( p.val - out[k + 1].val ) < 1e-4);
			});

			pts = out;
			sortPts ();
			sel = hover = null;
			changed ( true );
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		}

		/* ---------- 開關與對外 ---------- */
		function setOn ( v ) {
			v = !!v;
			if (on === v) return ;
			on = v;
			if (!on) {
				drag = null; hover = null; sel = null;
				if (info) info.style.display = 'none';
			}
			say ('');
			labels ();
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		}

		/* [修改] 啟用編輯／停止編輯（和工具列的「顯示／隱藏」分開：顯示工具列只是讓按鈕出現，不會開始編輯） */
		q.edit = function ( v ) { setOn ( v === undefined ? !on : v ); };
		q.toggle = q.edit;	/* 舊名稱保留，避免別處有人呼叫 */
		q.get = function () { return { on: on, use: !player_ () || player_ ().isEnabled (), points: pts.map ( function ( p ) { return { time: p.time, val: p.val }; } ) }; };
		q.setPoints = function ( arr ) {
			var e = E (), n = e && e.normalize ( arr );
			pts = n ? n.map ( function ( p ) { return { time: p.time, val: p.val }; } ) : [];
			sel = hover = null;
			changed ( true );	/* [新增] */
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		};
		/* [新增] 匯出用：套用波封後的副本；不需要（沒點、已關閉、全是 0 dB）回傳 null。同一組控制點只算一次（分段匯出會重複呼叫） */
		q.Baked = function () {
			var p = player_ (), wv = ws (), buf = wv && wv.backend && wv.backend.buffer;
			if (!p || !buf || !p.isActive ()) return null;
			if (!baked || baked.src !== buf) baked = { src: buf, out: p.bake ( buf ) };
			return baked.out;
		};
		q.isActive = function () { var p = player_ (); return !!(p && p.isActive ()); };
		q.use = function ( v ) { var p = player_ (); if (!p) return ; p.enable ( v === undefined ? !p.isEnabled () : v ); baked = null; useBtn (); redraw (); app.fireEvent ('DidEnvelopeState', q.get ()); app.fireEvent ('DidEnvelopeEdit'); };
		q.clear = function () {
			pts = []; sel = hover = null;
			if (info) info.style.display = 'none';
			changed ( true );
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		};

		/* ---------- [新增] 重新整理後還原波封 ----------
		 * 標記存在自動保存（IndexedDB）裡，波封原本沒有，所以重新整理後控制點就消失。
		 * 這裡提供存／取的格式，實際寫入在 local.js（自動還原用 localStorage，本機草稿放進草稿紀錄的 env 欄位）。
		 * 格式：{ p: [[時間(秒), 增益], …], u: 1＝波封／0＝原音, l: 1＝顯示線／0＝隱藏 }；沒有控制點回傳 null。 */
		q.serialize = function () {
			var p;
			if (!pts.length) return null;
			p = player_ ();
			return {
				p: pts.map ( function ( x ) { return [ +x.time.toFixed ( 4 ), +x.val.toFixed ( 5 ) ]; } ),
				u: !p || p.isEnabled () ? 1 : 0,
				l: lineOn ? 1 : 0
			};
		};
		q.restore = function ( rec ) {
			var e = E (), wv = ws (), dur = wv && wv.getDuration ? wv.getDuration () : 0, p, n;
			if (!e || !rec || !(rec.p instanceof Array) || !rec.p.length) return false;
			n = e.normalize ( rec.p.slice ( 0, 5000 ).map ( function ( a ) { return { time: +a[0], val: +a[1] }; } ) );
			if (!n || !n.length) return false;
			if (dur > 0) n.forEach ( function ( x ) { if (x.time > dur) x.time = dur; } );
			pts = n.map ( function ( x ) { return { time: x.time, val: x.val }; } );
			sel = hover = null;
			lineOn = !(rec.l === 0 || rec.l === false);
			p = player_ ();
			if (p) p.enable ( !(rec.u === 0 || rec.u === false) );
			baked = null;
			changed ( true );
			updateBar ();
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
			return true;
		};
		/* 載入音訊（LoadDB）會觸發 DidLoadFile 而清掉控制點，所以先預約：DidLoadFile 清完之後套用；
		 * 若這次載入沒有觸發 DidLoadFile，載入結束後由 flushStage 補套用。預約 3 秒後自動作廢，避免套到之後別的檔案 */
		var staged = null, staged_t = 0;
		q.stage = function ( rec ) {
			if (staged_t) { w.clearTimeout ( staged_t ); staged_t = 0; }
			staged = rec && rec.p && rec.p.length ? rec : null;
			if (staged) staged_t = w.setTimeout ( function () { staged = null; staged_t = 0; }, 3000 );
		};
		q.flushStage = function () { if (staged) q.restore ( staged ); };

		app.listenFor ('RequestEnvelopeTool', function ( v ) {
			var m = mt_ ();
			if (m) { if (v === undefined) m.EnvEdit (); else m.EnvEdit ( !!v ); } else q.toggle ( v );
		});
		/* [新增] 多軌：選取片段、波封編輯、進出多軌時，工具列按鈕狀態跟著更新 */
		[ 'DidSelectClip', 'DidDeselectClip', 'DidUpdateMultitrack', 'DidMtEnvState' ].forEach ( function ( name ) {
			app.listenFor ( name, function () { updateBar (); } );
		});

		/* [新增] 編輯位移 */
		app.listenFor ('RequestEnvelopeRemap', remap);

		/* [新增] 復原／重做：每筆音訊復原狀態附上當下控制點的快照（state.env），做法同標記（markers.js 的 state.mk）。
		 * 復原／重做時換回快照，並把目前的控制點存回 state.env，讓重做也能還原。'mrk'、'mult' 不處理。 */
		app.listenFor ('StateRequestPush', function ( state ) {
			if (state && state.type !== 'mrk' && state.type !== 'mult' && !state.env) state.env = snap ();
		});
		app.listenFor ('StateDidPop', function ( state ) {
			var cur;
			if (!state || state.type === 'mrk' || state.type === 'mult' || !state.env) return ;
			cur = snap ();
			pts = state.env.map ( function ( p ) { return { time: p.time, val: p.val }; } );
			state.env = cur;
			sel = hover = null;
			changed ( true );
			redraw ();
			app.fireEvent ('DidEnvelopeState', q.get ());
		});
		function snap () { return pts.map ( function ( p ) { return { time: p.time, val: p.val }; } ); }

		/* [新增] 匯出完成後釋放烘焙副本 */
		app.listenFor ('DidDownloadFile', function () { baked = null; });

		/* 縮放、捲動、視窗大小、長度改變 → 跟著重畫 */
		[ 'DidZoom', 'DidCursorCenter', 'RequestResize', 'DidViewTimelineToggle', 'StateDidPop' ].forEach ( function ( name ) {
			app.listenFor ( name, redraw );
		});

		app.listenFor ('DidUpdateLen', function () {
			var wv = ws (), dur = wv && wv.getDuration ? wv.getDuration () : 0;
			if (dur > 0) pts.forEach ( function ( p ) { if (p.time > dur) p.time = dur; } );
			redraw ();
		});

		[ 'DidLoadFile', 'DidUnloadFile' ].forEach ( function ( name ) {
			app.listenFor ( name, function () {
				var s;
				pts = []; sel = hover = null; drag = null;
				changed ( true );	/* [新增] */
				redraw ();
				/* [新增] 有預約的波封（從自動保存／草稿載入）就在清掉之後套用 */
				if (name === 'DidLoadFile' && staged) {
					s = staged; staged = null;
					if (staged_t) { w.clearTimeout ( staged_t ); staged_t = 0; }
					q.restore ( s );
				}
			});
		});

		function bindWave () {
			var wv = ws ();
			if (bound || !wv || !wv.on) return ;
			bound = true;
			wv.on ('redraw', redraw);
			wv.on ('scroll', redraw);
		}
		bindWave ();
		tryAttach ();
		w.setTimeout ( tryAttach, 0 );	/* 工具列系統建好之後再試一次 */
		redraw ();
	};

	PKAE._deps.envui = PKENVUI;

})( window, document, PKAudioEditor );


