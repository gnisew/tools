/* --------------------------------------------------------------------------
 * 📄 原始檔案: multitrack.js 
 * -------------------------------------------------------------------------- */
(function ( w, d, PKAE ) {
	'use strict';

	function PKMultitrack ( app ) {
		var q = this;
		var t = PKLocale.t;

		/* 復原歷史名稱：語言檔還沒有該鍵時退回英文，不要顯示原始鍵名。
		 * 不要在區域變數 t 會蓋掉翻譯函式的函式內直接呼叫 t ()（例如 MixerSet），改用這個。 */
		function tDesc ( key, fallback ) {
			var s = t ( key );
			return s === key ? fallback : s;
		}
		/* [新增] 語言檔還沒有該鍵時，依目前語言退回中文／英文（波封相關文字用） */
		function tL ( key, zh, en ) {
			var s = t ( key );
			if (s && s !== key) return s;
			var lang = '';
			try { lang = PKLocale.getLang (); } catch (e) {}
			return lang === 'en' ? en : zh;
		}
		var on = false;
		var tracks = [];
		var clips = [];
		var track_uid = 1;
		var clip_uid = 1;
		var selected_track = null;
		var selected_clip = null;
		var opening_single = false;	// [新增] 切回單軌自動載入片段時的防重入旗標
		var editing_clip = null;
		var default_px_per_sec = 86;
		var default_row_h = app.isMobile ? 134 : 88;
		var min_track_h = app.isMobile ? 78 : 58;
		var max_track_h = 240;
		var px_per_sec = 86;
		var snap_px = 9;
		var beat_snap_px = 4;
		var region_snap_px = 5;
		var row_h = default_row_h;
		var clip_min_w = app.isMobile ? 24 : 36;
		var cursor = 0;
		var marker = 0;
		var beat_on = false;
		var beat_snap = false;
		var beat_bpm = 120;
		var beat_sig = '4/4';
		var beat_sigs = ['4/4', '3/4', '6/8'];
		var region = null;
		var xfades = {};
		var master_vol = 1;
		var raf = 0;
		var play_sync = 0;
		var render_raf = 0;
		var throttle_wheel = 0;
		var throttle_wheel_v = 0;		// [新增] Alt＋滾輪垂直縮放的節流
		var ROW_H_MAX = 320;			// [新增] 音軌高度上限（原本寫死 130，放大波封編輯時不夠用）
		var throttle_hover = 0;
		var ruler_left = -1;
		var playhead_x = null;
		var marker_x = null;
		var rec_raf = 0;
		var rec_redraw = 0;
		var scroll_sync = false;
		var did_init_zoom = false;
		var active_drag = null;
		var touch_zoom = null;
		var touch_zoom_doc = false;
		var gesture_zoom = null;
		var zoom_dirty = false;
		var wheel_zoom_delta = 0;
		var clip_els = {};
		var edge_pan_raf = 0;
		var edge_pan_dir = 0;
		var edge_pan_ev = null;
		var edge_pan_update = null;
		var clip_copy = null;
		/* [新增] 片段波封：編輯模式開關、目前選取／滑過的控制點、拖曳狀態 */
		var env_edit = false;
		var mt_tool = 'hand';		// [新增] 拖曳工具：'hand'＝手型（預設）、'select'＝選取
		var region_vis = null;		// [新增] 選取範圍的色塊疊層（畫在選取中的 clip 之上，不攔截滑鼠）
		var region_full_h = 0;		// [新增] 範圍涵蓋全部軌道時的高度
		var mt_wheel = 'v';		// [新增] 滾輪模式：'v'＝上下滾動（預設）、'h'＝左右滾動、'z'＝縮放
		var btn_tool = null;		// [新增] 左下角縮放區的切換鈕
		var env_sel = null;
		var env_hover = null;
		var env_drag = null;
		var env_info = null;
		var env_rc_time = 0;		// 剛用右鍵刪掉控制點的時間（刪點會重繪、換掉 svg，所以放在模組層級；800ms 內的 contextmenu 一律不開選單）
		var env_line = true;		// 停止編輯時是否顯示波封線（工具列「線」）
		var env_raf = 0;
		var ENV_TOP = 1;			// 線性刻度：波形頂端 = 增益 1.0（與單軌波封一致）
		var ENV_GAP = 0.005;		// 相鄰控制點最小間隔（秒）
		var ENV_MAX = 2000;			// 單一片段控制點上限
		var ENV_HIT = 9;			// 點擊判定半徑（CSS px）
		var timeline_on = !app.engine || !app.engine.wavesurfer ||
			app.engine.wavesurfer.params.timeline !== false;
		var mt_context = null;
		var mt_lane_context = null;
		var context_clip = null;
		var context_track = null;
		var context_index = 0;
		var context_time = 0;
		var skip_context = false;
		var pan_dragged = false;
		var published_duration = -1;
		var touch_down_time = 0;

		var el = null;

		var tracks_wrap = null;
		var tracks_el = null;
		var main = null;
		var ruler = null;
		var ruler_canvas = null;
		var lanes = null;
		var region_el = null;
		var playhead = null;
		var marker_el = null;
		var beat_canvas = null;
		var beat_raf = 0;
		var empty_el = null;
		var btn_toggle = null;
		var beat_bar = null;
		var btn_beat = null;
		var btn_snap = null;
		var btn_sig = null;
		var bpm_input = null;
		var bpm_range = null;
		var bpm_range_down = null;
		var btn_clear_mute = null;
		var btn_clear_solo = null;
		var mixer_on = false;
		var mixer_type = null;
		var mixer_prev = null;
		var mixer_changed = false;
		var mixer_meters = {};
		var level_hold = {};   // id -> {v: 0..1, ts}  峰值保持
		var level_clip = {};   // id -> true         爆音（鎖存，點擊清除）
		var level_peak = {};   // id -> 最大峰值 dB
		var level_els = {};    // id -> 音軌表頭上的電平表元件
		var level_last = 0;
		var live_meter = null;   // 即時響度（M / S / I / True Peak / 相位），播放時餵入
		var live_rate = 0;
		var LEVEL_CLIP_DB = -0.01;
		var lane_by_track = {};

		var play = null;
		var rec = null;
		var rec_el = null;
		var rec_canvas = null;
		var fx_preview = null;
		var fx_preview_on = true;
		var wake_id = 0;
		var ctx_watch = null;
		var wave_peak_step = 128;
		var wave_peaks = w.WeakMap ? new w.WeakMap () : null;
		var sample_loading = false;
		var sample_cache = {};
		var track_colors = [
			['#071010', '#88c7c1', '#2f7b75'],
			['#0b1013', '#7fb5b6', '#336e70'],
			['#0d100d', '#83b0a4', '#3d6c62'],
			['#100f0b', '#9aa47e', '#5d6543'],
			['#100d10', '#a48aa0', '#665164'],
			['#0d0f13', '#879db1', '#4d6277']
		];
		var multi_sample_files = [
			{f:'guitar-lead.mp3', v:0.966667, p:0.25, c:[[0,0,7.09],[14.01,14.01]]},
			{f:'guitar-rhythm.mp3', p:-0.10, c:[[7.077,7.077]]},
			{f:'drums.mp3', c:[[0,0,38.317688],[52.58218,28.191393,34.927124,0.06652],[76.963829,52.596916]]},
			{f:'bass.mp3', c:[[0,0,28.274],[28.274,28.274,77.015877],[77.015877,28.274,52.877399,0,0.897889]]},
			{f:'piano.mp3', v:0.92, c:[[34.283047,6.008046,48.787418,0.113838],[77.015877,0,24.399876,0,0,1]]},
			{f:'harp-2.mp3', v:0.93, p:0.12, c:[[46.600136,18.325136,50.253502,0.08255],[77.015877,0,24.399876,0,0,1]]},
			{f:'picolo-1.mp3', v:0.78, c:[[49.592648,21.317646,48.777374,0.051594],[77.015877,0,24.399876,0,0,1]]},
			{f:'flute-1.mp3', p:-0.20, c:[[37.748508,9.473508,48.740875,3.826093],[77.015877,0,24.399876]]},
			{f:'choirs.mp3', v:0.96, c:[[76.985,0]]}
		];

		function setActiveDrag ( fn ) {
			cancelActiveDrag ();
			active_drag = fn;
		}

		function clearActiveDrag ( fn ) {
			if (active_drag === fn) active_drag = null;
		}

		function cancelActiveDrag () {
			if (!active_drag) return ;
			var fn = active_drag;
			active_drag = null;
			fn ();
		}

		function cancelRender () {
			if (!render_raf) return ;
			w.cancelAnimationFrame ( render_raf );
			render_raf = 0;
		}

		function requestRender () {
			if (render_raf) return ;
			render_raf = w.requestAnimationFrame (function () {
				render_raf = 0;
				render ();
			});
		}

		function audioCtx () {
			var wv = app.engine && app.engine.wavesurfer;
			var ctx = wv && wv.backend && wv.backend.ac;
			if (!ctx) {
				if (!w.WaveSurferAudioContext)
					w.WaveSurferAudioContext = new (w.AudioContext || w.webkitAudioContext)();
				ctx = w.WaveSurferAudioContext;
			}
			watchAudio ( ctx );
			return ctx;
		}

		function watchAudio ( ctx ) {
			if (!ctx || ctx === ctx_watch || !ctx.addEventListener) return ;
			ctx_watch = ctx;
			ctx.addEventListener ('statechange', function () {
				if (play && ctx.state !== 'running') Pause ();
			});
		}

		function withAudio ( fn ) {
			var ctx = audioCtx ();
			var id = ++wake_id;
			if (!ctx) return ;
			if (!ctx.state || ctx.state === 'running') return fn ( ctx );
			if (!ctx.resume || ctx.state === 'closed') return ;
			ctx.resume ().then (function () {
				if (id === wake_id && ctx.state === 'running') fn ( ctx );
			}, function () {});
		}

		function logFrequencies () {
			var wv = app.engine && app.engine.wavesurfer;
			return !!(wv && wv.backend && wv.backend.logFrequencies);
		}

		function getWavePeaks ( buffer ) {
			var cache = wave_peaks ? wave_peaks.get ( buffer ) : buffer._pk_mt_peaks;
			if (cache && cache.len === buffer.length && cache.step === wave_peak_step)
				return cache;

			var data = buffer.getChannelData (0);
			var size = Math.ceil (data.length / wave_peak_step);
			var min = new Float32Array (size);
			var max = new Float32Array (size);

			for (var i = 0; i < size; ++i) {
				var from = i * wave_peak_step;
				var to = Math.min (data.length, from + wave_peak_step);
				var mn = 0;
				var mx = 0;

				for (var j = from; j < to; ++j) {
					var v = data[j];
					if (v > mx) mx = v;
					else if (v < mn) mn = v;
				}
				min[i] = mn;
				max[i] = mx;
			}

			cache = {
				len: data.length,
				step: wave_peak_step,
				min: min,
				max: max
			};
			if (wave_peaks) wave_peaks.set ( buffer, cache );
			else try { buffer._pk_mt_peaks = cache; } catch (e) {}
			return cache;
		}

		function makeTrack ( name ) {
			return {
				id: 'mt' + (track_uid++),
				name: name || (t('mt.channel_n') + track_uid),
				mute: false,
				solo: false,
				vol: 1,
				pan: 0,
				rec: false
			};
		}

		function trackColor ( id ) {
			var cl = (window.PKPal && window.PKPal ().clip) || track_colors;
			for (var i = 0; i < tracks.length; ++i)
				if (tracks[i].id === id) return cl[i % cl.length];
			return cl[0];
		}

		function cloneState () {
			return {
				track_uid: track_uid,
				clip_uid: clip_uid,
				selected_track: selected_track,
				selected_clip: selected_clip,
				cursor: cursor,
				marker: marker,
				beat_on: beat_on,
				beat_snap: beat_snap,
				beat_bpm: beat_bpm,
				beat_sig: beat_sig,
				px_per_sec: px_per_sec,
				row_h: row_h,
				master_vol: master_vol,
				xfades: cloneXfades (),
				tracks: tracks.map (function ( t ) {
					return {
						id: t.id,
						name: t.name,
						mute: t.mute,
						solo: t.solo,
						vol: t.vol,
						pan: t.pan,
						h: t.h || 1,
						rec: t.rec
					};
				}),
				clips: clips.map (function ( c ) {
					return {
						id: c.id,
						track: c.track,
						start: c.start,
						in: c.in || 0,
						out: c.out,
						fi: c.fi || 0,
						fo: c.fo || 0,
						env: cloneEnv ( c.env ),			// [新增]
						env_off: !!c.env_off,				// [新增]
						name: c.name,
						buffer: c.buffer
					};
				})
			};
		}

		function pushState ( prev, desc ) {
			scheduleAutoSave ();
			app.fireEvent ('StateRequestPush', {
				type: 'mult',
				desc: desc,
				mt: prev,
				data: app.engine.wavesurfer.backend.buffer
			});
		}

		function cloneXfades () {
			var ret = {};
			for (var k in xfades)
				if (xfades[k]) ret[k] = 1;
			return ret;
		}

		function restoreState ( state, keep_beat ) {
			if (!state) return ;
			scheduleAutoSave ();

			Stop ();
			tracks = state.tracks.map (function ( t ) {
				return {
					id: t.id,
					name: t.name,
					mute: !!t.mute,
					solo: !!t.solo,
					vol: t.vol === undefined ? 1 : t.vol,
					pan: t.pan || 0,
					h: t.h || 1,
					rec: !!t.rec
				};
			});
			clips = state.clips.map (function ( c ) {
				return {
					id: c.id,
					track: c.track,
					start: c.start || 0,
					in: c.in || 0,
					out: c.out,
					fi: c.fi || 0,
					fo: c.fo || 0,
					env: cloneEnv ( c.env ),				// [新增]
					env_off: !!c.env_off,					// [新增]
					name: c.name,
					buffer: c.buffer
				};
			});
			env_sel = env_hover = env_drag = null;			// [新增] 還原後舊的控制點物件已失效
			for (var i = 0; i < clips.length; ++i) clampClipFades ( clips[i] );
			track_uid = state.track_uid || nextNum (tracks, 'mt');
			clip_uid = state.clip_uid || nextNum (clips, 'mc');
			selected_track = state.selected_track || (tracks[0] && tracks[0].id);
			selected_clip = state.selected_clip || null;
			cursor = state.cursor || 0;
			marker = state.marker === undefined ? cursor : state.marker;
			if (!keep_beat) {
				beat_on = !!state.beat_on;
				beat_snap = beat_on && !!state.beat_snap;
				beat_bpm = cleanBpm ( state.beat_bpm === undefined ? 120 : state.beat_bpm );
				beat_sig = cleanSig ( state.beat_sig );
			}
			px_per_sec = state.px_per_sec || default_px_per_sec;
			row_h = state.row_h || default_row_h;
			master_vol = state.master_vol === undefined ? 1 : state.master_vol;
			xfades = state.xfades || {};
			cleanXfades ();
			render ();
			emitState ();
		}

		function nextNum ( arr, pref ) {
			var max = 0;
			for (var i = 0; i < arr.length; ++i) {
				var n = (arr[i].id || '').replace(pref, '') / 1;
				if (n > max) max = n;
			}
			return max + 1;
		}

		q.getState = cloneState;

		/* [修改] 改成非同步（沒有原檔的音訊要先編 FLAC）：cb ( 成功與否 ) 在完成時呼叫；回傳值只代表「有開始處理」。
		 * opts.lean：精簡專案（有原始檔的音訊只存連結，不放音訊） */
		function ExportSession ( name, cb, opts ) {
			if (!tracks.length) {
				OneUp (t('mt.msg.nothing_save'), 1200);
				cb && cb ( false );
				return false;
			}
			var st = cloneState ();
			if (app.mrk) st.markers = app.mrk.serMt ();
			return exportState ( name, st, cb, opts );
		}

		function exportState ( name, st, cb, opts ) {
			if (!app.amss || !app.amss.ExportMultitrack) {
				OneUp (t('mt.msg.save_fail'), 1400);
				cb && cb ( false );
				return false;
			}
			OneUp (tL ('mt.msg.saving', '儲存專案中…', 'Saving project…'), 1500);
			return app.amss.ExportMultitrack ( name, st, function ( ok ) {
				OneUp (ok ? t('mt.msg.saved') : t('mt.msg.save_fail'), ok ? 1000 : 1400);
				cb && cb ( !!ok );
			}, opts );
		}

		/* [新增] 「只有單軌音訊」時的存檔狀態：包成 1 軌、1 個片段（單軌標記與單軌波封都寫進去）。沒有可存的內容回傳 null */
		function singleSaveState ( name ) {
			var eng = app.engine;
			var buf = eng && eng.is_ready && eng.wavesurfer && eng.wavesurfer.backend && eng.wavesurfer.backend.buffer;
			if (!buf || !buf.length || !tracks.length) return null;
			var st = cloneState ();
			var erec = app.envui && app.envui.serialize ? app.envui.serialize () : null;		// 單軌波封（時間＝音檔來源時間，片段從 0 開始所以可直接用）
			st.tracks = st.tracks.slice (0, 1);
			st.clips = [{
				id: 'mc' + clip_uid,
				track: st.tracks[0].id,
				start: 0,
				in: 0,
				out: buf.duration,
				fi: 0,
				fo: 0,
				env: erec && erec.p && erec.p.length ? erec.p.map ( function ( a ) { return {time: a[0], val: a[1]}; } ) : null,
				env_off: erec ? !erec.u : false,
				name: eng.file_name || eng.FileName || name || 'Audio',
				buffer: buf
			}];
			st.clip_uid = clip_uid + 1;
			st.selected_track = st.tracks[0].id;
			st.selected_clip = null;
			st.markers = app.mrk ? app.mrk.serEd () : [];
			return st;
		}

		/* [新增] 儲存專案（.amss，含標記）：
		 *   - 已有多軌專案（有片段）：等同 ExportSession（單軌編輯中的片段先寫回）
		 *   - 只有單軌音訊：包成「1 軌、1 個片段」的專案；重新開啟會進多軌
		 * opts.lean：精簡專案 */
		function SaveProject ( name, cb, opts ) {
			if (clips.length) {
				if (!on) { syncEditingClip (); envFromSingle (); }		// 單軌正在編輯的片段：內容與波封先寫回
				return ExportSession ( name, cb, opts );
			}
			var st = app.amss && app.amss.ExportMultitrack ? singleSaveState ( name ) : null;
			if (!st) {
				OneUp (t('mt.msg.nothing_save'), 1200);
				cb && cb ( false );
				return false;
			}
			return exportState ( name, st, cb, opts );
		}

		/* [新增] 存檔前分析（精簡專案選項視窗用）：每份音訊會連結還是內含。沒有可存的內容回傳 null */
		function AnalyzeSave () {
			if (!app.amss || !app.amss.Analyze) return null;
			var st = null;
			if (clips.length) {
				if (!on) { syncEditingClip (); envFromSingle (); }
				st = cloneState ();
			}
			else st = singleSaveState ('');
			return st && st.clips.length ? app.amss.Analyze ( st ) : null;
		}

		/* [新增] 目前還沒連結到原檔的音訊（占位緩衝）。每份不同的音訊一筆：{ buffer, info:{link,ch,rate,len,name}, name, clips } */
		function GetMissing () {
			var A = PKAE._deps.audioSrc, out = [], seen = [], i, k;
			if (!A || !A.getMissing) return out;
			for (i = 0; i < clips.length; ++i) {
				var b = clips[i].buffer;
				if (!b) continue;
				k = seen.indexOf ( b );
				if (k >= 0) { ++out[k].clips; continue; }
				seen.push ( b );
				var m = A.getMissing ( b );
				out.push ( m ? { buffer: b, info: m, name: m.name || clips[i].name || 'Audio', clips: 1 } : { buffer: b, info: null, clips: 1 } );
			}
			return out.filter ( function ( x ) { return !!x.info; } );
		}

		function isMissingBuf ( b ) {
			var A = PKAE._deps.audioSrc;
			return !!(A && A.isMissing && b && A.isMissing ( b ));
		}

		/* 會讀取取樣的操作（單軌開啟、效果、調音…）碰到缺檔片段就擋下來，不然靜音的占位會被當成真內容寫回專案 */
		function blockMissing ( clip ) {
			if (!clip || !isMissingBuf ( clip.buffer )) return false;
			OneUp (tL ('mt.msg.missing_block', '這個片段的素材還沒連結到原檔，請先到「檔案 → 連結缺少的素材」', 'This clip\'s source file is not linked yet. Use File → Link missing media first.'), 2600);
			return true;
		}

		/* [新增] 缺檔的占位緩衝補上真音訊：片段、復原／重做紀錄、剪貼簿裡的舊緩衝一併換成新的，不產生復原步驟（這不是編輯） */
		function ReplaceBuffer ( oldb, newb ) {
			if (!oldb || !newb || oldb === newb) return 0;
			var n = 0;
			for (var i = 0; i < clips.length; ++i) {
				if (clips[i].buffer !== oldb) continue;
				clips[i].buffer = newb;
				if (clips[i].out > newb.duration) clips[i].out = newb.duration;
				++n;
			}
			if (clip_copy && clip_copy.buffer === oldb) clip_copy.buffer = newb;
			if (app.state && app.state.replaceBuffer) app.state.replaceBuffer ( oldb, newb );
			if (n) {
				scheduleAutoSave ();
				queuePlayRefresh ( true );
				render ();
				app.fireEvent ('DidUpdateMultitrack');
			}
			return n;
		}

		/* [新增] 新增空白專案：停掉自動儲存、清掉單軌與多軌的自動儲存紀錄，再用「不帶網址參數」重新載入頁面，
		 * 得到和第一次開啟一模一樣的乾淨狀態（標記、面板、復原紀錄、檔名、效果狀態都一併重置）。
		 * 原本在多軌，重新載入後自動回到（空的）多軌。呼叫前由選單負責詢問是否先儲存。 */
		function NewProject () {
			auto_on = false;
			auto_dirty = false;
			if (auto_timer) { w.clearTimeout ( auto_timer ); auto_timer = 0; }
			try { Stop (); } catch (e) {}
			try { app.fireEvent ('RequestPause'); } catch (e) {}
			var was_mt = on;
			var done = false;
			var left = 2;
			function go () {
				if (done) return ;
				done = true;
				mtFlagSet ( false );
				try { w.sessionStorage.setItem ('pk_new_mt', was_mt ? '1' : '0'); } catch (e) {}
				w.location.replace ( w.location.pathname );
			}
			function step () { if (--left <= 0) go (); }
			autoClear ( step );
			try {
				if (app.fls && app.fls.Init && app.fls.ClearAuto)
					app.fls.Init (function ( err ) {
						if (err) step (); else app.fls.ClearAuto ( step );
					});
				else step ();
			}
			catch (e) { step (); }
			w.setTimeout ( go, 2500 );		// 保險：資料庫沒回應也要照樣重新載入
		}

		/* [修改] keep：只在背景還原專案資料，不切到多軌、不清單軌復原紀錄、不跳訊息（重新整理前人在單軌時用）；
		 * edit_idx：還原後把第幾個片段接回「單軌編輯中」，單軌的「返回多軌」才會作用在原來的片段上 */
		function LoadSessionBuffer ( buf, name, keep, edit_idx ) {
			if (!app.amss || !app.amss.IsBuffer || !app.amss.IsBuffer ( buf ))
				return false;

			if (!keep) app.fireEvent ('WillDownloadFile');
			auto_hold = true;		// [新增] 解碼期間（壓縮音訊要非同步解碼）不要讓自動儲存把「還是空的」專案寫回去
			function finish ( st ) {
				try {
					if (!st) throw 0;
					editing_clip = null;
					if (!keep) {
						app.fireEvent ('StateRequestClearAll');
						Toggle ( true, true );
					}
					restoreState ( st );
					if (keep && edit_idx >= 0 && clips[edit_idx]) editing_clip = clips[edit_idx].id;	// [新增]
					if (app.mrk) app.mrk.loadMt (st.markers, false);
					app.fireEvent ('DidUpdateMultitrack');
					if (keep) updateToggleLabel ();
					else OneUp (t('mt.msg.loaded') + (name ? ': ' + app.escapeHtml (name) : ''), 1200);
					/* [新增] 精簡專案：有找不到原檔的音訊，跳出「缺少的素材」視窗（專案已經開好，缺的先是靜音占位） */
					var PL = PKAE._deps.projectLink;
					if (PL && PL.open && GetMissing ().length) w.setTimeout (function () { PL.open ( app ); }, 150);
				}
				catch (e) {
					OneUp (t('mt.msg.load_fail'), 1400);
				}
				auto_hold = false;
				if (!keep) app.fireEvent ('DidDownloadFile');
			}
			// [修改] 讀檔改走非同步解碼（含壓縮音訊的新格式）；沒有非同步版（舊程式）就退回同步版
			if (app.amss.DecodeMultitrackAsync)
				app.amss.DecodeMultitrackAsync ( buf, finish, function () { finish ( null ); });
			else
				finish ( app.amss.DecodeMultitrack ( buf ) );
			return true;
		}

		/* ---- 多軌自動儲存 ----
		 * 編輯後 3 秒（播放／錄音中順延）把整個多軌專案編成 .amss 存進 IndexedDB，
		 * 下次開啟時詢問是否還原。使用獨立資料庫，不影響單軌的自動儲存。 */
		var AUTO_DB = 'soundit-mt-autosave';
		var auto_on = false;
		var auto_dirty = false;
		var auto_hold = false;
		var auto_busy = false;
		var auto_timer = 0;

		/* [新增] 記住「重新整理前是不是在多軌模式」：下次開啟直接回到多軌並還原專案，不再先進單軌、再問要不要還原 */
		var MT_FLAG = 'pk_mt_mode';
		function mtFlagGet () {
			try { return w.localStorage.getItem ( MT_FLAG ) === '1'; } catch (e) { return false; }
		}
		function mtFlagSet ( v ) {
			try { w.localStorage.setItem ( MT_FLAG, v ? '1' : '0' ); } catch (e) {}
		}

		function zhUI () {
			return /^zh/i.test ( (PKLocale.getLang && PKLocale.getLang ()) || '' );
		}

		function autoOpen ( cb ) {
			var req;
			try {
				req = w.indexedDB.open ( AUTO_DB, 1 );
			}
			catch (e) {
				cb ( null );
				return ;
			}
			req.onupgradeneeded = function () {
				req.result.createObjectStore ('s');
			};
			req.onsuccess = function () { cb ( req.result ); };
			req.onerror = req.onblocked = function () { cb ( null ); };
		}

		function autoPut ( rec, cb ) {
			autoOpen (function ( db ) {
				if (!db) { cb && cb ( false ); return ; }
				try {
					var tx = db.transaction ('s', 'readwrite');
					tx.objectStore ('s').put ( rec, 'current' );
					tx.oncomplete = function () { db.close (); cb && cb ( true ); };
					tx.onerror = tx.onabort = function () { db.close (); cb && cb ( false ); };
				}
				catch (e) { db.close (); cb && cb ( false ); }
			});
		}

		function autoGet ( cb ) {
			autoOpen (function ( db ) {
				if (!db) { cb ( null ); return ; }
				try {
					var req = db.transaction ('s').objectStore ('s').get ('current');
					req.onsuccess = function () { db.close (); cb ( req.result || null ); };
					req.onerror = function () { db.close (); cb ( null ); };
				}
				catch (e) { db.close (); cb ( null ); }
			});
		}

		function autoClear ( cb ) {
			autoOpen (function ( db ) {
				if (!db) { cb && cb (); return ; }
				try {
					var tx = db.transaction ('s', 'readwrite');
					tx.objectStore ('s').delete ('current');
					tx.oncomplete = tx.onerror = tx.onabort = function () { db.close (); cb && cb (); };
				}
				catch (e) { db.close (); cb && cb (); }
			});
		}

		function scheduleAutoSave () {
			if (!auto_on) return ;
			auto_dirty = true;
			if (auto_timer) w.clearTimeout ( auto_timer );
			auto_timer = w.setTimeout ( runAutoSave, 3000 );
		}

		function runAutoSave () {
			auto_timer = 0;
			if (!auto_dirty) return ;
			if (auto_busy || auto_hold || play || rec) {
				auto_timer = w.setTimeout ( runAutoSave, 3000 );
				return ;
			}
			// 專案被清空：同步清掉自動儲存，避免下次還原已刪除的內容
			if (!clips.length) {
				auto_dirty = false;
				autoClear ();
				return ;
			}
			if (!app.amss || !app.amss.EncodeMultitrack) return ;

			var st = null;
			try {
				st = cloneState ();
				if (app.mrk) st.markers = app.mrk.serMt ();
			}
			catch (e) { st = null; }
			if (!st) return ;

			// [修改] 改成非同步編碼：有原檔的音訊直接放原檔位元組、其餘編成 FLAC（同一份音訊只編一次，之後沿用），自動儲存不再是數百 MB
			auto_busy = true;
			auto_dirty = false;
			var count = clips.length;
			var ed = editing_clip ? clips.indexOf ( findClip ( editing_clip ) ) : -1;		// [新增] 一併記下「正在單軌編輯的片段」是第幾個，重新整理後才接得回「返回多軌」
			var enc_fn = app.amss.EncodeMultitrackAsync ?
				function ( cb ) { app.amss.EncodeMultitrackAsync ( st, cb ); } :
				function ( cb ) { var b = null; try { b = app.amss.EncodeMultitrack ( st ); } catch (e) {} cb ( b ); };
			enc_fn ( function ( blob ) {
				if (!blob) { auto_busy = false; return ; }
				var r = new FileReader ();
				r.onload = function () {
					autoPut ({buf: r.result, time: Date.now (), clips: count, edit: ed}, function ( ok ) {
						auto_busy = false;
						if (!ok) auto_dirty = true;
						if (auto_dirty) scheduleAutoSave ();
					});
				};
				r.onerror = function () {
					auto_busy = false;
					auto_dirty = true;
				};
				r.readAsArrayBuffer ( blob );
			});
		}

		function askAutoRestore ( rec ) {
			var zh = zhUI ();
			var when = '';
			try { when = new Date ( rec.time ).toLocaleString (); } catch (e) {}
			var done = false;
			function finish () {
				if (done) return ;
				done = true;
				auto_on = true;
			}
			if (!w.PKSimpleModal || !app.ui) { finish (); return ; }

			new PKSimpleModal ({
				title : zh ? '還原多軌專案' : 'Restore multitrack project',
				clss  : 'pk_modal_anim pk_fnt10',
				ondestroy : function () {
					app.ui.InteractionHandler.on = false;
					app.ui.KeyHandler.removeCallback ('modalTempErr');
					finish ();
				},
				buttons : [
					{
						title : zh ? '還原' : 'Restore',
						callback : function ( q ) {
							LoadSessionBuffer ( rec.buf, zh ? '自動儲存' : 'Autosave' );
							q.Destroy ();
						}
					},
					{
						title : zh ? '捨棄' : 'Discard',
						callback : function ( q ) {
							autoClear ();
							q.Destroy ();
						}
					}
				],
				body : '<p>' + (zh ?
					'偵測到上次尚未儲存的多軌專案（' + rec.clips + ' 個片段' + (when ? '，' + when : '') + '）。要還原嗎？' :
					'An unsaved multitrack project was found (' + rec.clips + ' clips' + (when ? ', ' + when : '') + '). Restore it?') + '</p>',
				setup : function ( q ) {
					app.ui.InteractionHandler.checkAndSet ('modal');
					app.ui.KeyHandler.addCallback ('modalTempErr', function () {
						q.Destroy ();
					}, [27]);
				}
			}).Show ();
		}

		function autoRestoreCheck ( tries ) {
			if (!app.ui || !app.ui.InteractionHandler || !app.engine) {
				if ((tries || 0) < 20) w.setTimeout (function () { autoRestoreCheck ( (tries || 0) + 1 ); }, 500);
				return ;
			}
			if (w.location.href.indexOf ('local=') !== -1) { auto_on = true; return ; }
			autoGet (function ( rec ) {
				if (!rec || !rec.buf || !app.amss || !app.amss.IsBuffer ||
					!app.amss.IsBuffer ( rec.buf ) || clips.length)
				{
					auto_on = true;
					return ;
				}
				/* [新增] 重新整理前就在多軌模式：直接還原並留在多軌，不再詢問（不是從多軌離開才問） */
				if (mtFlagGet ()) {
					LoadSessionBuffer ( rec.buf, zhUI () ? '自動儲存' : 'Autosave' );
					auto_on = true;
					return ;
				}
				/* [修改] 重新整理前人在單軌：不再詢問，背景靜默還原專案資料（留在單軌，並接回正在編輯的片段） */
				LoadSessionBuffer ( rec.buf, '', true, typeof rec.edit === 'number' ? rec.edit : -1 );
				auto_on = true;
				});
		}

		d.addEventListener ('visibilitychange', function () {
			if (d.visibilityState === 'hidden' && auto_dirty && auto_on && !auto_busy && !play && !rec) {
				if (auto_timer) w.clearTimeout ( auto_timer );
				runAutoSave ();
			}
		});
		w.setTimeout ( autoRestoreCheck, mtFlagGet () ? 300 : 2000 );		// [修改] 要直接回多軌時提早做，畫面不會先閃過單軌

		function LoadSessionFiles ( files ) {
			return !!(app.amss &&
				app.amss.ReadFile &&
				app.amss.ReadFile (files && files[0], function ( b, n ) {
					if (!LoadSessionBuffer ( b, n ))
						OneUp (t('mt.msg.load_fail'), 1400);
				}));
		}

		function duration () {
			var dur = 30;
			for (var i = 0; i < clips.length; ++i) {
				var c = clips[i];
				dur = Math.max (dur, c.start + clipLen ( c ) + 2);
			}
			return dur;
		}

		function publishDuration ( force ) {
			var dur = duration ();
			if (force || Math.abs (dur - published_duration) > 0.001) {
				published_duration = dur;
				app.fireEvent ('DidUpdateLen', dur);
			}
			return dur;
		}

		function hasClips () {
			return !!clips.length;
		}

		function clampTime ( time ) {
			return Math.max (0, Math.min (duration (), time || 0));
		}

		function clipIn ( clip ) {
			return clip.in || 0;
		}

		function clipOut ( clip ) {
			return clip.out === undefined ? clip.buffer.duration : clip.out;
		}

		function clipLen ( clip ) {
			return Math.max (0.01, clipOut (clip) - clipIn (clip));
		}

		function findTrack ( id ) {
			for (var i = 0; i < tracks.length; ++i)
				if (tracks[i].id === id) return tracks[i];
			return null;
		}

		function findClip ( id ) {
			for (var i = 0; i < clips.length; ++i)
				if (clips[i].id === id) return clips[i];
			return null;
		}

		function activeTrack () {
			for (var i = 0; i < tracks.length; ++i)
				if (tracks[i].rec) return tracks[i];
			return null;
		}

		function hasSolo () {
			return hasTrackFlag ( 'solo' );
		}

		function hasTrackFlag ( flag ) {
			for (var i = 0; i < tracks.length; ++i)
				if (tracks[i][flag]) return true;
			return false;
		}

		function trackAudible ( track, solo ) {
			if (!track || track.mute) return false;
			return solo ? track.solo : true;
		}

		function trackGain ( track, solo ) {
			return trackAudible ( track, solo ) ?
				(track.vol === undefined ? 1 : track.vol) :
				0;
		}

		function trackHeight ( track ) {
			return Math.max (min_track_h, Math.min (max_track_h,
				row_h * (track && track.h ? track.h : 1)));
		}

		function trackTop ( id ) {
			var top = 0;
			for (var i = 0; i < tracks.length; ++i) {
				if (tracks[i].id === id) return top;
				top += trackHeight ( tracks[i] );
			}
			return top;
		}

		function trackIndexAt ( y ) {
			var top = 0;
			for (var i = 0; i < tracks.length; ++i) {
				top += trackHeight ( tracks[i] );
				if (y < top) return i;
			}
			return Math.max (0, tracks.length - 1);
		}

		function tracksHeight () {
			var h = 0;
			for (var i = 0; i < tracks.length; ++i)
				h += trackHeight ( tracks[i] );
			return h;
		}

		function formatTime ( val ) {
			if (app.ui && app.ui.formatTime) return app.ui.formatTime ( val );
			var s = val >> 0;
			var m = (s / 60) >> 0;
			s = s % 60;
			return m + ':' + (s < 10 ? '0' : '') + s;
		}

		function blurActive () {
			var ae = d.activeElement;
			if (ae && /INPUT|TEXTAREA|SELECT/.test ( ae.tagName || '' ))
				ae.blur ();
		}

		function focusMain () {
			blurActive ();
			if (main) main.focus ();
		}

		function emitEditorState () {
			var wv = app.engine && app.engine.wavesurfer;
			var dur = wv && wv.getDuration ? wv.getDuration () : 0;
			if (!wv) return ;
			app.fireEvent ('DidUpdateLen', dur);
			if (wv.regions && wv.regions.list[0])
				app.fireEvent ('DidCreateRegion', wv.regions.list[0]);
			else
				app.fireEvent ('DidDestroyRegion');
			app.fireEvent ('DidAudioProcess', [
				wv.getCurrentTime ? wv.getCurrentTime () : 0,
				null,
				w.performance.now ()
			]);
			app.fireEvent ('DidZoom', [
				wv.ZoomFactor || 1,
				((wv.LeftProgress || 0) / Math.max (0.0001, dur)) * 100,
				wv.params && wv.params.verticalZoom
			]);
		}

		function refreshEditorView () {
			var wv = app.engine && app.engine.wavesurfer;
			w.requestAnimationFrame (function () {
				if (IsOn ()) return ;
				app.fireEvent ('RequestResize');
				app.engine && app.engine.is_ready && wv && wv.drawBuffer && wv.drawBuffer ();
				w.requestAnimationFrame (function () {
					var r = wv && wv.regions && wv.regions.list[0];
					if (!IsOn ()) r && r.updateRender && r.updateRender ();
				});
			});
		}

		function emitState () {
			updatePlayhead ();
			publishDuration ( true );
			if (region) app.fireEvent ('DidCreateRegion', region);
			else app.fireEvent ('DidDestroyRegion');
			app.fireEvent ('DidSetLoop', region && region.loop);
			if (selected_clip) app.fireEvent ('DidSelectClip', findClip ( selected_clip ));
			else app.fireEvent ('DidDeselectClip');
			app.fireEvent ('DidAudioProcess', [cursor, null, w.performance.now ()]);
			fireZoom ();
			app.fireEvent ('DidUpdateMultitrack');
		}

		function build () {
			var footer = app.el.getElementsByClassName ('pk_ftr')[0];
			el = d.createElement ('div');
			el.className = 'pk_mt pk_noselect';
			el.innerHTML =
				'<div class="pk_mt_side">' +
					'<div class="pk_mt_head"></div>' +
					'<div class="pk_mt_tracks_wrap"><div class="pk_mt_tracks"></div></div>' +
				'</div>' +
				'<div class="pk_mt_main">' +
					'<div class="pk_mt_ruler"></div>' +
					'<div class="pk_mt_lanes"></div>' +
					'<div class="pk_tmpMsg pk_mt_empty">' + PKLocale.t('empty.drag_drop') +
					'<a>' + PKLocale.t('empty.sample_link') + '</a></div>' +
					'<div class="pk_mt_region wavesurfer-region"></div>' +
					'<div class="pk_mt_playhead"></div>' +
					'<div class="pk_mt_marker"></div>' +
				'</div>';

			app.el.insertBefore ( el, footer );

			tracks_wrap = el.getElementsByClassName ('pk_mt_tracks_wrap')[0];
			tracks_el = el.getElementsByClassName ('pk_mt_tracks')[0];
			main = el.getElementsByClassName ('pk_mt_main')[0];
			main.tabIndex = -1;
			ruler = el.getElementsByClassName ('pk_mt_ruler')[0];
			lanes = el.getElementsByClassName ('pk_mt_lanes')[0];
			empty_el = el.getElementsByClassName ('pk_mt_empty')[0];
			region_el = el.getElementsByClassName ('pk_mt_region')[0];
			region_vis = d.createElement ('div');		// [新增]
			region_vis.className = 'pk_mt_region_vis';
			main.insertBefore ( region_vis, region_el.nextSibling );
			playhead = el.getElementsByClassName ('pk_mt_playhead')[0];
			marker_el = el.getElementsByClassName ('pk_mt_marker')[0];
			if (app.mrk) app.mrk.mt (main, ruler, function () { return px_per_sec; }, function () { return on; });
			buildHeader ();
			addRegionHandles ();
			empty_el.getElementsByTagName ('a')[0].onclick = function ( e ) {
				e.preventDefault ();
				addURL ( (window.PKSampleURL ? window.PKSampleURL () : 'https://gnisew.github.io/holo/gisu/' + (1 + Math.floor (Math.random () * 14600)) + '.mp3'), 'Sample File' );
			};
			main.addEventListener ('wheel', wheelZoom, {passive:false});
			el.addEventListener ('gesturestart', gestureStart, {passive:false,capture:true});
			el.addEventListener ('gesturechange', gestureChange, {passive:false,capture:true});
			el.addEventListener ('gestureend', gestureEnd, {passive:false,capture:true});
			el.addEventListener ('touchstart', touchZoomStart, {passive:false,capture:true});
			el.addEventListener ('touchend', touchZoomEnd, true);
			el.addEventListener ('touchcancel', touchZoomEnd, true);
			main.addEventListener ('scroll', syncScroll, false);
			main.addEventListener ('mousemove', hoverTime, false);
			bindDown ( main, mainDown );
			buildClipContext ();
			main.addEventListener ('contextmenu', function ( e ) {
				if (w.performance.now () - env_rc_time < 800) {		// [新增] 右鍵刪除波封點後，不開右鍵選單
					e.preventDefault ();
					return ;
				}
				if (!hasClips ()) return ;
				if (skip_context) {
					skip_context = false;
					e.preventDefault ();
					return ;
				}
				if (pan_dragged) {
					pan_dragged = false;
					e.preventDefault ();
					return ;
				}
				if (!openClipContext ( e ) && !openLaneContext ( e ))
					e.preventDefault ();
			}, false);
			tracks_wrap.addEventListener ('scroll', syncTrackScroll, false);

			attachToolbarButton ();
			attachBeatToolbar ();
			attachToolButton ();		// [新增]
			render ();
		}

		function buildHeader () {
			var head = el.getElementsByClassName ('pk_mt_head')[0];
			var label = d.createElement ('span');
			var add = makeButton ('+', t('mt.add_channel'), false, 'pk_mt_add');

			label.textContent = t('mt.channels');
		btn_clear_mute = makeButton ('M', t('mt.clear_mute'), false, 'pk_mt_clear pk_mt_mute pk_inact');
			btn_clear_solo = makeButton ('S', t('mt.clear_solo'), false, 'pk_mt_clear pk_mt_solo pk_inact');

			add.onclick = function () { addTrack (); };
			btn_clear_mute.onclick = function ( e ) {
				e.stopPropagation ();
				clearTrackFlag ( 'mute', tDesc ('mt.desc.clear_mute', 'Clear Mute') );
			};
			btn_clear_solo.onclick = function ( e ) {
				e.stopPropagation ();
				clearTrackFlag ( 'solo', tDesc ('mt.desc.clear_solo', 'Clear Solo') );
			};

			head.appendChild ( add );
			head.appendChild ( label );
			head.appendChild ( btn_clear_mute );
			head.appendChild ( btn_clear_solo );
		}

		function addTrack ( index ) {
			var prev = cloneState ();
			var tr = makeTrack ();
			tr.name = t('mt.channel_n') + (tracks.length + 1);
			if (index === undefined) tracks.push ( tr );
			else tracks.splice ( Math.max (0, Math.min (index, tracks.length)), 0, tr );
			selected_track = tr.id;
			pushState ( prev, t('mt.desc.add_channel') );
			render ();
			scrollTrackIntoView ( tr.id );
			app.fireEvent ('DidUpdateMultitrack');
		}

		function attachToolbarButton () {
			var actions = app.el.getElementsByClassName ('pk_hdr')[0];
			if (!actions) return ;

			btn_toggle = d.createElement ('button');
			btn_toggle.setAttribute ('tabIndex', -1);
			btn_toggle.className = 'pk_mt_topbtn';
			btn_toggle.innerHTML = t('mt.toggle');
			btn_toggle.title = /^zh/i.test ( (PKLocale.getLang && PKLocale.getLang ()) || '' ) ? '快捷鍵：E' : 'Shortcut: E';
			btn_toggle.onclick = function () {
				Toggle ();
				this.blur ();
			};
			actions.appendChild ( btn_toggle );

		}

		function attachBeatToolbar () {
			var toolbar = app.el.getElementsByClassName ('pk_tb')[0];
			var sel = toolbar && toolbar.getElementsByClassName ('pk_selection')[0];
			if (!toolbar) return ;

			beat_bar = d.createElement ('div');
			beat_bar.className = 'pk_mtbeat';
		btn_beat = makeButton (t('mt.beat'), t('mt.toggle_beat'), beat_on, 'pk_btn pk_mtbeat_btn');
			btn_snap = makeButton (t('mt.snap'), t('mt.snap_beat'), false, 'pk_btn pk_mtbeat_btn pk_mtbeat_snap');
			btn_sig = makeButton (beat_sig, t('mt.time_sig'), false, 'pk_btn pk_mtbeat_sig');
			bpm_input = d.createElement ('input');
			var lbl = d.createElement ('b');

			bpm_input.className = 'pk_mtbeat_bpm pk_bpm';
			bpm_input.type = 'text';
			bpm_input.inputMode = 'numeric';
			bpm_input.pattern = '[0-9]*';
			bpm_input.title = 'BPM';
			bpm_input.value = beat_bpm;
			lbl.textContent = 'BPM';

			btn_beat.onclick = function ( e ) {
				e.stopPropagation ();
				setBeatOn ( !beat_on );
				this.blur ();
			};
			btn_snap.onclick = function ( e ) {
				e.stopPropagation ();
				if (beat_on) setBeatSnap ( !beat_snap );
				this.blur ();
			};
			btn_sig.onclick = function ( e ) {
				e.stopPropagation ();
				cycleBeatSig ();
				this.blur ();
			};
			bpm_input.onmousedown = stopTrackInputEvent;
			bpm_input.onclick = stopTrackInputEvent;
			bpm_input.onkeydown = function ( e ) {
				e.stopPropagation ();
				if (e.keyCode === 13) bpm_input.blur ();
				if (e.metaKey || e.ctrlKey || e.altKey || e.key.length > 1) return ;
				if (!/[0-9]/.test ( e.key )) e.preventDefault ();
			};
			bpm_input.oninput = function () {
				var clean = bpm_input.value.replace (/\D/g, '');
				if (bpm_input.value !== clean) bpm_input.value = clean;
				var val = parseFloat ( clean );
				if (val > 0) setBeatBpm ( val, true );
				syncBpmRange ();
			};
			bpm_input.onchange = function () { setBeatBpm ( bpm_input.value ); };
			bpm_input.onblur = function () { setBeatBpm ( bpm_input.value ); };
			bpm_input.onfocus = showBpmRange;

			beat_bar.appendChild ( btn_beat );
			beat_bar.appendChild ( btn_snap );
			beat_bar.appendChild ( bpm_input );
			beat_bar.appendChild ( lbl );
			beat_bar.appendChild ( btn_sig );
			if (sel && sel.nextSibling) toolbar.insertBefore ( beat_bar, sel.nextSibling );
			else toolbar.appendChild ( beat_bar );
			updateBeatUI ();
		}

		/* ========== [新增] 拖曳工具：手型／選取 ==========
		 * 手型（預設）：左鍵拖曳＝移動畫面；Shift＋拖曳＝選取範圍。
		 * 選取：左鍵拖曳＝選取範圍；Shift＋拖曳＝手型。
		 * 尺規上一律是選取範圍；右鍵拖曳一律是移動畫面；選取模式下，clip 頂端 14px 仍可拖曳移動 clip。 */
		var CLIP_GRIP_PX = 14;

		function attachToolButton () {
			try { if (w.localStorage.getItem ('pk_mt_tool') === 'select') mt_tool = 'select'; } catch (e) {}
			try { var wm = w.localStorage.getItem ('pk_mt_wheel'); if (wm === 'h' || wm === 'z') mt_wheel = wm; } catch (e) {}
			var reset = app.el.getElementsByClassName ('pk_zoom_reset')[0];
			if (reset && reset.parentNode) {
				btn_tool = d.createElement ('button');
				btn_tool.type = 'button';
				btn_tool.tabIndex = -1;
				btn_tool.className = 'pk_btn pk_mt_tool';
				btn_tool.onclick = function ( e ) {
					e.stopPropagation ();
					setTool ( mt_tool === 'select' ? 'hand' : 'select' );
					this.blur ();
				};
				reset.parentNode.insertBefore ( btn_tool, reset.nextSibling );
			}
			syncToolUI ();
		}

		function syncToolUI () {
			var sel = mt_tool === 'select';
			app.el.classList[sel ? 'add' : 'remove'] ('pk_mt_tool_sel');
			if (!btn_tool) return ;
			var tip = sel
				? tL ('mt.tool.select_tip', '選取：拖曳選取範圍（Shift＋拖曳＝手型）', 'Select: drag to select a range (Shift+drag = Hand)')
				: tL ('mt.tool.hand_tip', '手型：拖曳移動畫面（Shift＋拖曳＝選取範圍）', 'Hand: drag to pan (Shift+drag = Select range)');
			btn_tool.textContent = sel ? 'I' : '\u270B';
			btn_tool.classList[sel ? 'add' : 'remove'] ('on');
			btn_tool.setAttribute ('aria-pressed', sel ? 'true' : 'false');
			btn_tool.setAttribute ('aria-label', tip);
			addTip ( btn_tool, tip );
		}

		function setTool ( val ) {
			val = val === 'select' ? 'select' : 'hand';
			if (val === mt_tool) {
				syncToolUI ();
				return true;
			}
			mt_tool = val;
			try { w.localStorage.setItem ('pk_mt_tool', val); } catch (e) {}
			syncToolUI ();
			app.fireEvent ('DidMtTool', val);
			return true;
		}

		/* [新增] 滾輪模式：上下滾動 → 左右滾動 → 縮放 → 回到上下滾動（Ctrl＋滾輪＝縮放、Alt＋滾輪＝音軌高度，不受影響） */
		function setWheel ( val ) {
			val = val === 'h' || val === 'z' ? val : 'v';
			mt_wheel = val;
			try { w.localStorage.setItem ('pk_mt_wheel', val); } catch (e) {}
			app.fireEvent ('DidMtWheel', val);
			return true;
		}

		function cycleWheel () {
			return setWheel ( mt_wheel === 'v' ? 'h' : (mt_wheel === 'h' ? 'z' : 'v') );
		}

		/* 這次按下要不要當「選取範圍」：選取工具且沒按 Shift，或手型工具且按著 Shift。尺規上永遠是選取 */
		function useSelectDrag ( e ) {
			return isRulerEvent ( e ) || ((mt_tool === 'select') !== !!e.shiftKey);
		}

		function clipGrip ( e, ce ) {
			return e.clientY - ce.getBoundingClientRect ().top < CLIP_GRIP_PX;
		}

		function showBpmRange () {
			if (!bpm_input || bpm_range) return ;
			bpm_range = d.createElement ('div');
			bpm_range.className = 'pk_pgeq_freq pk_bpm pk_mtbeat_rng';
			bpm_range.innerHTML = '<div class="pk_arr"></div><input type="range" min="20" max="300" class="pk_horiz pk_bpm" step="1" value="' + beat_bpm + '">';

			var rng = bpm_range.getElementsByClassName ('pk_horiz')[0];
			rng.oninput = function () {
				if (bpm_input.value != this.value) bpm_input.value = this.value;
				setBeatBpm ( this.value, true );
			};
			rng.onchange = function () { setBeatBpm ( this.value ); };

			d.body.appendChild ( bpm_range );
			bpm_input.setAttribute ('data-open', '1');
			placeBpmRange ();

			bpm_range_down = function ( e ) {
				if (!e.target.classList || !e.target.classList.contains ('pk_bpm'))
					closeBpmRange ();
			};
			d.addEventListener ('mousedown', bpm_range_down, false);
			w.addEventListener ('resize', closeBpmRange, false);
		}

		function syncBpmRange () {
			var rng = bpm_range && bpm_range.getElementsByClassName ('pk_horiz')[0];
			if (rng && rng.value != beat_bpm) rng.value = beat_bpm;
		}

		function placeBpmRange () {
			if (!bpm_range || !bpm_input) return ;
			var r = bpm_input.getBoundingClientRect ();
			var wdt = 262;
			bpm_range.style.position = 'fixed';
			bpm_range.style.left = Math.max (8, Math.min (w.innerWidth - wdt - 8, r.left + r.width / 2 - wdt / 2)) + 'px';
			bpm_range.style.top = (r.bottom + 8) + 'px';
		}

		function closeBpmRange () {
			if (!bpm_range) return ;
			if (bpm_range.parentNode) bpm_range.parentNode.removeChild ( bpm_range );
			bpm_range = null;
			if (bpm_input) bpm_input.removeAttribute ('data-open');
			if (bpm_range_down) {
				d.removeEventListener ('mousedown', bpm_range_down);
				bpm_range_down = null;
			}
			w.removeEventListener ('resize', closeBpmRange);
		}

		function IsOn () {
			return on || app.el.classList.contains ('pk_mt_on');
		}

		// 單軌 -> 多軌：把單軌目前載入的音檔放進多軌（尚未被任何片段使用時）
		function importEngineAudio () {
			var eng = app.engine;
			var wv = eng && eng.wavesurfer;
			var buf = wv && wv.backend && wv.backend.buffer;
			if (!buf || !eng.is_ready || !buf.length) return false;

			if (editing_clip && findClip ( editing_clip )) return false;
			for (var i = 0; i < clips.length; ++i)
				if (clips[i].buffer === buf) return false;

			var prev = cloneState ();
			var targets = emptyTracks ( selected_track );
			var track = targets[0];
			if (!track) {
				track = makeTrack ( t('mt.channel_n') + (tracks.length + 1) );
				tracks.push ( track );
			}

			var clip = makeClip ( track.id, 0, buf, eng.file_name || eng.FileName || 'Audio' );
			clips.push ( clip );
			editing_clip = clip.id;
			selected_track = track.id;
			selected_clip = null;
			pushState ( prev, t('mt.desc.add_clip') );
			queuePlayRefresh ( true );
			app.fireEvent ('DidUpdateMultitrack');
			return true;
		}

		function backLabel () {
			var lang = (PKLocale.getLang && PKLocale.getLang ()) || '';
			return /^zh/i.test ( lang ) ? '&#8592; 返回多軌' : '&#8592; Multitrack';
		}

		// 單軌編輯中的片段 → 按鈕顯示「返回多軌」；其餘維持原標籤
		function updateToggleLabel () {
			if (!btn_toggle) return ;
			var editing = !IsOn () && editing_clip && findClip ( editing_clip );
			btn_toggle.innerHTML = editing ? backLabel () : t('mt.toggle');
			btn_toggle.classList[editing ? 'add' : 'remove'] ('pk_back');
		}

		/* [新增] 單軌 ⇄ 多軌 波封同步：以 clip.env 為唯一來源。
		 * 兩邊的時間座標相同（音檔來源秒數），所以不用換算。
		 * 進單軌：clip.env → envui 的控制點；離開單軌：envui 的控制點 → clip.env（自動寫回，可復原）。 */
		function envToSingle ( clip ) {
			var ui = app.envui;
			if (!clip || !ui || !ui.restore || !clip.env || !clip.env.length) return ;
			ui.restore ({
				p: clip.env.map ( function ( x ) { return [ x.time, x.val ]; } ),
				u: clip.env_off ? 0 : 1,
				l: 1
			});
		}

		function envFromSingle () {
			var ui = app.envui, clip = editing_clip && findClip ( editing_clip );
			if (!ui || !ui.serialize || !clip) return ;
			var rec = ui.serialize ();
			var next = rec ? rec.p.map ( function ( a ) { return {time: a[0], val: a[1]}; } ) : null;
			var off = rec ? !rec.u : false;
			/* serialize 會四捨五入（時間 4 位、增益 5 位），比對時把原本的也照同樣方式處理，才不會每次來回都多一筆復原紀錄 */
			var cur = clip.env && clip.env.length ? clip.env.map ( function ( x ) { return {time: +x.time.toFixed ( 4 ), val: +x.val.toFixed ( 5 )}; } ) : null;
			if (JSON.stringify ( next ) === JSON.stringify ( cur ) && off === !!clip.env_off) return ;	// 沒變就不推復原紀錄
			var prev = cloneState ();
			clip.env = next;
			clip.env_off = off;
			if (clip.env) fixEnv ( clip );
			commitEnv ( prev, tL ('mt.desc.env_edit', '編輯波封', 'Edit Envelope') );
		}

		/* [新增] 決定「切到單軌」要開哪個片段（由上而下依序）：
		 * 1. 目前選取的片段  2. 選取軌道上、播放游標所在的片段
		 * 3. 選取軌道上時間最前的片段  4. 上次編輯的片段  5. 第一個片段 */
		function pickClipForSingle () {
			var c = selected_clip && findClip ( selected_clip );
			if (c) return c;
			var best = null, i;
			for (i = 0; i < clips.length; ++i) {
				c = clips[i];
				if (c.track !== selected_track || isMissingBuf ( c.buffer )) continue;
				if (cursor >= c.start && cursor < clipEnd ( c )) return c;
				if (!best || c.start < best.start) best = c;
			}
			var fb = (editing_clip && findClip ( editing_clip )) || clips[0] || null;
			return best || (fb && !isMissingBuf ( fb.buffer ) ? fb : null);
		}

		function Toggle ( force, skip_import ) {
			var was_on = IsOn ();
			var next = force === undefined ? !was_on : !!force;

			// 單軌 → 多軌：先把單軌音檔/編輯結果寫回多軌（此時 on 仍為 false）
			if (next && !was_on && !skip_import) {
				importEngineAudio ();
				syncEditingClip ();
				envFromSingle ();		// [新增] 單軌的波封自動寫回片段
			}

			on = next;
			mtFlagSet ( on );		// [新增]
			if (!on) { env_edit = false; app.el.classList.remove ('pk_mt_envedit'); }		// [新增] 離開多軌就結束波封編輯
			app.el.classList[on ? 'add' : 'remove'] ('pk_mt_on');
			app.fireEvent ('DidMtWheel', mt_wheel);		// [新增] 讓左下角滾輪鈕換成多軌／單軌的外觀
			if (btn_toggle) btn_toggle.classList[on ? 'add' : 'remove'] ('pk_act');

			if (!on) {
				cancelRender ();
				if (beat_raf) {
					w.cancelAnimationFrame ( beat_raf );
					beat_raf = 0;
				}
				closeBpmRange ();
				cancelActiveDrag ();
				stopFxPreview ( true );
				Stop ();
				HideMixer ();
				emitEditorState ();
			}
			else {
				// 回到多軌時，選取剛編輯過的片段
				var edited = editing_clip && findClip ( editing_clip );
				if (edited) {
					selected_track = edited.track;
					selected_clip = edited.id;
				}
				app.engine.wavesurfer.pause ();
				if (!did_init_zoom) {
					did_init_zoom = true;
					resetHorizontalZoom ();
				}
				main.scrollTop = 0;
				tracks_wrap.scrollTop = 0;
				render ();
				emitState ();
			}
			updateToggleLabel ();
			if (on) app.fireEvent ('RequestResize');
			else {
				refreshEditorView ();
				/* [新增] 從多軌切回單軌時若單軌沒有東西可編輯（例如重新整理後直接還原多軌），
				 * 自動把選取的片段（沒選就第一個）載入單軌，避免看到空白畫面 */
				/* [修改] 原本只在「單軌沒東西」時才載入；現在按鈕／E 鍵（force 未指定）切回單軌時，
				 * 一律依 pickClipForSingle() 開啟選取的片段，不再沿用上次編輯的片段。
				 * 與單軌目前片段相同就不重載（保留編輯狀態）；程式內部呼叫 Toggle(false) 維持舊行為。 */
				if (was_on && !opening_single && clips.length && (force === undefined || !editing_clip)) {
					var pick = pickClipForSingle ();
					if (pick && (pick.id !== editing_clip || !findClip ( editing_clip ))) {
						opening_single = true;
						try { loadClip ( pick ); } finally { opening_single = false; }
					}
				}
			}
		}

		function syncScroll () {
			if (!main) return ;
			if (!scroll_sync && tracks_wrap && tracks_wrap.scrollTop !== main.scrollTop) {
				scroll_sync = true;
				tracks_wrap.scrollTop = main.scrollTop;
				scroll_sync = false;
			}
			if (main.scrollLeft !== ruler_left) {
				redrawRuler ();
				fireZoom ();
			}
			requestBeatGrid ();
			scheduleWaveRefresh ();		// [新增] 捲動後補畫新進入畫面的波形
		}

		function syncTrackScroll () {
			if (!main || !tracks_wrap || scroll_sync) return ;
			scroll_sync = true;
			main.scrollTop = tracks_wrap.scrollTop;
			scroll_sync = false;
			requestBeatGrid ();
		}

		function panView ( x, y ) {
			main.scrollLeft += x || 0;
			main.scrollTop += y || 0;
			clampScroll ();
			syncScroll ();
		}

		function addTip ( el, text ) {
			var s = d.createElement ('span');
			s.textContent = text;
			el.appendChild ( s );
		}

		function makeButton ( text, title, active, cls ) {
			var b = d.createElement ('button');
			b.type = 'button';
			b.tabIndex = -1;
			b.className = (cls || '') + (active ? ' pk_act' : '');
			b.appendChild ( d.createTextNode ( text ) );
			addTip ( b, title );
			return b;
		}

		function addRegionHandles () {
			var l = d.createElement ('handle');
			var r = d.createElement ('handle');
			l.className = 'wavesurfer-handle wavesurfer-handle-start';
			r.className = 'wavesurfer-handle wavesurfer-handle-end';
			region_el.appendChild ( l );
			region_el.appendChild ( r );
			bindDown ( region_el, startRegionEdit );
			region_el.ondblclick = passRegionEventToClip;
		}

		// 預設音軌名稱（Channel N / 音軌 N）跟著目前介面語言走
		function localizeTrackNames () {
			var base = t('mt.channel_n');
			for (var i = 0; i < tracks.length; ++i) {
				var m = /^(?:Channel|音軌)\s*(\d+)$/.exec ( tracks[i].name || '' );
				if (m && tracks[i].name !== base + m[1]) tracks[i].name = base + m[1];
			}
		}

		function render () {
			cancelRender ();
			if (!el) return ;
			localizeTrackNames ();

			lane_by_track = {};
			clip_els = {};
			cleanXfades ();
			var old_top = main ? main.scrollTop : 0;
			rec_el = null;
			rec_canvas = null;
			tracks_el.innerHTML = '';
			level_els = {};
			if (beat_canvas && beat_canvas.parentNode)
				beat_canvas.parentNode.removeChild ( beat_canvas );
			lanes.innerHTML = '';
			beat_canvas = null;

			var dur = publishDuration ();
			var width = Math.max (800, (dur * px_per_sec) >> 0);
			var height = tracksHeight ();
			var top = 0;
			lanes.style.width = width + 'px';
			lanes.style.height = height + 'px';
			ruler.style.width = width + 'px';
			resizeTrackers ( height );
			drawRuler ( dur, width );

			for (var i = 0; i < tracks.length; ++i) {
				var h = trackHeight ( tracks[i] );
				renderTrack ( tracks[i], top, h );
				top += h;
			}

			var ordered = clips.slice (0).sort (function ( a, b ) {
				if (a.id === selected_clip) return 1;
				if (b.id === selected_clip) return -1;
				return clipLen ( b ) - clipLen ( a );
			});
			for (var j = 0; j < ordered.length; ++j) {
				renderClip ( ordered[j] );
			}
			renderRecPreview ();
			if (empty_el) empty_el.style.display = clips.length ? 'none' : 'block';
			updateHeaderButtons ();

			if (main) main.scrollTop = old_top;
			syncScroll ();
			renderRegion ();
			updatePlayhead ();
			updateBeatUI ();
			requestBeatGrid ();
			fireZoom ();
		}

		function renderZoom () {
			if (!el) return ;

			var dur = publishDuration ();
			var width = Math.max (800, (dur * px_per_sec) >> 0);
			lanes.style.width = width + 'px';
			ruler.style.width = width + 'px';
			drawRuler ( dur, width );

			for (var i = 0; i < clips.length; ++i)
				layoutClip ( clips[i] );

			renderRegion ();
			updatePlayhead ();
			requestBeatGrid ();
			fireZoom ();
			zoom_dirty = true;
		}

		function finishZoom () {
			if (!zoom_dirty) return ;
			zoom_dirty = false;
			render ();
		}

		function drawRuler ( dur, width ) {
			var left = main ? main.scrollLeft : 0;
			var visible = Math.max (1, main ? main.clientWidth : (ruler.clientWidth || width));
			var ratio = w.devicePixelRatio || 1;
			ruler_left = left;

			if (!timeline_on) {
				if (ruler.firstChild) ruler.innerHTML = '';
				ruler_canvas = null;
				return ;
			}

			if (app.ui && app.ui.drawTimelineRuler) {
				if (!ruler_canvas) {
					ruler.innerHTML = '';
					ruler_canvas = d.createElement ('canvas');
					ruler_canvas.className = 'pk_mt_timeline';
					ruler.appendChild ( ruler_canvas );
				}
				ruler_canvas.width = (visible * ratio) >> 0;
				ruler_canvas.height = (24 * ratio) >> 0;
				ruler_canvas.style.left = (left >> 0) + 'px';
				ruler_canvas.style.width = visible + 'px';
				ruler_canvas.style.height = '24px';

				var ctx = ruler_canvas.getContext ('2d', {alpha:false});
				ctx.setTransform (ratio, 0, 0, ratio, 0, 0);
				app.ui.drawTimelineRuler ( ctx, dur, width, left, visible );
				if (app.mrk) app.mrk.drawMt ();
				return ;
			}

			ruler.innerHTML = '';
			ruler_canvas = null;
			{
				var step = dur > 90 ? 10 : 5;
				for (var t = 0; t <= dur; t += step) {
					var old_tick = d.createElement ('div');
					old_tick.className = 'pk_mt_tick';
					old_tick.style.left = ((t * px_per_sec) >> 0) + 'px';
					old_tick.textContent = formatTime ( t );
					ruler.appendChild ( old_tick );
				}
			}
			if (app.mrk) app.mrk.drawMt ();
		}

		function redrawRuler () {
			if (ruler) drawRuler ( duration (), totalPixels () );
		}

		function requestBeatGrid () {
			if (!beat_on && !beat_canvas) return ;
			if (beat_raf) return ;
			beat_raf = w.requestAnimationFrame (function () {
				beat_raf = 0;
				drawBeatGrid ();
			});
		}

		function drawBeatGrid () {
			if (!lanes || !main) return ;
			if (!beat_on) {
				if (beat_canvas && beat_canvas.parentNode)
					beat_canvas.parentNode.removeChild ( beat_canvas );
				beat_canvas = null;
				return ;
			}
			if (!beat_canvas || beat_canvas.parentNode !== main) {
				beat_canvas = d.createElement ('canvas');
				beat_canvas.className = 'pk_mt_beatgrid';
				main.appendChild ( beat_canvas );
			}

			var track_h = trackerHeight ( lanes.offsetHeight || tracksHeight () );
			var left = main.scrollLeft >> 0;
			var width = Math.max (1, main.clientWidth);
			var height = Math.min (Math.max (1, main.clientHeight - 24), Math.max (1, track_h));
			var top = Math.max (0, Math.min (main.scrollTop >> 0, Math.max (0, track_h - height)));
			var ratio = Math.min (2, w.devicePixelRatio || 1);
			var beat_px = beatStep () * px_per_sec;
			var bar = beatBar ();
			var step = 1;

			while (beat_px * step < 8) step *= 2;

			beat_canvas.style.display = 'block';
			beat_canvas.style.left = left + 'px';
			beat_canvas.style.top = (top + 24) + 'px';
			beat_canvas.style.width = width + 'px';
			beat_canvas.style.height = height + 'px';

			var cw = (width * ratio) >> 0;
			var ch = (height * ratio) >> 0;
			if (beat_canvas.width !== cw) beat_canvas.width = cw;
			if (beat_canvas.height !== ch) beat_canvas.height = ch;

			var ctx = beat_canvas.getContext ('2d');
			ctx.setTransform (ratio, 0, 0, ratio, 0, 0);
			ctx.clearRect (0, 0, width, height);

			var first = Math.max (0, Math.floor (left / beat_px) - 1);
			var last = Math.ceil ((left + width) / beat_px) + 1;
			var n = first - (first % step);

			ctx.beginPath ();
			for (; n <= last; n += step) {
				if (n % bar === 0) continue;
				var x = ((n * beat_px - left) >> 0) + 0.5;
				ctx.moveTo (x, 0);
				ctx.lineTo (x, height);
			}
			var _pkp = (window.PKPal ? window.PKPal () : {bg:'#000',wave:'#99c2c6',off:'#505253',limit:'#fff',rulerBg:'#111',rulerFg:'#aaa',meterBg:'#000',meterTick:'#ffffff',meterGrid:'rgba(255,255,255,0.28)',meterText:'#cfd8dc',recBg:'#101008',recWave:'#e13030',fade:'rgba(240,216,120,.75)',fadeFill:'rgba(240,216,120,.08)',beatMinor:'rgba(90,242,255,.09)',beatMajor:'rgba(240,216,120,.22)'});
			ctx.strokeStyle = _pkp.beatMinor;
			ctx.stroke ();

			n = first - (first % bar);
			ctx.beginPath ();
			for (; n <= last; n += bar) {
				x = ((n * beat_px - left) >> 0) + 0.5;
				ctx.moveTo (x, 0);
				ctx.lineTo (x, height);
			}
			ctx.strokeStyle = _pkp.beatMajor;
			ctx.stroke ();
		}

		function renderTrack ( track, top, h ) {
			var row = d.createElement ('div');
			row.className = 'pk_mt_track' +
				(track.id === selected_track ? ' pk_mt_sel' : '') +
				(h < 72 ? ' pk_mt_compact' : '') +
				(h < 62 ? ' pk_mt_tiny' : '');
			row.setAttribute ('data-track', track.id);
			row.style.height = h + 'px';

			var input = d.createElement ('input');
			input.type = 'text';
			input.value = track.name;
			input.title = track.name;
			input.spellcheck = false;
			input.onmousedown = stopTrackInputEvent;
			input.onclick = stopTrackInputEvent;
			input.onkeydown = function ( e ) {
				e.stopPropagation ();
				if (e.keyCode === 13) input.blur ();
			};
			input.onfocus = function () {
				input._old = track.name;
			};
			input.onchange = function () {
				var val = input.value.trim ();
				if (!val) val = track.name;
				if (val === track.name) {
					input.value = track.name;
					return ;
				}
				var prev = cloneState ();
				track.name = val;
				input.value = val;
				pushState ( prev, t('mt.desc.rename_channel') );
			};

			var mute = makeButton ('M', t('mt.mute'), track.mute, 'pk_mt_mute');
			var solo = makeButton ('S', t('mt.solo'), track.solo, 'pk_mt_solo');
			var arm = makeButton ('R', t('mt.rec_trigger'), track.rec, 'pk_mt_rec');
			var del = makeButton ('x', t('mt.delete_channel'), false, 'pk_mt_del');
			var resize = d.createElement ('b');
			resize.className = 'pk_mt_resize';

			mute.onclick = function ( e ) {
				e.stopPropagation ();
				setTrackFlag ( track, 'mute', !track.mute, tDesc ('mt.desc.mute_channel', 'Mute Channel') );
			};
			solo.onclick = function ( e ) {
				e.stopPropagation ();
				setTrackFlag ( track, 'solo', !track.solo, tDesc ('mt.desc.solo_channel', 'Solo Channel') );
			};
			arm.onclick = function ( e ) {
				e.stopPropagation ();
				setRecordArm ( track, !track.rec );
			};
			del.onclick = function ( e ) {
				e.stopPropagation ();
				removeTrack ( track );
			};

			var pan = d.createElement ('div');
			pan.className = 'pk_mt_knob pk_mt_pan';
			var needle = d.createElement ('i');
			pan.appendChild ( needle );
			addTip ( pan, t('mt.pan_lr') );
			updateKnob ( pan, track.pan );
			bindPan ( pan, track );

			var vol = d.createElement ('div');
			vol.className = 'pk_mt_knob pk_mt_vol';
			needle = d.createElement ('i');
			vol.appendChild ( needle );
			addTip ( vol, t('mt.volume') );
			updateVolume ( vol, track.vol === undefined ? 1 : track.vol );
			bindVolume ( vol, track );
			bindTrackResize ( resize, track );

			row.appendChild ( input );
			row.appendChild ( mute );
			row.appendChild ( solo );
			if (app.isMobile) {
				row.appendChild ( arm );
				row.appendChild ( d.createElement ('br') );
			}
			row.appendChild ( vol );
			row.appendChild ( pan );
			if (!app.isMobile) row.appendChild ( arm );
			row.appendChild ( del );

			// 電平表 + 爆音燈（點擊清除爆音）
			var meter = d.createElement ('div');
			meter.className = 'pk_mt_meter';
			var led = d.createElement ('u');
			led.className = 'pk_mt_clip';
			var bar = d.createElement ('span');
			bar.className = 'pk_mt_mbar';
			var fill = d.createElement ('i');
			var hold = d.createElement ('b');
			bar.appendChild ( fill );
			bar.appendChild ( hold );
			meter.appendChild ( led );
			meter.appendChild ( bar );
			meter.onmousedown = function ( e ) { e.stopPropagation (); };
			meter.onclick = function ( e ) {
				e.stopPropagation ();
				ResetClips ( track.id );
			};
			row.appendChild ( meter );
			level_els[track.id] = {box: meter, fill: fill, hold: hold, led: led,
				pct: -1, hv: -1, clip: null};
			paintLevel ( track.id );

			row.appendChild ( resize );
			tracks_el.appendChild ( row );

			row.onclick = function ( e ) {
				if (e.target === input) return ;
				blurActive ();
				selected_track = track.id;
				render ();
			};
			row.onmousedown = function ( e ) {
				if (app.isMobile) return ;
				var rect = row.getBoundingClientRect ();
				if (rect.bottom - e.clientY < 12) {
					startTrackResize ( e, track );
					return ;
				}
				if (!isTrackControl ( e.target ))
					startTrackReorder ( e, track );
			};
			row.addEventListener ('dragover', stopDrag, false);
			row.addEventListener ('drop', function ( e ) {
				stopDrag ( e );
				selected_track = track.id;
				addFiles ( e.dataTransfer.files, track.id, marker );
			}, false);

			var lane = d.createElement ('div');
			lane.className = 'pk_mt_lane' + (track.id === selected_track ? ' pk_mt_sel' : '');
			lane.style.top = top + 'px';
			lane.style.height = h + 'px';
			lane.setAttribute ('data-track', track.id);
			lane.addEventListener ('dragover', stopDrag, false);
			lane.addEventListener ('drop', function ( e ) {
				stopDrag ( e );
				var tid = this.getAttribute ('data-track');
				selected_track = tid;
				addFiles ( e.dataTransfer.files, tid, timeFromEvent ( e ) );
			}, false);
			lanes.appendChild ( lane );
			lane_by_track[track.id] = lane;
		}

		function stopTrackInputEvent ( e ) {
			e.stopPropagation ();
		}

		function setTrackFlag ( track, flag, value, desc ) {
			if (track[flag] === value) return ;
			var prev = cloneState ();
			track[flag] = value;
			pushState ( prev, desc );
			refreshMix ();
			render ();
		}

		function clearTrackFlag ( flag, desc ) {
			if (!hasTrackFlag ( flag )) return ;
			var prev = cloneState ();
			for (var i = 0; i < tracks.length; ++i)
				tracks[i][flag] = false;
			pushState ( prev, desc );
			refreshMix ();
			render ();
		}

		function updateHeaderButtons () {
			updateHeaderButton ( btn_clear_mute, hasTrackFlag ( 'mute' ) );
			updateHeaderButton ( btn_clear_solo, hasTrackFlag ( 'solo' ) );
			updateBeatUI ();
		}

		function updateHeaderButton ( btn, active ) {
			if (!btn) return ;
			btn.classList[active ? 'add' : 'remove'] ('pk_act');
			btn.classList[active ? 'remove' : 'add'] ('pk_inact');
			btn.setAttribute ('aria-disabled', active ? 'false' : 'true');
		}

		function cleanBpm ( val ) {
			val = parseFloat ( val );
			if (val !== val) return beat_bpm || 120;
			if (val < 20) return 20;
			return Math.min (300, val);
		}

		function cleanSig ( val ) {
			for (var i = 0; i < beat_sigs.length; ++i)
				if (beat_sigs[i] === val) return val;
			return '4/4';
		}

		function setBeatOn ( val ) {
			beat_on = !!val;
			if (!beat_on) beat_snap = false;
			updateBeatUI ();
			requestBeatGrid ();
		}

		function setBeatSnap ( val ) {
			beat_snap = beat_on && !!val;
			updateBeatUI ();
			requestBeatGrid ();
		}

		function setBeatBpm ( val, soft ) {
			var next = cleanBpm ( val );
			if (next !== beat_bpm) {
				beat_bpm = next;
				requestBeatGrid ();
			}
			syncBpmRange ();
			if (!soft) updateBeatUI ();
		}

		function beatStep () {
			return 60 / beat_bpm;
		}

		function beatBar () {
			return parseInt ( beat_sig, 10 ) || 4;
		}

		function cycleBeatSig () {
			for (var i = 0; i < beat_sigs.length; ++i) {
				if (beat_sigs[i] === beat_sig) {
					beat_sig = beat_sigs[(i + 1) % beat_sigs.length];
					updateBeatUI ();
					requestBeatGrid ();
					return ;
				}
			}
			beat_sig = '4/4';
			updateBeatUI ();
			requestBeatGrid ();
		}

		function updateBeatUI () {
			if (btn_beat) btn_beat.classList[beat_on ? 'add' : 'remove'] ('pk_act');
			if (btn_snap) {
				btn_snap.classList[beat_snap ? 'add' : 'remove'] ('pk_act');
				btn_snap.classList[beat_on ? 'remove' : 'add'] ('pk_inact');
				btn_snap.setAttribute ('aria-disabled', beat_on ? 'false' : 'true');
			}
			if (btn_sig && btn_sig.firstChild) btn_sig.firstChild.nodeValue = beat_sig;
			if (bpm_input && d.activeElement !== bpm_input) bpm_input.value = beat_bpm;
			if (lanes) lanes.classList[beat_on ? 'add' : 'remove'] ('pk_mt_beats');
		}

		function setRecordArm ( track, value ) {
			var prev = cloneState ();
			var changed = false;
			for (var i = 0; i < tracks.length; ++i) {
				if (tracks[i].rec !== (tracks[i] === track && value)) {
					tracks[i].rec = (tracks[i] === track && value);
					changed = true;
				}
			}
			if (!changed) return ;
			selected_track = track.id;
			pushState ( prev, t('mt.desc.arm_channel') );
			render ();
		}

		function removeTrack ( track ) {
			if (tracks.length < 2) return ;
			var prev = cloneState ();
			for (var i = tracks.length - 1; i >= 0; --i)
				if (tracks[i].id === track.id) tracks.splice (i, 1);
			for (var j = clips.length - 1; j >= 0; --j)
				if (clips[j].track === track.id) clips.splice (j, 1);
			if (selected_track === track.id)
				selected_track = tracks[0] && tracks[0].id;
			cleanXfades ();
			pushState ( prev, t('mt.desc.remove_channel') );
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidUpdateMultitrack');
		}

		function isTrackControl ( node ) {
			while (node && node !== tracks_el) {
				if (/INPUT|BUTTON/.test (node.tagName || '') ||
					(node.classList && (
						node.classList.contains ('pk_mt_knob') ||
						node.classList.contains ('pk_mt_resize')
					)))
					return true;
				if (node.classList && node.classList.contains ('pk_mt_track'))
					return false;
				node = node.parentNode;
			}
			return false;
		}

		function updateKnob ( el, val ) {
			el.getElementsByTagName ('i')[0].style.transform =
				'rotate(' + (val * 65) + 'deg)';
			el.setAttribute ('data-val', val.toFixed (2));
		}

		function updateVolume ( el, val ) {
			el.getElementsByTagName ('i')[0].style.transform =
				'rotate(' + (-135 + val * 270) + 'deg)';
			el.setAttribute ('data-val', ((val * 100) >> 0) + '%');
		}

		function knobDelta ( e, x, y ) {
			return (e.clientX - x) - (e.clientY - y);
		}

		function bindVolume ( knob, track ) {
			var start_x = 0;
			var start_y = 0;
			var start_vol = 1;
			var prev = null;
			var moved = false;
			var stop_drag = null;

			bindDown ( knob, function ( e ) {
				e.preventDefault ();
				e.stopPropagation ();
				prev = cloneState ();
				start_x = e.clientX;
				start_y = e.clientY;
				start_vol = track.vol === undefined ? 1 : track.vol;
				moved = false;
				stop_drag = bindDrag ( e, move, up );
				setActiveDrag ( up );
			});
			knob.ondblclick = function ( e ) {
				e.preventDefault ();
				e.stopPropagation ();
				if (track.vol === 1 || track.vol === undefined) return ;
				var p = cloneState ();
				track.vol = 1;
				pushState ( p, t('mt.desc.volume_channel') );
				refreshMix ();
				render ();
			};

			function move ( e ) {
				var val = Math.max (0, Math.min (1, start_vol + knobDelta ( e, start_x, start_y ) / 90));
				if (Math.abs (val - (track.vol === undefined ? 1 : track.vol)) > 0.001) moved = true;
				track.vol = val;
				updateVolume ( knob, val );
				refreshMix ();
			}

			function up () {
				if (stop_drag) stop_drag ();
				clearActiveDrag ( up );
				if (moved) pushState ( prev, t('mt.desc.volume_channel') );
			}
		}

		function bindPan ( knob, track ) {
			var start_x = 0;
			var start_y = 0;
			var start_pan = 0;
			var prev = null;
			var moved = false;
			var stop_drag = null;

			bindDown ( knob, function ( e ) {
				e.preventDefault ();
				e.stopPropagation ();
				prev = cloneState ();
				start_x = e.clientX;
				start_y = e.clientY;
				start_pan = track.pan;
				moved = false;
				stop_drag = bindDrag ( e, move, up );
				setActiveDrag ( up );
			});
			knob.ondblclick = function ( e ) {
				e.preventDefault ();
				e.stopPropagation ();
				if (track.pan === 0) return ;
				var p = cloneState ();
				track.pan = 0;
				pushState ( p, t('mt.desc.pan_channel') );
				refreshMix ();
				render ();
			};

			function move ( e ) {
				var val = Math.max (-1, Math.min (1, start_pan + knobDelta ( e, start_x, start_y ) / 80));
				if (Math.abs (val - track.pan) > 0.001) moved = true;
				track.pan = val;
				updateKnob ( knob, val );
				refreshMix ();
			}

			function up () {
				if (stop_drag) stop_drag ();
				clearActiveDrag ( up );
				if (moved) pushState ( prev, t('mt.desc.pan_channel') );
			}
		}

		function ToggleMixer ( force ) {
			if (force === false) {
				HideMixer ();
				return ;
			}
			if (!force && mixer_on) {
				HideMixer ();
				return ;
			}
			if (force === true && mixer_on) return ;
			app.fireEvent ('RequestShowFreqAn', 'mix', [1, 1]);
		}

		function HideMixer () {
			if (!mixer_on) return ;
			app.fireEvent ('RequestShowFreqAn', 'mix', [1, mixer_type]);
		}

		function updateMixerButton ( val ) {
			mixer_on = !!val;
			mixer_type = val && val.type;
		}

		function clipTip () {
			var lang = (PKLocale.getLang && PKLocale.getLang ()) || '';
			return /^zh/i.test ( lang ) ? '爆音（點擊清除）' : 'Clipped (click to reset)';
		}

		function paintLevel ( id ) {
			var e = level_els[id];
			if (!e) return ;
			var pct = mixer_meters[id] || 0;
			if (e.pct !== pct) {
				e.pct = pct;
				e.fill.style.transform = 'scaleY(' + pct + ')';
			}
			var hv = (level_hold[id] && level_hold[id].v) || 0;
			if (e.hv !== hv) {
				e.hv = hv;
				e.hold.style.bottom = (hv * 100) + '%';
				e.hold.style.opacity = hv > 0 ? '.85' : '0';
			}
			var c = !!level_clip[id];
			if (e.clip !== c) {
				e.clip = c;
				e.led.classList[c ? 'add' : 'remove'] ('pk_mt_on');
				e.box.title = c ?
					clipTip () + ' ' + (level_peak[id] || 0).toFixed (1) + ' dB' : '';
			}
		}

		function ResetClips ( id ) {
			if (id) {
				level_clip[id] = false;
				level_peak[id] = -100;
				paintLevel ( id );
				return ;
			}
			level_clip = {};
			level_peak = {};
			for (var k in level_els) paintLevel ( k );
		}

		// 每個畫面更新：vals = 各音軌峰值 dB，master = 總輸出峰值 dB
		function updateMixerMeters ( vals, master, lr ) {
			var now = w.performance.now ();
			var dt = level_last ? Math.min (100, now - level_last) : 16;
			level_last = now;

			var ids = ['master'];
			for (var i = 0; i < tracks.length; ++i) ids.push ( tracks[i].id );

			for (var j = 0; j < ids.length; ++j) {
				var id = ids[j];
				var db = id === 'master' ? master : (vals ? vals[id] : undefined);
				if (db === undefined || db === null) db = -100;

				var pct = dbPct ( db );
				mixer_meters[id] = pct;
				holdStep ( id, pct, now, dt );

				if (db >= LEVEL_CLIP_DB) level_clip[id] = true;
				if (db > (level_peak[id] === undefined ? -100 : level_peak[id]))
					level_peak[id] = db;

				paintLevel ( id );
			}

			// 主控軌左右聲道各自的電平與峰值保持
			if (lr) {
				mixer_meters.masterL = dbPct ( lr[0] );
				mixer_meters.masterR = dbPct ( lr[1] );
				holdStep ( 'masterL', mixer_meters.masterL, now, dt );
				holdStep ( 'masterR', mixer_meters.masterR, now, dt );
			}
		}

		function holdStep ( id, pct, now, dt ) {
			var h = level_hold[id] || (level_hold[id] = {v: 0, ts: 0});
			if (pct >= h.v) {
				h.v = pct;
				h.ts = now;
			}
			else if (now - h.ts > 800) h.v = Math.max ( pct, h.v - dt * 0.0006 );
		}

		// 停止播放：電平歸零，爆音燈保留到使用者清除
		function levelIdle () {
			level_last = 0;
			for (var k in mixer_meters) mixer_meters[k] = 0;
			for (var h in level_hold) level_hold[h] = {v: 0, ts: 0};
			for (var id in level_els) paintLevel ( id );
		}

		function liveMeter ( rate ) {
			var L = PKAE._deps.lufs;
			if (!L || !L.createLive) return null;
			if (!live_meter || live_rate !== rate) {
				live_meter = L.createLive ( rate );
				live_rate = rate;
			}
			return live_meter;
		}

		function dbPct ( db ) {
			return db === undefined ? 0 : Math.max (0, Math.min (1, (db + 80) / 80));
		}
		function meterDb ( arr, n ) {
			var peak = 0;
			for (var i = n ? Math.max (0, arr.length - n) : 0; i < arr.length; ++i) {
				var v = Math.abs ( arr[i] );
				if (v > peak) peak = v;
			}
			return peak > 0.00001 ? 20 * Math.log (peak) / Math.LN10 + 0.001 : -100;
		}

		function MixerData () {
			var list = [];
			for (var i = 0; i < tracks.length; ++i) {
				var t = tracks[i];
				list.push ({
					id:t.id,
					name:t.name,
					mute:!!t.mute,
					solo:!!t.solo,
					rec:!!t.rec,
					sel:t.id === selected_track,
					vol:t.vol === undefined ? 1 : t.vol,
					pan:t.pan || 0,
					meter:mixer_meters[t.id] || 0,
					hold:(level_hold[t.id] && level_hold[t.id].v) || 0,
					clip:!!level_clip[t.id],
					peak:level_peak[t.id] === undefined ? -100 : level_peak[t.id]
				});
			}
			return {
				on:IsOn (),
				tracks:list,
				master:{
					vol:master_vol,
					meter:mixer_meters.master || 0,
					hold:(level_hold.master && level_hold.master.v) || 0,
					clip:!!level_clip.master,
					peak:level_peak.master === undefined ? -100 : level_peak.master,
					meterL:mixer_meters.masterL || 0,
					meterR:mixer_meters.masterR || 0,
					holdL:(level_hold.masterL && level_hold.masterL.v) || 0,
					holdR:(level_hold.masterR && level_hold.masterR.v) || 0
				},
				loud:live_meter ? live_meter.snapshot () : null
			};
		}

		function MixerSet ( id, key, val, done ) {
			if (key === 'clip_reset') {
				ResetClips ( id === 'all' ? undefined : id );
				return true;
			}
			if (key === 'loud_reset') {
				live_meter && live_meter.reset ();
				return true;
			}
			var t = id === 'master' ? null : findTrack ( id );
			var old = t ? (key === 'vol' && t.vol === undefined ? 1 : t[key]) : master_vol;
			var desc = key === 'pan' ? tDesc ('mt.desc.pan_channel', 'Pan Channel') :
				(id === 'master' ? tDesc ('mt.desc.master_volume', 'Master Volume') :
					tDesc ('mt.desc.volume_channel', 'Volume Channel'));

			if (key === 'select' && t) {
				selected_track = t.id;
				render ();
				return true;
			}
			if (key === 'mute' && t) {
				setTrackFlag ( t, 'mute', !!val, tDesc ('mt.desc.mute_channel', 'Mute Channel') );
				return true;
			}
			if (key === 'solo' && t) {
				setTrackFlag ( t, 'solo', !!val, tDesc ('mt.desc.solo_channel', 'Solo Channel') );
				return true;
			}
			if (key === 'rec' && t) {
				setRecordArm ( t, !!val );
				return true;
			}
			if (key !== 'vol' && key !== 'pan') return false;

			val = key === 'pan' ?
				Math.max (-1, Math.min (1, +val || 0)) :
				Math.max (0, Math.min (1, +val || 0));
			if (Math.abs (old - val) > 0.001) {
				if (!mixer_prev) mixer_prev = cloneState ();
				mixer_changed = true;
				if (t) t[key] = val;
				else master_vol = val;
				refreshMix ();
			}
			if (done && mixer_prev) {
				if (mixer_changed) pushState ( mixer_prev, desc );
				mixer_prev = null;
				mixer_changed = false;
				render ();
			}
			return true;
		}

		function startTrackResize ( e, track ) {
			var start_y = 0;
			var start_h = 0;
			var prev = null;
			var moved = false;

			e.preventDefault ();
			e.stopPropagation ();
			if (!app.ui.InteractionHandler.checkAndSet ('multitrack-resize')) return (false);
			prev = cloneState ();
			start_y = e.clientY;
			start_h = trackHeight ( track );
			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( e ) {
				var h = Math.max (min_track_h, Math.min (max_track_h, start_h + e.clientY - start_y));
				if (Math.abs (h - start_h) > 1) moved = true;
				track.h = h / row_h;
				requestRender ();
			}

			function up () {
				stop_drag ();
				clearActiveDrag ( up );
				app.ui.InteractionHandler.forceUnset ('multitrack-resize');
				if (moved) pushState ( prev, t('mt.desc.resize_channel') );
			}
		}

		function startTrackReorder ( e, track ) {
			var start_y = e.clientY;
			var start_i = trackIndex ( track.id );
			var prev = cloneState ();
			var moved = false;

			if (!app.ui.InteractionHandler.checkAndSet ('multitrack-order')) return false;
			selected_track = track.id;
			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( ev ) {
				var dy = Math.abs ( ev.clientY - start_y );
				if (!moved && dy < 6) return ;
				var rect = tracks_wrap.getBoundingClientRect ();
				var index = trackIndexAt (ev.clientY - rect.top + main.scrollTop);
				var old = trackIndex ( track.id );

				ev.preventDefault ();
				moved = true;
				if (index === old) return ;

				tracks.splice (old, 1);
				tracks.splice (index, 0, track);
				requestRender ();
			}

			function up () {
				stop_drag ();
				clearActiveDrag ( up );
				app.ui.InteractionHandler.forceUnset ('multitrack-order');
				if (moved && trackIndex ( track.id ) !== start_i) {
					pushState ( prev, t('mt.desc.reorder_channel') );
					app.fireEvent ('DidUpdateMultitrack');
				}
			}
		}

		function scrollTrackIntoView ( id ) {
			if (!main) return ;

			var top = trackTop ( id );
			var h = trackHeight ( findTrack ( id ) );
			var view = main.clientHeight - 24;
			if (top < main.scrollTop)
				main.scrollTop = top;
			else if (top + h > main.scrollTop + view)
				main.scrollTop = top + h - view;

			syncScroll ();
		}

		function moveSelectedTrack ( diff ) {
			if (!selected_track || tracks.length < 2) return true;

			var old = trackIndex ( selected_track );
			var index = old + diff;
			if (index < 0 || index >= tracks.length) return true;

			var prev = cloneState ();
			var track = tracks[old];
			tracks.splice (old, 1);
			tracks.splice (index, 0, track);
			pushState ( prev, diff < 0 ? t('mt.desc.move_channel_up') : t('mt.desc.move_channel_down') );
			render ();
			scrollTrackIntoView ( track.id );
			app.fireEvent ('DidUpdateMultitrack');
			return true;
		}

		function selectTrackByOffset ( diff ) {
			if (!tracks.length) return true;

			var old = selected_track ? trackIndex ( selected_track ) : -1;
			var index = old < 0 ? 0 : old + diff;
			if (index < 0) index = 0;
			else if (index >= tracks.length) index = tracks.length - 1;
			if (index === old) return true;

			selected_track = tracks[index].id;
			render ();
			scrollTrackIntoView ( selected_track );
			app.fireEvent ('DidUpdateMultitrack');
			return true;
		}

		function bindTrackResize ( handle, track ) {
			bindDown ( handle, function ( e ) {
				startTrackResize ( e, track );
			});
		}

		function pairKey ( a, b ) {
			var x = typeof a === 'string' ? a : a.id;
			var y = typeof b === 'string' ? b : b.id;
			return x < y ? x + ':' + y : y + ':' + x;
		}

		function activeXfade ( a, b ) {
			return !!xfades[pairKey ( a, b )];
		}

		function clipEnd ( clip ) {
			return clip.start + clipLen ( clip );
		}

		function overlapOf ( a, b ) {
			if (!a || !b || a.track !== b.track) return null;
			var start = Math.max (a.start, b.start);
			var end = Math.min (clipEnd ( a ), clipEnd ( b ));
			return end - start > 0.005 ? [start, end] : null;
		}

		/* [新增] 同軌 clip 不重疊：找出離 want 最近、放得下整個 clip 的空位起點。
		 * 沒有重疊就原樣回傳；最後一個 clip 後面一定有空位，所以一定找得到。 */
		function freeStartFor ( clip, want ) {
			var len = clipLen ( clip );
			var eps = 0.005;
			var others = [];
			for (var i = 0; i < clips.length; ++i)
				if (clips[i] !== clip && clips[i].track === clip.track) others.push ( clips[i] );
			var hit = false;
			for (i = 0; i < others.length; ++i)
				if (Math.min (want + len, clipEnd ( others[i] )) - Math.max (want, others[i].start) > eps) { hit = true; break; }
			if (!hit) return want;
			others.sort (function ( a, b ) { return a.start - b.start; });
			var best = null;
			var cursor = 0;
			for (i = 0; i < others.length; ++i) {
				if (others[i].start - cursor >= len - eps) {
					var c = Math.max (cursor, Math.min (want, others[i].start - len));
					if (best === null || Math.abs (c - want) < Math.abs (best - want)) best = c;
				}
				cursor = Math.max (cursor, clipEnd ( others[i] ));
			}
			var tail = Math.max (want, cursor);
			if (best === null || Math.abs (tail - want) < Math.abs (best - want)) best = tail;
			return best;
		}

		function cleanXfades () {
			var keep = {};
			for (var i = 0; i < clips.length; ++i)
				keep[clips[i].id] = 1;

			for (var k in xfades) {
				var ids = k.split (':');
				if (!keep[ids[0]] || !keep[ids[1]])
					delete xfades[k];
			}
		}

		function clipHasXfade ( clip ) {
			for (var i = 0; i < clips.length; ++i) {
				if (clips[i] === clip) continue;
				if (activeXfade (clip, clips[i]) && overlapOf (clip, clips[i]))
					return true;
			}
			return false;
		}

		function xfadeState ( clip ) {
			var hit = false;
			var all = true;
			for (var i = 0; i < clips.length; ++i) {
				if (clips[i] === clip || !overlapOf (clip, clips[i])) continue;
				hit = true;
				if (!activeXfade (clip, clips[i])) all = false;
			}
			return hit ? (all ? 2 : 1) : 0;
		}

		var fadeGain = app.fadeGain;

		function fadeGainAt ( clip, time ) {
			var len = clipLen ( clip );
			var pos = time - clip.start;
			var gain = 1;
			var fi = Math.min (clip.fi || 0, len);
			var fo = Math.min (clip.fo || 0, len - fi);

			if (fi && pos < fi) gain *= fadeGain (pos / fi);
			if (fo && pos > len - fo) gain *= fadeGain ((len - pos) / fo);
			return gain;
		}

		function clipGainAt ( clip, time ) {
			var gain = 1;
			var hit = false;
			for (var i = 0; i < clips.length; ++i) {
				var other = clips[i];
				if (other === clip || !activeXfade (clip, other)) continue;

				var ov = overlapOf ( clip, other );
				if (!ov || time < ov[0] || time > ov[1]) continue;

				var p = (time - ov[0]) / Math.max (0.0001, ov[1] - ov[0]);
				var first = clip.start < other.start ||
					(clip.start === other.start && clip.id < other.id);
				gain *= first ?
					Math.cos (p * Math.PI * 0.5) :
					Math.sin (p * Math.PI * 0.5);
				hit = true;
			}
			return gain * (hit ? 1 : fadeGainAt (clip, time)) * envGainAt ( clip, time );	// [修改] 多乘上片段波封
		}

		/* ========== [新增] 片段波封（非破壞性）==========
		 * clip.env = [{time, val}]：time 是「音檔來源時間」（秒，buffer 內的位置），val 是線性增益。
		 * 用來源時間而不是「相對片段起點」，所以剪裁、移動、切開、複製都不會讓曲線錯位。
		 * clip.env_off = true 時保留曲線但不生效。
		 * 播放（applyClipEnvelope）、匯出（Mixdown／MixdownAsync）、電平表（meterAt）都經過 clipGainAt，
		 * 所以聽到的、電平表看到的、匯出的一致。 */
		function envLib () {
			return PKAE._deps && PKAE._deps.envelope;
		}

		function cloneEnv ( env ) {
			if (!env || !env.length) return null;
			return env.map (function ( p ) { return {time: p.time, val: p.val}; });
		}

		function clipEnvOn ( clip ) {
			return !!(clip.env && clip.env.length && !clip.env_off);
		}

		function envGainAt ( clip, time ) {
			if (!clipEnvOn ( clip )) return 1;
			var E = envLib ();
			return E ? E.at ( clip.env, clipIn ( clip ) + time - clip.start ) : 1;
		}

		function envTl ( clip, src_time ) {			// 來源時間 → 時間軸秒數
			return clip.start + src_time - clipIn ( clip );
		}

		/* 整理控制點：排序、最小間隔、數值範圍、第一點補在來源時間 0（保持控制點物件，拖曳中才不會斷） */
		function fixEnv ( clip ) {
			var env = clip.env;
			var dur = clip.buffer ? clip.buffer.duration : 0;
			if (!env || !env.length) { clip.env = null; return ; }
			for (var i = 0; i < env.length; ++i) {
				var tm = env[i].time / 1;
				var gv = env[i].val / 1;
				env[i].time = Math.max (0, Math.min (dur, isFinite ( tm ) ? tm : 0));
				env[i].val = Math.max (0, Math.min (8, isFinite ( gv ) ? gv : 1));
			}
			env.sort (function ( a, b ) { return a.time - b.time; });
			for (i = 1; i < env.length; ++i)
				if (env[i].time - env[i - 1].time < ENV_GAP) env[i].time = env[i - 1].time + ENV_GAP;
			if (env[0].time > 0) env.unshift ({time: 0, val: env[0].val});
		}

		function envIsUnity ( env ) {
			if (!env || !env.length) return true;
			for (var i = 0; i < env.length; ++i)
				if (Math.abs ( env[i].val - 1 ) > 1e-4) return false;
			return true;
		}

		function setClipFade ( clip, left, val ) {
			var len = clipLen ( clip );
			var fi = clip.fi || 0;
			var fo = clip.fo || 0;

			if (left) fi = Math.max (0, Math.min (val, len - fo));
			else fo = Math.max (0, Math.min (val, len - fi));
			clip.fi = fi < 0.005 ? 0 : fi;
			clip.fo = fo < 0.005 ? 0 : fo;
		}

		function clampClipFades ( clip ) {
			setClipFade ( clip, 1, clip.fi || 0 );
			setClipFade ( clip, 0, clip.fo || 0 );
		}

		function toggleXfade () {
			var clip = findClip ( selected_clip );
			if (!clip) return false;

			var pairs = [];
			var all_on = true;
			for (var i = 0; i < clips.length; ++i) {
				var other = clips[i];
				if (other === clip || !overlapOf (clip, other)) continue;

				var key = pairKey ( clip, other );
				pairs.push ( key );
				if (!xfades[key]) all_on = false;
			}

			if (!pairs.length) {
				OneUp (t('mt.msg.no_overlap'), 1200);
				return true;
			}

			var prev = cloneState ();
			for (i = 0; i < pairs.length; ++i) {
				if (all_on) delete xfades[pairs[i]];
				else xfades[pairs[i]] = 1;
			}
			pushState ( prev, all_on ? t('mt.desc.remove_crossfade') : t('mt.desc.crossfade_clip') );
			queuePlayRefresh ( true );
			render ();
			OneUp (all_on ? t('mt.ctx.crossfade_off') : t('mt.ctx.crossfade'), 900);
			return true;
		}

		function placeFadeHandles ( ce, clip, cw ) {
			var l = ce.getElementsByClassName ('pk_mt_fade_l')[0];
			var r = ce.getElementsByClassName ('pk_mt_fade_r')[0];
			var max = Math.max (0, cw - 10);
			if (l) l.style.left = Math.max (0, Math.min (max, ((clip.fi || 0) * px_per_sec - 5) >> 0)) + 'px';
			if (r) r.style.right = Math.max (0, Math.min (max, ((clip.fo || 0) * px_per_sec - 5) >> 0)) + 'px';
		}

		function layoutClip ( clip ) {
			var ce = clip_els[clip.id];
			if (!ce) return ;
			var cw = Math.max (clip_min_w, (clipLen ( clip ) * px_per_sec) >> 0);
			ce.style.left = ((clip.start * px_per_sec) >> 0) + 'px';
			ce.style.width = cw + 'px';
			placeFadeHandles ( ce, clip, cw );
			/* [新增] 縮放手勢進行中只重排、不重畫：波形畫布依比例拉伸，放開後 render () 會用新倍率重畫 */
			var cv = ce._cv;
			if (cv && cv._win && cv._win.cw !== cw) {
				var k = cw / cv._win.cw;
				cv.style.left = (cv._win.x0 * k) + 'px';
				cv.style.width = ((cv._win.x1 - cv._win.x0) * k) + 'px';
			}
		}

		function renderClip ( clip ) {
			var lane = lane_by_track[clip.track];
			if (!lane) return ;

			var has_xf = clipHasXfade ( clip );
			var track = findTrack ( clip.track );
			var cw = Math.max (clip_min_w, (clipLen ( clip ) * px_per_sec) >> 0);
			var ch = Math.max (30, trackHeight ( track ) - 16);
			var ce = d.createElement ('div');
			var tc = trackColor ( clip.track );
			ce.className = 'pk_mt_clip' +
				(clip.id === selected_clip ? ' pk_mt_clip_sel' : '') +
				(has_xf ? ' pk_mt_clip_xf' : '') +
				(track && track.mute ? ' pk_mt_clip_muted' : '');
			ce.setAttribute ('data-clip', clip.id);
			ce.style.left = ((clip.start * px_per_sec) >> 0) + 'px';
			ce.style.width = cw + 'px';
			ce.style.height = ch + 'px';
			ce.style.setProperty ('--mt-bg', tc[0]);
			ce.style.setProperty ('--mt-br', tc[2]);

			var label = d.createElement ('span');
			var clip_miss = isMissingBuf ( clip.buffer );
			label.textContent = (clip_miss ? '⚠ ' : '') + (clip.name || 'Audio');
			label.title = clip_miss ? tL ('mt.clip_missing_tip', '素材未連結（檔案 → 連結缺少的素材）', 'Source not linked (File → Link missing media)') : (clip.name || 'Audio');
			if (clip_miss) ce.className += ' pk_mt_clip_miss';
			if (cw < 28) label.style.display = 'none';

			var canvas = d.createElement ('canvas');
			var trim_l = d.createElement ('i');
			var trim_r = d.createElement ('i');
			trim_l.className = 'pk_mt_trim pk_mt_trim_l';
			trim_r.className = 'pk_mt_trim pk_mt_trim_r';

			ce.appendChild ( canvas );
			ce.appendChild ( trim_l );
			ce.appendChild ( trim_r );
			buildEnvOverlay ( ce, clip, cw, ch );		// [新增] 波封線（有波封或編輯中才會出現）
			if (clip.id === selected_clip) {
				var fade_l = d.createElement ('b');
				var fade_r = d.createElement ('b');
				fade_l.className = 'pk_mt_fade pk_mt_fade_l';
				fade_r.className = 'pk_mt_fade pk_mt_fade_r';
				ce.appendChild ( fade_l );
				ce.appendChild ( fade_r );
				placeFadeHandles ( ce, clip, cw );
			}
			ce.appendChild ( label );
			if (has_xf) {
				var xf = d.createElement ('em');
				xf.textContent = 'XF';
				ce.appendChild ( xf );
			}
			lane.appendChild ( ce );
			clip_els[clip.id] = ce;

			ce._cv = canvas;
			ce._tone = tc;
			drawClipWave ( clip, ce, canvas, cw, ch, tc );		// [修改] 原本 drawWave：寬度上限 1000px 再被拉伸，放大後會糊
			bindClipDrag ( ce, clip );
			ce.ondblclick = function ( e ) {
				e.preventDefault ();
				e.stopPropagation ();
				selectClip ( clip );
				loadClip ( clip );
			};
		}

		/* ========== [新增] 片段波封：畫面與滑鼠操作 ==========
		 * 用 SVG 疊在片段上（不受 canvas 解析度上限影響，控制點不會被拉成橢圓）。
		 * 只有「波封編輯模式」開啟、且該片段被選取時才可操作；其他時候只顯示線、不攔截滑鼠。 */
		var SVGNS = 'http://www.w3.org/2000/svg';

		function envEditing ( clip ) {
			return env_edit && clip.id === selected_clip;
		}

		function envP ( g ) {
			return g > 0 ? Math.min (1, g / ENV_TOP) : 0;
		}

		function envPGain ( p ) {
			if (p < 0.012) return 0;
			var g = p * ENV_TOP;
			if (Math.abs ( g - 1 ) < 0.04) g = 1;			// 靠近 0 dB 吸附
			return g;
		}

		function envDbText ( g ) {
			if (!(g > 0)) return '-∞ dB';
			var db = 20 * Math.log ( g ) / Math.LN10;
			return (db > 0 ? '+' : '') + db.toFixed (1) + ' dB';
		}

		function envClock ( sec ) {
			var m = Math.floor ( sec / 60 );
			var s = sec - m * 60;
			return m + ':' + (s < 10 ? '0' : '') + s.toFixed (3);
		}

		function envXOf ( clip, svg, src ) {
			return (src - clipIn ( clip )) / clipLen ( clip ) * svg._cw;
		}

		/* 控制點的「畫面位置」：貼在片段最左／最右的點（例如頭尾錨點）往內縮，才看得到也點得到
		 * （邊緣 8px 是裁切把手）。只影響畫面與點擊判定，時間值不變。 */
		function envCx ( clip, svg, src ) {
			var x = envXOf ( clip, svg, src );
			var m = Math.min (13, svg._cw / 2);
			return Math.max (m, Math.min (svg._cw - m, x));
		}

		function envPos ( e, clip, svg ) {
			var r = svg.getBoundingClientRect ();
			if (!r.width || !r.height) return null;
			var px = (e.clientX - r.left) * svg._cw / r.width;
			var py = (e.clientY - r.top) * svg._ch / r.height;
			var p = Math.min (1, Math.abs ( py - svg._mid ) / svg._half);
			var tm = clipIn ( clip ) + px / svg._cw * clipLen ( clip );
			return {
				px: px,
				py: py,
				p: p,
				t: Math.max (clipIn ( clip ), Math.min (clipOut ( clip ), tm)),
				cx: e.clientX - r.left,
				cy: e.clientY - r.top
			};
		}

		function envHit ( clip, svg, px, py ) {
			var env = clip.env;
			if (!env) return null;
			var a = clipIn ( clip );
			var b = clipOut ( clip );
			for (var i = 0; i < env.length; ++i) {
				if (env[i].time < a || env[i].time > b) continue;
				var x = envCx ( clip, svg, env[i].time );
				if (Math.abs ( x - px ) > ENV_HIT) continue;
				var y = envP ( env[i].val ) * svg._half;
				if (Math.abs ( py - (svg._mid - y) ) <= ENV_HIT ||
					Math.abs ( py - (svg._mid + y) ) <= ENV_HIT) return env[i];
			}
			return null;
		}

		function drawEnvSvg ( clip, svg ) {
			var env = clip.env;
			var edit = envEditing ( clip );
			var cw = svg._cw;
			var ch = svg._ch;
			var mid = svg._mid = (ch - 8) / 2;
			var half = svg._half = Math.max (6, mid - 4);

			if (((!env || !env.length) || !env_line) && !edit) {
				svg.style.display = 'none';
				svg.innerHTML = '';
				return ;
			}
			svg.style.display = 'block';

			var E = envLib ();
			var on = clipEnvOn ( clip );
			/* [修改] 顏色與單軌一致：只有「編輯中的片段且套用波封」是黃色；停止編輯、其他片段、原音（停用）一律灰色 */
			var act = on && edit;
			var col = act ? '#ffd646' : '#8a939c';
			var lw = act ? 2 : 1.5;
			var fillc = act ? 'rgba(255,214,70,.14)' : 'rgba(138,147,156,.08)';
			var a = clipIn ( clip );
			var b = clipOut ( clip );
			var out = '';
			var i;

			if (edit) {
				var refs = [[1, '0 dB', 0.4], [0.5012, '-6', 0.2], [0.2512, '-12', 0.18]];
				for (i = 0; i < refs.length; ++i) {
					var ry = envP ( refs[i][0] ) * half;
					out += '<path d="M0 ' + (mid - ry).toFixed (1) + 'H' + cw + 'M0 ' + (mid + ry).toFixed (1) + 'H' + cw +
						'" stroke="rgba(217,217,85,' + refs[i][2] + ')" stroke-dasharray="4 4" fill="none"/>';
					if (i < 2) out += '<text x="4" y="' + (mid - ry - 2).toFixed (1) +
						'" fill="rgba(217,217,85,.75)" font-size="9" font-family="Arial">' + refs[i][1] + '</text>';
				}
			}

			if (env && env.length && E) {
				var xs = [0];
				var vs = [E.at ( env, a )];
				for (i = 0; i < env.length; ++i) {
					if (env[i].time <= a || env[i].time >= b) continue;
					xs.push ( envXOf ( clip, svg, env[i].time ) );
					vs.push ( env[i].val );
				}
				xs.push ( cw );
				vs.push ( E.at ( env, b ) );

				var top = '';
				var bot = '';
				var back = '';
				for (i = 0; i < xs.length; ++i) {
					var yy = envP ( vs[i] ) * half;
					top += (i ? 'L' : 'M') + xs[i].toFixed (1) + ' ' + (mid - yy).toFixed (1);
					bot += (i ? 'L' : 'M') + xs[i].toFixed (1) + ' ' + (mid + yy).toFixed (1);
				}
				for (i = xs.length - 1; i >= 0; --i)
					back += 'L' + xs[i].toFixed (1) + ' ' + (mid + envP ( vs[i] ) * half).toFixed (1);

				out += '<path d="' + top + back + 'Z" fill="' + fillc + '"/>';
				out += '<path d="' + top + '" stroke="' + col + '" stroke-width="' + lw + '" fill="none" stroke-linejoin="round"/>';
				out += '<path d="' + bot + '" stroke="' + col + '" stroke-width="' + lw + '" fill="none" stroke-linejoin="round"/>';

				if (edit)
					for (i = 0; i < env.length; ++i) {
						if (env[i].time < a || env[i].time > b) continue;
						var cx = envCx ( clip, svg, env[i].time );
						var cy = envP ( env[i].val ) * half;
						var fill = env[i] === env_sel ? '#ffffff' : (env[i] === env_hover ? '#5af2ff' : col);
						var rad = env[i] === env_sel ? 5.5 : 4.5;
						out += '<circle cx="' + cx.toFixed (1) + '" cy="' + (mid - cy).toFixed (1) + '" r="' + rad +
							'" fill="' + fill + '" stroke="rgba(0,0,0,.75)"/>';
						out += '<circle cx="' + cx.toFixed (1) + '" cy="' + (mid + cy).toFixed (1) + '" r="' + rad +
							'" fill="' + fill + '" stroke="rgba(0,0,0,.75)"/>';
					}
			}
			svg.innerHTML = out;
		}

		function redrawEnv ( clip ) {
			if (env_raf) return ;
			env_raf = w.requestAnimationFrame (function () {
				env_raf = 0;
				var ce = clip_els[clip.id];
				var svg = ce && ce._env;
				if (svg) drawEnvSvg ( clip, svg );
			});
		}

		function showEnvInfo ( svg, p, pt ) {
			var info = svg._info;
			if (!info) return ;
			if (!p || !pt) { info.style.display = 'none'; return ; }
			var clip = svg._clip;
			info.textContent = envClock ( envTl ( clip, pt.time ) ) + '   ' + envDbText ( pt.val );
			info.style.left = Math.max (2, Math.min (p.cx + 12, svg._cw - 140)) + 'px';
			info.style.top = Math.max (2, p.cy - 24) + 'px';
			info.style.display = 'block';
		}

		function commitEnv ( prev, desc ) {
			pushState ( prev, desc );
			queuePlayRefresh ( true );
			app.fireEvent ('DidUpdateMultitrack');		// 工具列也會因此更新
		}

		function removeEnvPoint ( clip, svg, pt ) {
			var i = clip.env ? clip.env.indexOf ( pt ) : -1;
			if (i < 0) return ;
			var prev = cloneState ();
			clip.env.splice ( i, 1 );
			fixEnv ( clip );
			if (env_sel === pt) env_sel = null;
			if (env_hover === pt) env_hover = null;
			showEnvInfo ( svg, null );
			drawEnvSvg ( clip, svg );
			commitEnv ( prev, tL ('mt.desc.env_edit', '編輯波封', 'Edit Envelope') );
		}

		function buildEnvOverlay ( ce, clip, cw, ch ) {
			var edit = envEditing ( clip );
			if (!edit && !(env_line && clip.env && clip.env.length)) {
				ce._env = null;
				return ;
			}

			var svg = d.createElementNS ( SVGNS, 'svg' );
			svg.setAttribute ('class', 'pk_mt_env' + (edit ? ' pk_mt_env_edit' : '') + (clipEnvOn ( clip ) ? '' : ' pk_mt_env_off'));
			svg.setAttribute ('viewBox', '0 0 ' + cw + ' ' + ch);
			svg.setAttribute ('preserveAspectRatio', 'none');
			svg._cw = cw;
			svg._ch = ch;
			svg._clip = clip;
			ce._env = svg;
			ce.appendChild ( svg );
			drawEnvSvg ( clip, svg );
			if (!edit) return ;

			var info = d.createElement ('div');
			info.className = 'pk_mt_env_info';
			ce.appendChild ( info );
			svg._info = info;

			var drag = null;
			var rc_eat = false;

			svg.addEventListener ('touchstart', function ( e ) { e.stopPropagation (); e.preventDefault (); }, {passive:false});
			svg.addEventListener ('mousedown', function ( e ) {
				rc_eat = false;
				if (e.button !== 2) { e.stopPropagation (); return ; }
				var p = envPos ( e, clip, svg );
				var pt = p && envHit ( clip, svg, p.px, p.py );
				if (!pt) return ;							// 沒點到控制點：維持原本的右鍵選單
				e.preventDefault ();
				e.stopPropagation ();
				rc_eat = true;
				env_rc_time = w.performance.now ();		// 要在 removeEnvPoint 之前設定
				removeEnvPoint ( clip, svg, pt );
			});
			svg.addEventListener ('mouseup', function ( e ) {
				if (e.button === 2 && rc_eat) { rc_eat = false; e.preventDefault (); e.stopPropagation (); }
			});
			svg.addEventListener ('contextmenu', function ( e ) {
				var p = envPos ( e, clip, svg );
				// 點在控制點上、或剛右鍵刪完點：不開右鍵選單
				if ((p && envHit ( clip, svg, p.px, p.py )) || w.performance.now () - env_rc_time < 800) {
					e.preventDefault ();
					e.stopPropagation ();
				}
			});

			svg.addEventListener ('pointerdown', function ( e ) {
				if (e.button > 0) return ;
				var p = envPos ( e, clip, svg );
				if (!p) return ;
				e.preventDefault ();
				e.stopPropagation ();
				try { svg.setPointerCapture ( e.pointerId ); } catch (x) {}
				focusMain ();

				var prev = cloneState ();
				var pt = envHit ( clip, svg, p.px, p.py );
				var added = false;
				if (!pt) {
					if (clip.env && clip.env.length >= ENV_MAX) {
						OneUp (tL ('mt.msg.env_max', '波封控制點已達上限', 'Envelope point limit reached'), 1200);
						return ;
					}
					if (!clip.env || !clip.env.length)		// 第一次點：先在片段頭尾放兩個 0 dB 錨點，點一下只會做出一個凹陷，不會整段變小聲
						clip.env = [{time: clipIn ( clip ), val: 1}, {time: clipOut ( clip ), val: 1}];
					pt = {time: p.t, val: envPGain ( p.p )};
					clip.env.push ( pt );
					added = true;
					fixEnv ( clip );
					if (clip.env_off) {					// 新增控制點 = 想聽波封，自動開啟
						clip.env_off = false;
						svg.setAttribute ('class', 'pk_mt_env pk_mt_env_edit');
					}
				}
				env_sel = pt;
				/* 頭尾錨點（片段頭尾或檔案頭尾）只動音量、時間鎖住 */
				var lk = 0.0005;
				drag = {pt: pt, prev: prev, moved: false, added: added,
					lock: Math.abs ( pt.time - clipIn ( clip ) ) < lk || Math.abs ( pt.time - clipOut ( clip ) ) < lk ||
						pt.time < lk || pt.time > clip.buffer.duration - lk};
				envState ();
				showEnvInfo ( svg, p, pt );
				drawEnvSvg ( clip, svg );
			});

			svg.addEventListener ('pointermove', function ( e ) {
				var p = envPos ( e, clip, svg );
				if (!p) return ;

				if (drag) {
					e.preventDefault ();
					e.stopPropagation ();
					var env = clip.env;
					var i = env.indexOf ( drag.pt );
					if (i < 0) return ;
					var lo = Math.max ( clipIn ( clip ), i > 0 ? env[i - 1].time + ENV_GAP : 0 );
					var hi = Math.min ( clipOut ( clip ), i < env.length - 1 ? env[i + 1].time - ENV_GAP : clipOut ( clip ) );
					if (!e.shiftKey && !drag.lock && hi >= lo) drag.pt.time = Math.max (lo, Math.min (hi, p.t));	// Shift = 只動音量、鎖住時間
					drag.pt.val = envPGain ( p.p );
					drag.moved = true;
					showEnvInfo ( svg, p, drag.pt );
					drawEnvSvg ( clip, svg );
					queuePlayRefresh ( false );				// 播放中：約 1 秒內更新聲音，放開時立即更新
					return ;
				}

				var h = envHit ( clip, svg, p.px, p.py );
				if (h !== env_hover) {
					env_hover = h;
					svg.style.cursor = h ? 'pointer' : 'crosshair';
					drawEnvSvg ( clip, svg );
				}
				showEnvInfo ( svg, p, h );
			});

			function end ( e ) {
				if (!drag) return ;
				e.stopPropagation ();
				var dg = drag;
				drag = null;
				try { svg.releasePointerCapture ( e.pointerId ); } catch (x) {}
				if (dg.moved || dg.added) {
					fixEnv ( clip );
					commitEnv ( dg.prev, tL ('mt.desc.env_edit', '編輯波封', 'Edit Envelope') );
				}
				showEnvInfo ( svg, null );
				drawEnvSvg ( clip, svg );
			}
			svg.addEventListener ('pointerup', end);
			svg.addEventListener ('pointercancel', end);
			svg.addEventListener ('pointerleave', function () {
				if (drag) return ;
				if (env_hover) { env_hover = null; drawEnvSvg ( clip, svg ); }
				showEnvInfo ( svg, null );
			});
		}

		/* 波封工具列（envelope-ui.js）和單軌共用；多軌時它透過下面的 Env* 介面操作「選取的片段」 */
		function envState () {
			app.fireEvent ('DidMtEnvState');
		}

		function envClip () {
			return findClip ( selected_clip );
		}

		function toggleEnvEdit ( val ) {
			env_edit = val === undefined ? !env_edit : !!val;
			app.el.classList[env_edit ? 'add' : 'remove'] ('pk_mt_envedit');		// [新增] 供 CSS：編輯中的片段加亮、其他片段變淡
			env_sel = env_hover = env_drag = null;
			render ();
			envState ();
			if (env_edit && !selected_clip)
				OneUp (tL ('mt.msg.env_pick', '先選一個片段，再點它的波形新增控制點', 'Select a clip, then click its waveform to add points'), 2200);
			return true;
		}

		function setClipEnvUse ( clip, use ) {
			if (!clip || !clip.env || !clip.env.length) {
				OneUp (tL ('mt.msg.env_none', '這個片段還沒有波封', 'This clip has no envelope yet'), 1200);
				return true;
			}
			if (!!clip.env_off === !use) return true;
			var prev = cloneState ();
			clip.env_off = !use;
			commitEnv ( prev, tL ('mt.desc.env_toggle', '切換波封', 'Toggle Envelope') );
			render ();
			OneUp (clip.env_off ? tL ('mt.msg.env_off', '波封：停用（原音量）', 'Envelope: off (original level)') :
				tL ('mt.msg.env_on', '波封：啟用', 'Envelope: on'), 900);
			return true;
		}

		function toggleClipEnv ( clip ) {
			return setClipEnvUse ( clip, !!(clip && clip.env_off) );
		}

		function clearClipEnv ( clip ) {
			if (!clip || !clip.env || !clip.env.length) return true;
			var prev = cloneState ();
			clip.env = null;
			clip.env_off = false;
			env_sel = env_hover = null;
			commitEnv ( prev, tL ('mt.desc.env_clear', '清除波封', 'Clear Envelope') );
			render ();
			OneUp (tL ('mt.msg.env_cleared', '已清除波封', 'Envelope cleared'), 900);
			return true;
		}

		/* 烘焙：把波封乘進這個片段的音訊（新 buffer，不動到其他共用同一 buffer 的片段），波封清除，可復原 */
		function bakeClipEnv ( clip ) {
			var E = envLib ();
			if (!clip || !E || !clipEnvOn ( clip ) || envIsUnity ( clip.env )) {
				OneUp (tL ('mt.msg.env_nobake', '沒有需要烘焙的波封', 'Nothing to bake'), 1200);
				return true;
			}
			var prev = cloneState ();
			var buf = copyClipBuffer ( clip );
			var chans = [];
			for (var c = 0; c < buf.numberOfChannels; ++c) chans.push ( buf.getChannelData ( c ) );
			E.applyToChannels ( chans, clip.env, buf.sampleRate, clipIn ( clip ) );

			clip.buffer = buf;
			clip.in = 0;
			clip.out = buf.duration;
			clip.env = null;
			clip.env_off = false;
			env_sel = env_hover = null;
			clampClipFades ( clip );
			commitEnv ( prev, tL ('mt.desc.env_bake', '烘焙波封', 'Bake Envelope') );
			render ();
			OneUp (tL ('mt.msg.env_baked', '已烘焙進音訊', 'Envelope baked into audio'), 1200);
			return true;
		}

		function selectClip ( clip ) {
			if (selected_clip === clip.id && selected_track === clip.track) {
				app.fireEvent ('DidSelectClip', clip);
				return ;
			}
			selected_clip = clip.id;
			selected_track = clip.track;
			render ();
			app.fireEvent ('DidSelectClip', clip);
		}

		function clearSelectedClip ( silent ) {
			if (!selected_clip) return false;
			stopFxPreview ( true );
			selected_clip = null;
			app.fireEvent ('DidDeselectClip');
			if (!silent) app.fireEvent ('DidDestroyRegion');
			render ();
			return true;
		}

		function regionTrack ( e ) {
			var node = e.target;
			while (node && node !== main) {
				if (node.getAttribute && node.getAttribute ('data-track'))
					return node.getAttribute ('data-track');
				node = node.parentNode;
			}
			return null;
		}

		function makeRegion ( start, end, loop, track ) {		// [修改] 新增 track：範圍屬於哪一軌（null＝全部軌道）
			return {
				id: 't',
				track: track || null,
				start: start,
				end: end,
				loop: !!loop,
				mt: true,
				element: region_el
			};
		}

		function setRegion ( start, end, seek, track ) {		// [修改] 新增 track；沒傳＝沿用目前範圍的軌道
			var a = clampTime ( start );
			var b = clampTime ( end );
			if (b < a) {
				var t = a;
				a = b;
				b = t;
			}
			if (b - a < 0.005) return clearRegion ();

			region = makeRegion ( a, b, region && region.loop, track === undefined ? (region && region.track) : track );
			if (seek && !play) setCursorTime ( region.start );
			else setMarkerTime ( region.start );
			renderRegion ();
			app.fireEvent ('DidCreateRegion', region);
			return region;
		}

		function finishRegionUpdate () {
			if (!region) return ;
			if (!play) {
				setCursorTime ( region.start );
				return ;
			}

			if (!region.loop) return ;
			var at = playingCursor ();
			if (at < region.start || at >= region.end)
				setCursorTime ( region.start );
		}

		function clearRegion () {
			if (!region) return false;
			region = null;
			renderRegion ();
			app.fireEvent ('DidSetLoop', 0);
			app.fireEvent ('DidDestroyRegion');
			return true;
		}

		function clearRegionForClipClick ( clip, e ) {
			if (!region) return false;
			if (clip && clip.id !== selected_clip && (!region.track || region.track === clip.track)) {		// [修改] 點到別軌的 clip 就清掉範圍
				var at = timeFromEvent ( e );
				if (at >= region.start && at < region.end) return false;
			}
			return clearRegion ();
		}

		/* [新增] 色塊疊層跟著選取框的位置與大小 */
		function syncRegionVis () {
			if (!region_vis || !region_el) return ;
			var rs = region_el.style;
			var vs = region_vis.style;
			vs.display = rs.display;
			vs.left = rs.left;
			vs.width = rs.width;
			vs.top = rs.top;
			vs.height = rs.height;
		}

		function renderRegion () {		// [修改] 原本的內容移到 renderRegionBox，這裡多同步色塊疊層
			renderRegionBox ();
			syncRegionVis ();
		}

		function renderRegionBox () {
			if (!region_el) return ;
			if (!region) {
				region_el.style.display = 'none';
				return ;
			}

			var start = clampTime ( region.start );
			var end = clampTime ( region.end );
			if (end <= start) {
				region_el.style.display = 'none';
				return ;
			}

			region_el.style.display = 'block';
			/* [新增] 範圍綁定某一軌時，只畫在那一軌的高度；否則維持原本整個高度 */
			var rtr = region.track && findTrack ( region.track );
			if (rtr) {
				region_el.style.top = (24 + trackTop ( rtr.id )) + 'px';
				region_el.style.height = trackHeight ( rtr ) + 'px';
			}
			else {
				region_el.style.top = '';
				if (region_full_h) region_el.style.height = region_full_h + 'px';
			}
			region_el.style.left = ((start * px_per_sec) >> 0) + 'px';
			region_el.style.width = Math.max (1, ((end - start) * px_per_sec) >> 0) + 'px';
		}

		function clipNodeFrom ( node ) {
			while (node && node !== main) {
				if (node.classList && node.classList.contains ('pk_mt_clip'))
					return node;
				node = node.parentNode;
			}
			return null;
		}

		function regionNodeAtEvent ( e ) {
			var pe = region_el.style.pointerEvents;
			region_el.style.pointerEvents = 'none';
			var node = d.elementFromPoint ( e.clientX, e.clientY );
			region_el.style.pointerEvents = pe;
			return node;
		}

		function clipNodeAtEvent ( e ) {
			var node = regionNodeAtEvent ( e );
			return clipNodeFrom ( node ) ? node : null;
		}

		function clipFromContext ( e ) {
			var cn = clipNodeFrom ( e.target );
			if (!cn) cn = clipNodeFrom ( clipNodeAtEvent ( e ) );
			return cn && findClip ( cn.getAttribute ('data-clip') );
		}

		function setContextClip ( clip ) {
			if (!clip || findClip (clip.id) !== clip) return null;
			selectClip ( clip );
			context_clip = clip;
			return clip;
		}

		function doContextClip ( fn ) {
			var clip = setContextClip ( context_clip );
			return clip && fn ( clip );
		}

		function buildClipContext () {
			if (!app._deps.ContextMenu) return ;
			mt_context = app._deps.ContextMenu ( main );
			mt_context.addOption (t('mt.ctx.open_editor'), function () {
				doContextClip ( loadClip );
			}, false);
			mt_context.addOption (t('mt.ctx.rename_clip'), function () {
				doContextClip ( renameSelectedClip );
			}, false);
			mt_context.addOption (t('mt.ctx.duplicate_clip'), function () {
				doContextClip ( duplicateSelectedClip );
			}, false);
			mt_context.addOption (t('mt.ctx.copy_clip'), function () {
				doContextClip ( copySelectedClip );
			}, false);
			mt_context.addOption (t('mt.ctx.split_here'), function () {
				doContextClip (function () { splitSelectedClip ( context_time ); });
			}, false);
			mt_context.addOption (t('mt.ctx.delete_clip'), function () {
				doContextClip ( deleteSelectedClip );
			}, false);
			mt_context.addOption (t('mt.ctx.crossfade'), function () {
				doContextClip (function ( clip ) {
					xfadeState ( clip ) && toggleXfade ();
				});
			}, false);
			mt_context.addOption (t('mt.ctx.fade_in'), function () {
				doContextClip (function () { applyFx ('FadeIn'); });
			}, false);
			mt_context.addOption (t('mt.ctx.fade_out'), function () {
				doContextClip (function () { applyFx ('FadeOut'); });
			}, false);
			/* [新增] 波封選項（接在最後，不影響上面 a[6] 的索引） */
			mt_context.addOption (tL ('mt.ctx.env_edit_on', '波封：編輯模式', 'Envelope: Edit Mode'), function () {
				doContextClip (function () { toggleEnvEdit (); });
			}, false);
			mt_context.addOption (tL ('mt.ctx.env_use', '波封：停用', 'Envelope: Disable'), function () {
				doContextClip ( toggleClipEnv );
			}, false);
			mt_context.addOption (tL ('mt.ctx.env_bake', '波封：烘焙進音訊', 'Envelope: Bake into Audio'), function () {
				doContextClip ( bakeClipEnv );
			}, false);
			mt_context.addOption (tL ('mt.ctx.env_clear', '波封：清除', 'Envelope: Clear'), function () {
				doContextClip ( clearClipEnv );
			}, false);
			mt_context.onOpen = function ( menu, div ) {
				var a = div.childNodes;
				var x = xfadeState ( context_clip );
				a[6].innerHTML = x === 2 ? t('mt.ctx.crossfade_off') : t('mt.ctx.crossfade_on');
				a[6].className = 'pk_ctx_action' + (x ? '' : ' pk_inact');
				/* [新增] 波封選項的文字與可用狀態：9 編輯模式、10 啟用／停用、11 烘焙、12 清除 */
				var has_env = !!(context_clip && context_clip.env && context_clip.env.length);
				a[9].innerHTML = env_edit ? tL ('mt.ctx.env_edit_off', '波封：結束編輯', 'Envelope: Exit Edit Mode') : tL ('mt.ctx.env_edit_on', '波封：編輯模式', 'Envelope: Edit Mode');
				a[10].innerHTML = context_clip && context_clip.env_off ? tL ('mt.ctx.env_enable', '波封：啟用', 'Envelope: Enable') : tL ('mt.ctx.env_use', '波封：停用', 'Envelope: Disable');
				a[10].className = 'pk_ctx_action' + (has_env ? '' : ' pk_inact');
				a[11].className = 'pk_ctx_action' + (has_env ? '' : ' pk_inact');
				a[12].className = 'pk_ctx_action' + (has_env ? '' : ' pk_inact');
				Pause ();
			};

			mt_lane_context = app._deps.ContextMenu ( lanes );
			mt_lane_context.addOption (t('context.select_visible'), function () {
				app.fireEvent ('RequestRegionSet');
			}, false);
			mt_lane_context.addOption (t('mt.ctx.add_channel_here'), function () {
				addTrack ( context_index );
			}, false);
			mt_lane_context.addOption (t('context.reset_zoom'), function () {
				app.fireEvent ('RequestZoomUI', 0);
			}, false);
			mt_lane_context.addOption (t('mt.ctx.add_silence'), function () {
				if (context_track) selected_track = context_track;
				setCursorTime ( context_time );
				app.fireEvent ('RequestFXUI_Silence');
			}, false);
			mt_lane_context.onOpen = function () {
				Pause ();
			};
		}

		function openLaneContext ( e ) {
			if (!mt_lane_context || clipFromContext ( e )) return false;
			var track = regionTrack ( e );
			if (!track) return false;
			focusMain ();
			e.preventDefault ();
			e.stopPropagation ();
			context_track = track;
			context_index = trackIndex ( track ) +
				(e.clientY > lane_by_track[track].getBoundingClientRect ().top +
					lane_by_track[track].offsetHeight / 2 ? 1 : 0);
			context_time = timeFromEvent ( e );
			mt_lane_context.open ( e );
			return true;
		}

		function openClipContext ( e ) {
			if (pan_dragged) {
				pan_dragged = false;
				return false;
			}
			var clip = clipFromContext ( e );
			if (!clip || !mt_context) return false;
			focusMain ();
			e.preventDefault ();
			e.stopPropagation ();
			context_time = timeFromEvent ( e );
			setContextClip ( clip );
			mt_context.open ( e );
			return true;
		}

		function cloneMouseEvent ( e ) {
			var ev = new MouseEvent (e.type, {
				bubbles: true,
				cancelable: true,
				view: w,
				detail: e.detail,
				screenX: e.screenX,
				screenY: e.screenY,
				clientX: e.clientX,
				clientY: e.clientY,
				ctrlKey: e.ctrlKey,
				altKey: e.altKey,
				shiftKey: e.shiftKey,
				metaKey: e.metaKey,
				button: e.button,
				buttons: e.buttons
			});
			if (e._touch) ev._touch = true;
			return ev;
		}

		function isRegionHandleEvent ( e ) {
			var cls = e.target && e.target.classList;
			return !!(cls && (
				cls.contains ('wavesurfer-handle-start') ||
				cls.contains ('wavesurfer-handle-end')
			));
		}

		function passMouseEventTo ( target, e ) {
			if (!target) return false;

			e.preventDefault ();
			e.stopPropagation ();
			target.dispatchEvent ( cloneMouseEvent ( e ) );
			return true;
		}

		function passRegionEventToClip ( e ) {
			if (e._touch) return false;
			if (isRegionHandleEvent ( e )) return false;
			return passMouseEventTo ( clipNodeAtEvent ( e ), e );
		}

		function startRegionEdit ( e ) {
			if (!region || (e.button !== undefined && e.button !== 0)) return ;
			if (!isRegionHandleEvent ( e )) {
				startRegionBodyEdit ( e );
				return ;
			}

			focusMain ();
			e.preventDefault ();
			e.stopPropagation ();
			if (!app.ui.InteractionHandler.checkAndSet ('multitrack-region')) return ;

			var cls = e.target && e.target.classList;
			var mode = cls && cls.contains ('wavesurfer-handle-start') ? -1 :
				(cls && cls.contains ('wavesurfer-handle-end') ? 1 : 0);
			var old_start = region.start;
			var old_end = region.end;
			var moved = false;

			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( ev ) {
				var time = snapTime ( timeFromEvent ( ev ), ev, null, 1 );

				ev.preventDefault ();
				moved = true;
				setRegion ( mode < 0 ? time : old_start, mode < 0 ? old_end : time );
				edgePan ( ev, edgeDirFromEvent ( ev ), move );
			}

			function up () {
				stopEdgePan ();
				stop_drag ();
				clearActiveDrag ( up );
				app.ui.InteractionHandler.forceUnset ('multitrack-region');
				if (moved) finishRegionUpdate ();
			}
		}

		function startRegionBodyEdit ( e ) {
			focusMain ();
			if (!e._touch) e.preventDefault ();
			e.stopPropagation ();

			var down_x = e.clientX;
			var down_y = e.clientY;
			var down_time = timeFromEvent ( e );
			var last_time = down_time;
			var old_start = region.start;
			var old_end = region.end;
			var is_touch = e._touch;
			var active = false;

			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( ev ) {
				var dx = ev.clientX - down_x;
				var dy = ev.clientY - down_y;
				if (!active) {
					if (Math.abs ( dx ) + Math.abs ( dy ) < 5) return ;
					if (is_touch && Math.abs ( dy ) > Math.abs ( dx )) {
						up ();
						return ;
					}
					if (!app.ui.InteractionHandler.checkAndSet ('multitrack-region')) {
						up ( ev );
						return ;
					}
					active = true;
				}

				var len = old_end - old_start;
				var time = timeFromEvent ( ev );
				var start = Math.max (0, Math.min (duration () - len,
					old_start + time - down_time));
				var a = snapTime ( start, ev, null, 1 );
				var b = snapTime ( start + len, ev, null, 1 ) - len;
				start = Math.max (0, Math.min (duration () - len,
					Math.abs (a - start) < Math.abs (b - start) ? a : b));
				ev.preventDefault ();
				setRegion ( start, start + len );
				edgePan ( ev, edgeDirFromRegion ( time, last_time ), move );
				last_time = time;
			}

			function up ( ev ) {
				stopEdgePan ();
				stop_drag ();
				clearActiveDrag ( up );
				if (active) {
					app.ui.InteractionHandler.forceUnset ('multitrack-region');
					finishRegionUpdate ();
					return ;
				}
				if (!ev) return ;

				var target = regionNodeAtEvent ( ev );
				var clip_node = clipNodeFrom ( target );
				var clip = clip_node && findClip ( clip_node.getAttribute ('data-clip') );
				if (clip) {
					clearRegionForClipClick ( clip, ev );
					selectClip ( clip );
					if (!ev.shiftKey) setClickTime ( snapTime ( timeFromEvent ( ev ), ev ), false );
					return ;
				}
				var track = regionTrack ({target: target});
				if (track) selected_track = track;
				clearSelectedClip ( true );
				clearRegion ();
				setClickTime ( snapTime ( timeFromEvent ( ev ), ev ), false );
				render ();
			}
		}

		function drawClipFades ( ctx, clip, wdt, hgt ) {
			var dur = clipLen ( clip );
			if (dur <= 0 || !(clip.fi || clip.fo)) return ;
			var fi = Math.min (wdt, (clip.fi || 0) / dur * wdt);
			var fo = Math.min (wdt, (clip.fo || 0) / dur * wdt);
			var _pkp = (window.PKPal ? window.PKPal () : {bg:'#000',wave:'#99c2c6',off:'#505253',limit:'#fff',rulerBg:'#111',rulerFg:'#aaa',meterBg:'#000',meterTick:'#ffffff',meterGrid:'rgba(255,255,255,0.28)',meterText:'#cfd8dc',recBg:'#101008',recWave:'#e13030',fade:'rgba(240,216,120,.75)',fadeFill:'rgba(240,216,120,.08)',beatMinor:'rgba(90,242,255,.09)',beatMajor:'rgba(240,216,120,.22)'});
			ctx.strokeStyle = _pkp.fade;
			ctx.fillStyle = _pkp.fadeFill;
			if (fi > 1) {
				ctx.beginPath ();
				ctx.moveTo (0, hgt);
				ctx.lineTo (fi, 0);
				ctx.lineTo (fi, hgt);
				ctx.closePath ();
				ctx.fill ();
				ctx.beginPath ();
				ctx.moveTo (0, hgt);
				ctx.lineTo (fi, 0);
				ctx.stroke ();
			}
			if (fo > 1) {
				var x = wdt - fo;
				ctx.beginPath ();
				ctx.moveTo (x, 0);
				ctx.lineTo (wdt, hgt);
				ctx.lineTo (x, hgt);
				ctx.closePath ();
				ctx.fill ();
				ctx.beginPath ();
				ctx.moveTo (x, 0);
				ctx.lineTo (wdt, hgt);
				ctx.stroke ();
			}
		}

		/* ========== [新增] 視窗式波形（解決放大後波形變模糊）==========
		 * 舊做法：整個片段只畫成最多 1000px 寬的畫布，再用 CSS 拉伸到片段寬度；放大越多越糊，高 DPI 螢幕也沒用裝置像素。
		 * 新做法：只畫「畫面看得到的範圍（前後各多留半個畫面）」，畫布以裝置像素（上限 2 倍）繪製，
		 * 位置用 left／width 對準；捲動到範圍外時由 scheduleWaveRefresh 補畫。 */
		var wave_refresh_raf = 0;

		function waveWindow ( ce, cw ) {
			var vw = main && main.clientWidth ? main.clientWidth : 1000;
			var left = parseFloat ( ce.style.left ) || 0;
			var sl = main ? main.scrollLeft : 0;
			var x0 = Math.max (0, Math.floor ( sl - left - vw * 0.5 ));
			var x1 = Math.min (cw, Math.ceil ( sl - left + vw * 1.5 ));
			if (x1 <= x0) {				// 片段整個在畫面外：先畫一小段，捲進來時再補
				x0 = x1 >= cw ? Math.max (0, cw - 2) : 0;
				x1 = Math.min (cw, x0 + 2);
			}
			return {x0: x0, x1: x1};
		}

		function drawClipWave ( clip, ce, canvas, cw, ch, tone ) {
			var buffer = clip.buffer;
			if (cw === undefined) cw = parseFloat ( ce.style.width ) || 64;
			if (ch === undefined) ch = parseFloat ( ce.style.height ) || 60;
			tone = tone || ce._tone || trackColor ( clip.track );

			var win = waveWindow ( ce, cw );
			var wcss = Math.max (1, win.x1 - win.x0);
			var r = Math.min (w.devicePixelRatio || 1, 2);
			if (wcss * r > 8192) r = 8192 / wcss;
			var hcss = Math.max (22, ch - 8);
			var pw = Math.max (1, Math.round ( wcss * r ));
			var ph = Math.max (1, Math.round ( hcss * r ));

			canvas.width = pw;
			canvas.height = ph;
			canvas.style.cssText = 'position:absolute;left:' + win.x0 + 'px;top:0;width:' + wcss + 'px;height:' + hcss + 'px';
			canvas._win = {x0: win.x0, x1: win.x1, cw: cw};

			var ctx = canvas.getContext ('2d', {alpha:false});
			ctx.fillStyle = tone[0];
			ctx.fillRect (0, 0, pw, ph);
			ctx.fillStyle = tone[1];

			var data = buffer.getChannelData (0);
			var sr = buffer.sampleRate;
			var from = Math.max (0, (clipIn ( clip ) * sr) >> 0);
			var to = Math.min (data.length, (clipOut ( clip ) * sr) >> 0);
			var len = Math.max (1, to - from);
			var mid = ph >> 1;
			var peaks = null;
			var spp = len / Math.max (1, cw) / r;		// 每個「裝置像素」對應幾個取樣

			if (spp >= wave_peak_step) peaks = getWavePeaks ( buffer );

			for (var i = 0; i < pw; ++i) {
				var s0 = from + ((win.x0 + i / r) / cw) * len;
				var s1 = from + ((win.x0 + (i + 1) / r) / cw) * len;
				var off = Math.max (from, Math.min (to - 1, s0 >> 0));
				var end = Math.max (off + 1, Math.min (to, s1 >> 0));
				var max = 0;
				var min = 0;

				if (peaks) {
					var last = peaks.max.length - 1;
					var p0 = Math.min (last, (off / wave_peak_step) >> 0);
					var p1 = Math.min (last, ((end - 1) / wave_peak_step) >> 0);
					for (var p = p0; p <= p1; ++p) {
						if (peaks.max[p] > max) max = peaks.max[p];
						if (peaks.min[p] < min) min = peaks.min[p];
					}
				}
				else {
					// 多取一個取樣點：放到很大時，相鄰兩點之間會連成線，不會變成一顆一顆的點
					var stop = Math.min (to - 1, end);
					var stride = Math.max (1, Math.ceil ( (stop - off) / 16 ));
					for (var j = off; j <= stop; j += stride) {
						var v = data[j] || 0;
						if (v > max) max = v;
						else if (v < min) min = v;
					}
				}
				ctx.fillRect (i, mid - max * mid, 1, Math.max (1, (max - min) * mid));
			}

			/* [新增] 缺檔的占位：灰色斜線（只表示「這裡有素材，但還沒連結」，不是真波形） */
			if (isMissingBuf ( buffer )) {
				ctx.save ();
				ctx.fillStyle = 'rgba(128,128,128,.28)';
				ctx.fillRect (0, 0, pw, ph);
				ctx.strokeStyle = 'rgba(200,200,200,.35)';
				ctx.lineWidth = Math.max (1, r);
				var gap = 12 * r;
				ctx.beginPath ();
				for (var hx = -ph; hx < pw; hx += gap) { ctx.moveTo (hx, ph); ctx.lineTo (hx + ph, 0); }
				ctx.stroke ();
				ctx.restore ();
			}

			if (clip.fi || clip.fo) {
				ctx.save ();
				ctx.translate ( -win.x0 * r, 0 );
				drawClipFades ( ctx, clip, cw * r, ph );
				ctx.restore ();
			}
		}

		/* 捲動後：還在可見範圍內的片段，若畫布涵蓋不到目前畫面，就用新位置重畫 */
		function scheduleWaveRefresh () {
			if (wave_refresh_raf || !main) return ;
			wave_refresh_raf = w.requestAnimationFrame (function () {
				wave_refresh_raf = 0;
				if (!main) return ;
				var vw = main.clientWidth;
				var sl = main.scrollLeft;
				for (var id in clip_els) {
					var ce = clip_els[id];
					var cv = ce && ce._cv;
					var clip = findClip ( id );
					if (!cv || !cv._win || !clip) continue;
					var cw = parseFloat ( ce.style.width ) || 0;
					if (cv._win.cw !== cw) continue;			// 縮放手勢進行中，等放開後整個重畫
					var left = parseFloat ( ce.style.left ) || 0;
					var nx0 = Math.max (0, sl - left);
					var nx1 = Math.min (cw, sl - left + vw);
					if (nx1 <= nx0) continue;					// 不在畫面內
					if (cv._win.x0 <= nx0 && cv._win.x1 >= nx1) continue;
					drawClipWave ( clip, ce, cv );
				}
			});
		}

		function drawWave ( clip, canvas, w, h, tone ) {
			var buffer = clip.buffer;
			var pw = w !== undefined ? w : canvas.parentNode.offsetWidth;
			var ph = h !== undefined ? h : canvas.parentNode.offsetHeight;
			var wdt = Math.min (1000, Math.max (64, pw || 64));
			var hgt = Math.max (22, ph - 8);
			tone = tone || trackColor ( clip.track );
			canvas.width = wdt;
			canvas.height = hgt;

			var ctx = canvas.getContext ('2d', {alpha:false});
			ctx.fillStyle = tone[0];
			ctx.fillRect (0, 0, wdt, hgt);
			ctx.fillStyle = tone[1];

			var data = buffer.getChannelData (0);
			var from = Math.max (0, (clipIn ( clip ) * buffer.sampleRate) >> 0);
			var to = Math.min (data.length, (clipOut ( clip ) * buffer.sampleRate) >> 0);
			var len = Math.max (1, to - from);
			var step = Math.max (1, (len / wdt) >> 0);
			var mid = hgt >> 1;

			if (step >= wave_peak_step) {
				var peaks = getWavePeaks ( buffer );
				var peak_max = peaks.max;
				var peak_min = peaks.min;
				var peak_last = peak_max.length - 1;

				for (var x = 0; x < wdt; ++x) {
					var max = 0;
					var min = 0;
					var off = from + x * step;
					var end = Math.min (to, off + step);
					var p0 = Math.min (peak_last, (off / wave_peak_step) >> 0);
					var p1 = Math.min (peak_last, ((end - 1) / wave_peak_step) >> 0);

					for (var p = p0; p <= p1; ++p) {
						if (peak_max[p] > max) max = peak_max[p];
						if (peak_min[p] < min) min = peak_min[p];
					}
					ctx.fillRect (x, mid - (max * mid), 1, Math.max (1, (max - min) * mid));
				}
				drawClipFades ( ctx, clip, wdt, hgt );
				return ;
			}

			for (var x2 = 0; x2 < wdt; ++x2) {
				var max2 = 0;
				var min2 = 0;
				var off2 = from + x2 * step;
				for (var j2 = 0; j2 < step; j2 += 24) {
					var v2 = data[off2 + j2] || 0;
					if (v2 > max2) max2 = v2;
					else if (v2 < min2) min2 = v2;
				}
				ctx.fillRect (x2, mid - (max2 * mid), 1, Math.max (1, (max2 - min2) * mid));
			}
			drawClipFades ( ctx, clip, wdt, hgt );
		}

		function renderRecPreview () {
			if (!rec) return ;

			var lane = lane_by_track[rec.track];
			if (!lane) return ;

			if (!rec_el || !rec_el.parentNode) {
				rec_el = d.createElement ('div');
				rec_el.className = 'pk_mt_clip pk_mt_rec_clip';
				rec_el.innerHTML = '<canvas></canvas><span>' + t('mt.recording') + '</span>';
				rec_canvas = rec_el.firstChild;
				lane.appendChild ( rec_el );
			}
			else if (!rec_canvas) rec_canvas = rec_el.firstChild;

			var seconds = Math.max (
				(rec.len || rec.buffers.length * rec.size) / rec.ctx.sampleRate,
				rec.t0 ? (w.performance.now () - rec.t0) / 1000 : 0
			);
			var cw = Math.max (clip_min_w, (seconds * px_per_sec) >> 0);
			var ch = Math.max (30, trackHeight ( findTrack ( rec.track ) ) - 16);
			rec_el.style.left = ((rec.start * px_per_sec) >> 0) + 'px';
			rec_el.style.width = cw + 'px';
			rec_el.style.height = ch + 'px';
			drawRecWave ( rec.buffers, rec_canvas, cw, ch );

			if (!rec.buffers.length && !rec.stopping && !rec_raf)
				rec_raf = w.requestAnimationFrame (function () {
					rec_raf = 0;
					renderRecPreview ();
				});
		}

		function drawRecWave ( buffers, canvas, w, h ) {
			var pw = w !== undefined ? w : canvas.parentNode.offsetWidth;
			var ph = h !== undefined ? h : canvas.parentNode.offsetHeight;
			var wdt = Math.min (1000, Math.max (64, pw || 64));
			var hgt = Math.max (22, ph - 8);
			if (!buffers.length) {
				canvas.width = wdt;
				canvas.height = hgt;
				var bg = canvas.getContext ('2d', {alpha:false});
				bg.fillStyle = (window.PKPal ? window.PKPal () : {bg:'#000',wave:'#99c2c6',off:'#505253',limit:'#fff',rulerBg:'#111',rulerFg:'#aaa',meterBg:'#000',meterTick:'#ffffff',meterGrid:'rgba(255,255,255,0.28)',meterText:'#cfd8dc',recBg:'#101008',recWave:'#e13030',fade:'rgba(240,216,120,.75)',fadeFill:'rgba(240,216,120,.08)',beatMinor:'rgba(90,242,255,.09)',beatMajor:'rgba(240,216,120,.22)'}).recBg;
				bg.fillRect (0, 0, wdt, hgt);
				return ;
			}

			var total = buffers.length * buffers[0].length;
			var step = Math.max (1, (total / wdt) >> 0);
			var mid = hgt >> 1;

			canvas.width = wdt;
			canvas.height = hgt;

			var ctx = canvas.getContext ('2d', {alpha:false});
			var _pkp = (window.PKPal ? window.PKPal () : {bg:'#000',wave:'#99c2c6',off:'#505253',limit:'#fff',rulerBg:'#111',rulerFg:'#aaa',meterBg:'#000',meterTick:'#ffffff',meterGrid:'rgba(255,255,255,0.28)',meterText:'#cfd8dc',recBg:'#101008',recWave:'#e13030',fade:'rgba(240,216,120,.75)',fadeFill:'rgba(240,216,120,.08)',beatMinor:'rgba(90,242,255,.09)',beatMajor:'rgba(240,216,120,.22)'});
			ctx.fillStyle = _pkp.recBg;
			ctx.fillRect (0, 0, wdt, hgt);
			ctx.fillStyle = _pkp.recWave;

			for (var x = 0; x < wdt; ++x) {
				var max = 0;
				var min = 0;
				var off = x * step;

				for (var j = 0; j < step; j += 24) {
					var pos = off + j;
					var b = buffers[(pos / buffers[0].length) >> 0];
					var v = b ? b[pos % buffers[0].length] || 0 : 0;
					if (v > max) max = v;
					else if (v < min) min = v;
				}
				ctx.fillRect (x, mid - (max * mid), 1, Math.max (1, (max - min) * mid));
			}
		}

		function bindClipDrag ( ce, clip ) {
			var down_x = 0;
			var down_y = 0;
			var old_start = 0;
			var old_track = null;
			var old_top = 0;
			var old_h = 0;
			var old_in = 0;
			var old_out = 0;
			var old_fi = 0;
			var old_fo = 0;
			var drag_mode = 0;
			var trim_canvas = null;
			var trim_redraw = 0;
			var prev = null;
			var moved = false;
			var did_move = false;
			var stop_drag = null;
			var last_ns = 0;
			var stick_t = null;
			var stick_edge = 0;

			bindDown ( ce, function ( e ) {
				if (e._touch && selected_clip !== clip.id) {
					return startClipTouchSelect ( e, clip );
				}
				if ((e.button !== undefined && e.button !== 0) || e.which === 3) return ;

				var cls = e.target && e.target.classList;
				drag_mode = cls && cls.contains ('pk_mt_trim_l') ? 1 :
					(cls && cls.contains ('pk_mt_trim_r') ? 2 :
					(cls && cls.contains ('pk_mt_fade_l') ? 3 :
					(cls && cls.contains ('pk_mt_fade_r') ? 4 : 0)));
				focusMain ();
				if (!e._touch || drag_mode) e.preventDefault ();
				e.stopPropagation ();
				/* [修改] 依「手型／選取」工具與 Shift 決定：畫選取範圍、移動畫面、或（已選取的 clip）移動 clip */
				var pick_cb = e.shiftKey ? function () { selectClip ( clip ); } : function ( ev ) {
					setClickTime ( snapTime ( timeFromEvent ( ev || e ), ev || e ), false );
					clearRegionForClipClick ( clip, ev || e );
					selectClip ( clip );
				};
				var range_done = function () { selectClip ( clip ); };		// [新增] 範圍拖完後選取這個 clip，效果才會只套用在範圍內的這一段
				if (!drag_mode && selected_clip !== clip.id) {
					return useSelectDrag ( e )
						? startRangeSelect ( e, pick_cb, false, range_done )
						: startHandDrag ( e, pick_cb );
				}
				if (!drag_mode && useSelectDrag ( e ) && !clipGrip ( e, ce )) {
					return startRangeSelect ( e, pick_cb, true, range_done );
				}

				down_x = e.clientX;
				down_y = e.clientY;
				old_start = clip.start;
				old_track = clip.track;
				old_top = trackTop ( old_track );
				old_h = trackHeight ( findTrack ( old_track ) );
				old_in = clipIn ( clip );
				old_out = clipOut ( clip );
				old_fi = clip.fi || 0;
				old_fo = clip.fo || 0;
				last_ns = old_start;
				stick_t = null;
				stick_edge = 0;
				prev = cloneState ();
				moved = false;
				did_move = false;
				if (!app.ui.InteractionHandler.checkAndSet ('multitrack')) return (false);
				ce.classList.add ('pk_drag');
				if (drag_mode) startTrimView ();
				else ce.style.willChange = 'transform';
				stop_drag = bindDrag ( e, move, up );
				setActiveDrag ( up );
			});

			function startClipTouchSelect ( e, clip ) {
				e.stopPropagation ();
				var cb = function ( ev ) {
					setCursorTime ( snapTime ( timeFromEvent ( ev ), ev ) );
					clearRegionForClipClick ( clip, ev );
					selectClip ( clip );
				};
				/* [修改] 觸控也依工具模式：手型＝拖曳移動畫面，選取＝橫向拖曳選範圍 */
				return useSelectDrag ( e )
					? startRangeSelect ( e, cb, false, function () { selectClip ( clip ); } )
					: startHandDrag ( e, cb );
			}

			function startTrimView () {
				trim_canvas = ce.getElementsByTagName ('canvas')[0];
				if (!trim_canvas) return ;
				ce.style.willChange = 'left,width';
			}

			function updateTrimView () {
				if (!trim_canvas) return ;
				if (trim_redraw) return ;
				trim_redraw = w.requestAnimationFrame (function () {
					trim_redraw = 0;
					if (!trim_canvas) return ;
					drawClipWave ( clip, ce, trim_canvas );		// [修改] 配合視窗式波形
				});
			}

			function clearTrimView () {
				if (trim_redraw) {
					w.cancelAnimationFrame ( trim_redraw );
					trim_redraw = 0;
				}
				if (!trim_canvas) return ;
				trim_canvas.style.width = '';
				trim_canvas.style.maxWidth = '';
				trim_canvas.style.transform = '';
				trim_canvas.style.transformOrigin = '';
				trim_canvas = null;
			}

			function move ( e ) {
				var dx = e.clientX - down_x;
				var dy = e.clientY - down_y;
				if (!moved && Math.abs (dx) + Math.abs (dy) < 4) return ;
				if (!moved && e._touch && !drag_mode && Math.abs (dy) > Math.abs (dx)) {
					up ();
					return ;
				}
				moved = true;
				did_move = true;
				e.preventDefault ();

				if (drag_mode === 1 || drag_mode === 2) {
					trimClip ( dx / px_per_sec, e );
					publishDuration ();
					var cw = Math.max (clip_min_w, (clipLen ( clip ) * px_per_sec) >> 0);
					ce.style.left = ((clip.start * px_per_sec) >> 0) + 'px';
					ce.style.width = cw + 'px';
					placeFadeHandles ( ce, clip, cw );
					updateTrimView ();
					queuePlayRefresh ();
					return ;
				}
				if (drag_mode === 3 || drag_mode === 4) {
					fadeClip ( dx / px_per_sec, e );
					placeFadeHandles ( ce, clip, Math.max (clip_min_w, (clipLen ( clip ) * px_per_sec) >> 0) );
					updateTrimView ();
					queuePlayRefresh ();
					return ;
				}

				var new_index = trackIndexAt ( old_top + (old_h / 2) + dy );
				if (tracks[new_index] && tracks[new_index].id !== clip.track) {
					clip.track = tracks[new_index].id;
					selected_track = clip.track;
					lane_by_track[clip.track].appendChild ( ce );
					ce.style.height = Math.max (30, trackHeight ( tracks[new_index] ) - 16) + 'px';
					stick_edge = 0; stick_t = null;
				}

				var ns_raw = Math.max (0, old_start + dx / px_per_sec);
				var ns = ns_raw;
				var len = clipLen ( clip );
				if (stick_edge) {
					var raw = stick_edge < 0 ? ns_raw : ns_raw + len;
					if (Math.abs (raw - stick_t) < snapHoldLimit ( stick_t )) raw = stick_t;
					else { stick_edge = 0; stick_t = null; }
					if (stick_edge) ns = stick_edge < 0 ? raw : raw - len;
				}
				if (!stick_edge) {
					var sl = snapPassTime ( ns_raw, last_ns, e, clip );
					var sr = snapPassTime ( ns_raw + len, last_ns + len, e, clip );
					if (sl !== null || sr !== null) {
						if (sr === null || (sl !== null && Math.abs (sl - ns_raw) <= Math.abs (sr - ns_raw - len))) {
							stick_edge = -1; stick_t = sl; ns = sl;
						}
						else {
							stick_edge = 1; stick_t = sr; ns = sr - len;
						}
					}
				}
				clip.start = Math.max (0, ns);
				last_ns = ns_raw;
				publishDuration ();
				/* [新增] 拖曳中可以跨過別的 clip；若放開會重疊（且沒按 Alt），先把它變淡，提示放開後會吸附到空位 */
				ce.style.opacity = (!e.altKey && Math.abs (freeStartFor ( clip, clip.start ) - clip.start) > 0.001) ? '0.55' : '';
				ce.style.transform = 'translate3d(' +
					(((clip.start - old_start) * px_per_sec) >> 0) +
					'px,0,0)';
				queuePlayRefresh ();
			}

			function up ( e ) {
				if (stop_drag) stop_drag ();
				clearActiveDrag ( up );
				ce.classList.remove ('pk_drag');
				ce.style.transform = '';
				ce.style.opacity = '';
				ce.style.willChange = '';
				clearTrimView ();
				app.ui.InteractionHandler.forceUnset ('multitrack');

				/* [新增] 移動放開時：同軌 clip 不可重疊，吸附到最近的空位；按住 Alt 放開則允許重疊（拿來做交叉淡化） */
				if (did_move && !drag_mode && !(e && e.altKey)) {
					var fs = freeStartFor ( clip, clip.start );
					if (Math.abs (fs - clip.start) > 0.0005) {
						clip.start = Math.max (0, fs);
						publishDuration ();
					}
				}

				if (did_move && (
					Math.abs (clip.start - old_start) > 0.001 ||
					Math.abs (clipIn (clip) - old_in) > 0.001 ||
					Math.abs (clipOut (clip) - old_out) > 0.001 ||
					Math.abs ((clip.fi || 0) - old_fi) > 0.001 ||
					Math.abs ((clip.fo || 0) - old_fo) > 0.001 ||
					clip.track !== old_track
				)) {
					pushState ( prev, drag_mode > 2 ? t('mt.desc.fade_clip') : (drag_mode ? t('mt.desc.trim_clip') : t('mt.desc.move_clip')) );
					queuePlayRefresh ( true );
					render ();
					return ;
				}

				if (!e) return ;
				if (!e.shiftKey) setClickTime ( snapTime ( timeFromEvent ( e ), e ), false );
				clearRegionForClipClick ( clip, e );
				selectClip ( clip );
			}

			function trimClip ( diff, e ) {
				var min = Math.min (0.05, clip.buffer.duration);
				if (drag_mode === 1) {
					var next_in = old_in + diff;
					var next_start = old_start + diff;

					if (next_start < 0) {
						next_in -= next_start;
						next_start = 0;
					}
					if (next_in < 0) {
						next_start -= next_in;
						next_in = 0;
					}
					if (next_in > old_out - min) {
						next_in = old_out - min;
						next_start = old_start + (next_in - old_in);
					}
					next_start = snapTime ( next_start, e, clip );
					next_in = old_in + next_start - old_start;
					if (next_in < 0) {
						next_start -= next_in;
						next_in = 0;
					}
					if (next_in > old_out - min) {
						next_in = old_out - min;
						next_start = old_start + (next_in - old_in);
					}

					clip.in = Math.max (0, next_in);
					clip.start = Math.max (0, next_start);
				}
				else {
					var next_out = Math.max (old_in + min, Math.min (clip.buffer.duration, old_out + diff));
					var end = snapTime ( old_start + next_out - old_in, e, clip );
					clip.out = Math.max (old_in + min, Math.min (clip.buffer.duration, old_in + end - old_start));
				}
				clampClipFades ( clip );
			}

			function fadeClip ( diff, e ) {
				if (drag_mode === 3)
					setClipFade ( clip, 1, snapTime ( clip.start + old_fi + diff, e, clip ) - clip.start );
				else {
					var end = clipEnd ( clip );
					setClipFade ( clip, 0, end - snapTime ( end - old_fo + diff, e, clip ) );
				}
			}
		}

		function trackIndex ( id ) {
			for (var i = 0; i < tracks.length; ++i)
				if (tracks[i].id === id) return i;
			return 0;
		}

		function stopDrag ( e ) {
			e.preventDefault ();
			e.stopPropagation ();
		}

		function touchDragEvent ( e, end ) {
			if (!e.touches && !e.changedTouches) return e;
			var list = end ? e.changedTouches : e.touches;
			var t = (list && list[0]) ||
				(e.changedTouches && e.changedTouches[0]) ||
				(e.touches && e.touches[0]);
			if (!t) return null;
			return {
				_touch: true,
				type: 'mousedown',
				target: e.target,
				button: 0,
				buttons: 1,
				detail: 1,
				clientX: t.clientX,
				clientY: t.clientY,
				screenX: t.screenX,
				screenY: t.screenY,
				ctrlKey: e.ctrlKey,
				altKey: e.altKey,
				shiftKey: e.shiftKey,
				metaKey: e.metaKey,
				timeStamp: e.timeStamp,
				preventDefault: function () { e.preventDefault (); },
				stopPropagation: function () { e.stopPropagation (); }
			};
		}

		function bindDown ( el, fn ) {
			el.onmousedown = function ( e ) {
				if (touch_down_time && w.performance.now () - touch_down_time < 700) return ;
				return fn ( e );
			};
			el.addEventListener ('touchstart', function ( e ) {
				if (e.touches.length !== 1) return ;
				touch_down_time = w.performance.now ();
				var ev = touchDragEvent ( e );
				if (ev) fn ( ev );
			}, {passive:false});
		}

		function bindDrag ( e, move, up ) {
			if (!e._touch) {
				d.addEventListener ('mousemove', move, false);
				d.addEventListener ('mouseup', up, false);
				return function () {
					d.removeEventListener ('mousemove', move);
					d.removeEventListener ('mouseup', up);
				};
			}

			function touchMove ( ev ) {
				if (ev.touches.length !== 1) {
					touchEnd ( ev );
					return ;
				}
				var t = touchDragEvent ( ev );
				if (t) move ( t );
			}

			function touchEnd ( ev ) {
				touch_down_time = w.performance.now ();
				var t = touchDragEvent ( ev, true );
				up ( t );
			}

			d.addEventListener ('touchmove', touchMove, {passive:false});
			d.addEventListener ('touchend', touchEnd, false);
			d.addEventListener ('touchcancel', touchEnd, false);
			return function () {
				d.removeEventListener ('touchmove', touchMove, false);
				d.removeEventListener ('touchend', touchEnd, false);
				d.removeEventListener ('touchcancel', touchEnd, false);
			};
		}

		function wheelZoom ( e ) {
			var info = app.wheelInfo ( e );
			e.preventDefault ();
			e.stopPropagation ();
			if (!hasClips ()) return ;

			/* [新增] Alt＋滾輪：垂直縮放（音軌高度）；往上滾放大、往下滾縮小，和水平縮放方向一致 */
			if (e.altKey && !info.pinch) {
				wheel_zoom_delta = 0;
				var dy = info.y || info.x;
				var tnow = e.timeStamp || w.performance.now ();
				if (!dy || tnow - throttle_wheel_v < 30) return ;
				throttle_wheel_v = tnow;
				var ratio = main ? main.scrollTop / row_h : 0;		// 保持目前看到的音軌位置
				row_h = Math.max (min_track_h, Math.min (ROW_H_MAX, row_h * app.wheelZoomFactor ( dy * 0.8 )));
				render ();
				if (main) main.scrollTop = ratio * row_h;
				fireZoom ();
				return ;
			}

			/* [新增] 依滾輪模式重新分配：'h'＝滾輪左右、Shift 上下；'z'＝滾輪縮放、Shift 左右；'v'＝原本行為 */
			var zoom_wheel = false;
			if (!info.pinch) {
				if (mt_wheel === 'h') {
					if (e.shiftKey) {
						info.y = info.x || info.y;
						info.x = 0;
					}
					else if (Math.abs ( info.y ) > Math.abs ( info.x )) {
						info.x = info.y;
						info.y = 0;
					}
				}
				else if (mt_wheel === 'z' && !e.shiftKey && Math.abs ( info.y ) > Math.abs ( info.x )) {
					zoom_wheel = true;
				}
			}

			if (info.pinch || zoom_wheel) {		// [修改] 原本只有 info.pinch
				var now = e.timeStamp || w.performance.now ();
				if (now - throttle_wheel > 180) wheel_zoom_delta = 0;
				var y = zeroZoomFlip ( info.y, wheel_zoom_delta );
				wheel_zoom_delta = info.y;
				if (!y) return ;
				if (now - throttle_wheel < 16) return ;
				throttle_wheel = now;
				zoomAtEvent ( e, app.wheelZoomFactor ( y * 1.45 ) );
				return ;
			}

			wheel_zoom_delta = 0;
			if (info.x || info.y) panView ( info.x, info.y );
		}

		function zeroZoomFlip ( val, prev ) {
			return (val && prev && (val < 0) !== (prev < 0)) ? 0 : val;
		}

		function pinchStep ( e, delta, prev, last, x ) {
			delta = zeroZoomFlip ( delta, last || 0 );
			if (delta) zoomAtEvent ( x === undefined ? e : {clientX: x}, (prev + delta) / prev );
			return delta;
		}

		function beginTouchZoom ( info ) {
			cancelActiveDrag ();
			touch_zoom = info;
			touch_zoom.delta = 0;
			touchZoomDoc ( true );
		}

		function zoomAtEvent ( e, factor ) {
			var rect = main.getBoundingClientRect ();
			var x = typeof e.clientX === 'number' ?
				e.clientX :
				rect.left + main.clientWidth / 2;
			var where = (x - rect.left) / Math.max (1, main.clientWidth);
			if (where < 0) where = 0;
			else if (where > 1) where = 1;
			zoomTo ( px_per_sec * factor,
				(main.scrollLeft + where * main.clientWidth) / px_per_sec,
				where );
		}

		function gestureStart ( e ) {
			e.preventDefault ();
			if (!hasClips ()) return ;
			cancelActiveDrag ();
			touch_zoom = null;
			touchZoomDoc ( false );
			gesture_zoom = {scale: e.scale || 1, delta: 0};
		}

		function gestureChange ( e ) {
			e.preventDefault ();
			if (!hasClips ()) return ;
			if (!gesture_zoom) gestureStart ( e );
			var scale = e.scale || 1;
			var prev = gesture_zoom.scale || 1;
			gesture_zoom.delta = pinchStep ( e, scale - prev, prev, gesture_zoom.delta );
			gesture_zoom.scale = scale;
		}

		function gestureEnd ( e ) {
			if (e) e.preventDefault ();
			gesture_zoom = null;
			finishZoom ();
		}

		function touchZoomInfo ( e ) {
			if (!e.touches || e.touches.length < 2) return null;
			var a = e.touches[0];
			var b = e.touches[1];
			var dx = b.clientX - a.clientX;
			var dy = b.clientY - a.clientY;

			return {
				x: (a.clientX + b.clientX) / 2,
				dist: Math.sqrt ( dx * dx + dy * dy )
			};
		}

		function touchZoomStart ( e ) {
			if (gesture_zoom) return ;
			var info = touchZoomInfo ( e );
			if (!info || !hasClips ()) return ;

			e.preventDefault ();
			e.stopPropagation ();
			beginTouchZoom ( info );
		}

		function touchZoomMove ( e ) {
			if (gesture_zoom) return ;
			var info = touchZoomInfo ( e );
			if (!info || !hasClips ()) return touchZoomEnd ();

			e.preventDefault ();
			e.stopPropagation ();
			if (!touch_zoom) return beginTouchZoom ( info );
			if (!touch_zoom.dist || !info.dist) return ;

			var now = w.performance.now ();
			if (now - throttle_wheel < 16) return ;
			throttle_wheel = now;
			var prev = touch_zoom;
			info.delta = pinchStep ( null, info.dist - prev.dist, prev.dist, prev.delta, info.x );
			touch_zoom = info;
		}

		function touchZoomEnd () {
			touch_zoom = null;
			touchZoomDoc ( false );
			if (!gesture_zoom) finishZoom ();
		}

		function touchZoomDoc ( on ) {
			if (touch_zoom_doc === on) return ;
			var fn = on ? 'addEventListener' : 'removeEventListener';
			d[fn] ('touchmove', touchZoomMove, {passive:false,capture:true});
			d[fn] ('touchend', touchZoomEnd, true);
			d[fn] ('touchcancel', touchZoomEnd, true);
			touch_zoom_doc = on;
		}

		function timeFromEvent ( e ) {
			var rect = lanes.getBoundingClientRect ();
			return Math.max (0, (e.clientX - rect.left) / px_per_sec);
		}

		function isRulerEvent ( e ) {
			var target = e && e.target;
			if (target === ruler || target === ruler_canvas) return true;
			return !!(target && target.classList && (
				target.classList.contains ('pk_mt_tick') ||
				target.classList.contains ('pk_mt_timeline')
			));
		}

		function hoverTime ( e ) {
			if (e.timeStamp - throttle_hover < 58) return ;
			throttle_hover = e.timeStamp;
			app.fireEvent ('DidHoverTime', clampTime ( timeFromEvent ( e ) ));
		}

		function eachSnap ( skip, flags, fn ) {
			fn ( cursor );
			fn ( marker );
			if (!(flags & 1) && region) {
				fn ( region.start );
				fn ( region.end );
			}
			for (var i = 0; i < clips.length; ++i) {
				var c = clips[i];
				if (c === skip) continue;
				if (skip && skip.track && c.track !== skip.track) continue;
				fn ( c.start );
				var ce = clipEnd ( c );
				fn ( ce );
				if (c.fi) fn ( c.start + c.fi );
				if (c.fo) fn ( ce - c.fo );
			}
		}

		function snapTime ( t, e, skip, flags ) {
			if (e && e.altKey) return Math.max (0, t);
			var lim = ((flags & 1) ? region_snap_px : snap_px) / px_per_sec;
			var best = t;
			eachSnap (skip, flags, function ( v ) {
				var dlt = Math.abs (v - t);
				if (dlt < lim) { lim = dlt; best = v; }
			});
			if (beat_on && beat_snap) {
				var beat = beatStep ();
				var val = Math.round (t / beat) * beat;
				var dlt = Math.abs (val - t);
				if (dlt < Math.min (lim, beat_snap_px / px_per_sec)) best = val;
			}
			return Math.max (0, best);
		}

		function snapHoldLimit ( t ) {
			if (beat_on && beat_snap) {
				var beat = beatStep ();
				if (Math.abs (Math.round (t / beat) * beat - t) < 0.000001)
					return beat_snap_px / px_per_sec;
			}
			return snap_px / px_per_sec;
		}

		function snapPassTime ( t, from, e, skip, flags ) {
			if (e && e.altKey) return null;
			var lim = ((flags & 1) ? region_snap_px : snap_px) / px_per_sec;
			var best = null;
			var dir = t < from ? -1 : (t > from ? 1 : 0);
			if (!dir) return null;
			eachSnap (skip, flags, function ( v ) {
				var dlt = Math.abs (v - t);
				if (dlt >= lim) return ;
				if (dir < 0 ? !(from >= v && t <= v) :
					!(from <= v && t >= v)) return ;
				lim = dlt; best = v;
			});
			if (beat_on && beat_snap) {
				var beat = beatStep ();
				var val = Math.round (t / beat) * beat;
				var dlt = Math.abs (val - t);
				if (dlt < Math.min (lim, beat_snap_px / px_per_sec) && (dir < 0 ? from >= val && t <= val :
					from <= val && t >= val)) best = val;
			}
			return best;
		}

		function stopEdgePan () {
			edge_pan_dir = 0;
			edge_pan_ev = edge_pan_update = null;
			if (edge_pan_raf) {
				w.cancelAnimationFrame ( edge_pan_raf );
				edge_pan_raf = 0;
			}
		}

		function edgePanStep () {
			edge_pan_raf = 0;
			if (!edge_pan_dir || !edge_pan_update || !edge_pan_ev) return ;
			var rect = main.getBoundingClientRect ();
			var over = edge_pan_dir < 0 ? Math.abs (rect.left - edge_pan_ev.clientX) :
				Math.abs (edge_pan_ev.clientX - rect.right);
			var old = main.scrollLeft;
			main.scrollLeft += edge_pan_dir * (over > 10 ? over / 2 : 1);
			clampScroll ();
			if (main.scrollLeft === old) return stopEdgePan ();
			redrawRuler ();
			fireZoom ();
			edge_pan_update ( edge_pan_ev );
			if (edge_pan_dir && !edge_pan_raf)
				edge_pan_raf = w.requestAnimationFrame ( edgePanStep );
		}

		function edgePan ( e, dir, update ) {
			if (!main || GetZoomFactor () <= 1 || !dir) {
				stopEdgePan ();
				return ;
			}
			edge_pan_ev = e;
			edge_pan_dir = dir;
			edge_pan_update = update;
			if (!edge_pan_raf)
				edge_pan_raf = w.requestAnimationFrame ( edgePanStep );
		}

		function edgeDirFromEvent ( e ) {
			var rect = main.getBoundingClientRect ();
			var x = e.clientX - rect.left;
			return x <= 28 ? -1 : (x >= rect.width - 28 ? 1 : 0);
		}

		function edgeDirFromRegion ( time, old_time ) {
			var rect = main.getBoundingClientRect ();
			var rr = region_el.getBoundingClientRect ();
			var dir = time < old_time && rr.left >= rect.left ? -1 :
				(time > old_time && rr.right <= rect.right ? 1 : 0);
			if ((dir < 0 && rr.left - rect.left > 28) ||
				(dir > 0 && rect.right - rr.right > 28))
				dir = 0;
			return dir;
		}

		function canRangeSelect ( e ) {
			if (e.button !== undefined && e.button !== 0) return false;
			if (e.target === main || e.target === lanes || e.target === ruler ||
				e.target === ruler_canvas)
				return true;
			if (e.target.classList && (
				e.target.classList.contains ('pk_mt_tick') ||
				e.target.classList.contains ('pk_mt_timeline')
			))
				return true;
			var cn = clipNodeFrom ( e.target );
			if (cn) return cn.getAttribute ('data-clip') !== selected_clip;
			return !!(e.target.classList && e.target.classList.contains ('pk_mt_lane'));
		}

		function mainDown ( e ) {
			if (e.button === 2 || e.which === 3) return startPanDrag ( e );
			if (useSelectDrag ( e )) return startRangeSelect ( e );		// [修改] 原本一律選取範圍
			return startHandDrag ( e );								// [新增] 手型
		}

		function startPanDrag ( e ) {
			if (!hasClips ()) return ;
			focusMain ();
			e.preventDefault ();
			e.stopPropagation ();
			if (!app.ui.InteractionHandler.checkAndSet ('multitrack-pan')) return false;

			pan_dragged = false;
			var x = e.clientX;
			var y = e.clientY;
			var down = e;
			var moved = false;
			var stop_drag = bindDrag ( e, move, up );
			main.classList.add ('pk_grabbing');
			setActiveDrag ( up );

			function move ( ev ) {
				var dx = x - ev.clientX;
				var dy = y - ev.clientY;
				if (!dx && !dy) return ;
				ev.preventDefault ();
				moved = pan_dragged = true;
				panView ( dx, dy );
				x = ev.clientX;
				y = ev.clientY;
			}

			function up ( ev ) {
				stop_drag ();
				clearActiveDrag ( up );
				main.classList.remove ('pk_grabbing');
				app.ui.InteractionHandler.forceUnset ('multitrack-pan');
				if (!moved && openClipContext ( down )) skip_context = true;
				if (ev) {
					ev.preventDefault ();
					ev.stopPropagation ();
				}
			}
			return false;
		}

		function startRangeSelect ( e, click_cb, force, drag_cb ) {		// [修改] 新增 force（已選取的 clip 也能開始選範圍）、drag_cb（範圍拖完後呼叫）
			if (!hasClips ()) return ;
			if (force ? (e.button !== undefined && e.button !== 0) : !canRangeSelect ( e )) return ;

			focusMain ();
			if (!e._touch) e.preventDefault ();
			e.stopPropagation ();
			if (e.detail === 2) {
				app.fireEvent ('RequestRegionSet');
				return true;
			}

			var seek_on_click = isRulerEvent ( e );
			var track = regionTrack ( e );
			var start = snapTime ( timeFromEvent ( e ), e, null, 1 );
			var down_x = e.clientX;
			var down_y = e.clientY;
			var is_touch = e._touch;
			var active = false;
			var last = start;

			if (track) selected_track = track;

			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( ev ) {
				var dx = ev.clientX - down_x;
				var dy = ev.clientY - down_y;
				if (!active) {
					if (Math.abs ( dx ) + Math.abs ( dy ) < 5) return ;
					if (is_touch && Math.abs ( dy ) > Math.abs ( dx )) {
						up ();
						return ;
					}
					if (!app.ui.InteractionHandler.checkAndSet ('multitrack-region')) {
						up ( ev );
						return ;
					}
					active = true;
					clearSelectedClip ( true );
				}
				ev.preventDefault ();
				last = snapTime ( timeFromEvent ( ev ), ev, null, 1 );
				setRegion ( start, last, false, track );		// [修改] 範圍綁定起點所在的軌道（尺規上拖曳＝null＝全部軌道）
				edgePan ( ev, edgeDirFromEvent ( ev ), move );
			}

			function up ( ev ) {
				stopEdgePan ();
				stop_drag ();
				clearActiveDrag ( up );
				if (active) {
					app.ui.InteractionHandler.forceUnset ('multitrack-region');
					if (ev) last = snapTime ( timeFromEvent ( ev ), ev, null, 1 );
					setRegion ( start, last, true, track );
					if (!region)
						setClickTime ( start, seek_on_click );
					else if (drag_cb) drag_cb ( ev || e );		// [新增]
				}
				else {
					if (!ev) return ;
					if (click_cb) click_cb ( ev );
					else {
						clearSelectedClip ( true );
						clearRegion ();
						setClickTime ( start, seek_on_click );
					}
				}
				render ();
			}
		}

		/* [新增] 手型拖曳（左鍵）：拖曳＝移動畫面；沒有拖動（只是點一下）時，行為和選取模式的點擊相同。
		 * 觸控：空白處交給瀏覽器原生捲動；在 clip 上（touch-action: pan-y）只補橫向移動。 */
		function startHandDrag ( e, click_cb ) {
			if (!hasClips ()) return ;
			if (!canRangeSelect ( e )) return ;

			focusMain ();
			if (!e._touch) e.preventDefault ();
			e.stopPropagation ();
			if (e.detail === 2) {
				app.fireEvent ('RequestRegionSet');
				return true;
			}

			var track = regionTrack ( e );
			var start = snapTime ( timeFromEvent ( e ), e, null, 1 );
			var is_touch = e._touch;
			var manual = !is_touch || !!clipNodeFrom ( e.target );
			var down_x = e.clientX;
			var down_y = e.clientY;
			var last_x = down_x;
			var last_y = down_y;
			var active = false;

			if (track) selected_track = track;

			var stop_drag = bindDrag ( e, move, up );
			setActiveDrag ( up );

			function move ( ev ) {
				if (!active) {
					if (Math.abs ( ev.clientX - down_x ) + Math.abs ( ev.clientY - down_y ) < 5) return ;
					if (!app.ui.InteractionHandler.checkAndSet ('multitrack-pan')) {
						up ( ev );
						return ;
					}
					active = true;
					main.classList.add ('pk_grabbing');
				}
				var dx = last_x - ev.clientX;
				var dy = last_y - ev.clientY;
				last_x = ev.clientX;
				last_y = ev.clientY;
				if (!manual) return ;
				ev.preventDefault ();
				panView ( dx, is_touch ? 0 : dy );
			}

			function up ( ev ) {
				stop_drag ();
				clearActiveDrag ( up );
				if (active) {
					main.classList.remove ('pk_grabbing');
					app.ui.InteractionHandler.forceUnset ('multitrack-pan');
				}
				else {
					if (!ev) return ;
					if (click_cb) click_cb ( ev );
					else {
						clearSelectedClip ( true );
						clearRegion ();
						setClickTime ( start, false );
					}
				}
				render ();
			}
		}

		function setClickTime ( time, seek ) {
			if (seek || !play) setCursorTime ( time );
			else setMarkerTime ( time );
		}

		function setMarkerTime ( time ) {
			marker = clampTime ( time );
			updatePlayhead ();
		}

		function setCursorTime ( time ) {
			marker = clampTime ( time );
			cursor = marker;
			if (play) {
				stopNodes ();
				play = null;
				schedulePlayback ( true );
			}
			else {
				app.fireEvent ('DidAudioProcess', [cursor, null, w.performance.now ()]);
			}
			updatePlayhead ();
			fireZoom ();
		}

		function SeekTo ( progress ) {
			if (!hasClips ()) return ;
			if (progress > 1) return ;
			setCursorTime ( progress * duration () );
		}

		function Skip ( seconds ) {
			if (!hasClips ()) return ;
			setCursorTime ( (play ? playingCursor () : cursor) + seconds );
		}

		function trackHasClip ( id ) {
			for (var i = 0; i < clips.length; ++i)
				if (clips[i].track === id) return true;
			return false;
		}

		function emptyTracks ( first_id ) {
			var list = [];
			var first = findTrack ( first_id );
			if (first && !trackHasClip ( first.id )) list.push ( first );
			for (var i = 0; i < tracks.length; ++i) {
				if (tracks[i] !== first && !trackHasClip ( tracks[i].id ))
					list.push ( tracks[i] );
			}
			return list;
		}

		/* [新增] 這段時間在這一軌上有沒有和既有 clip 重疊 */
		function trackOverlaps ( id, from, len ) {
			for (var i = 0; i < clips.length; ++i) {
				var c = clips[i];
				if (c.track !== id) continue;
				if (from < c.start + clipLen ( c ) - 0.001 && c.start < from + len - 0.001) return true;
			}
			return false;
		}

		/* [修改] 新增參數 avoid：單一檔案若會和目標軌道上的 clip 重疊，就改放到空白軌道，沒有空白軌道就在它下面新增一軌。
		 * 拖放到指定軌道（avoid 不傳）維持原樣，仍可疊在一起做交叉淡化 */
		function addFiles ( file_list, track_id, start, avoid ) {
			if (!file_list || !file_list.length) return ;
			if (LoadSessionFiles ( file_list )) return ;
			var files = [];
			for (var i = 0; i < file_list.length; ++i)
				files.push ( file_list[i] );
			var multi = files.length > 1;
			if (!multi && !findTrack ( track_id )) return ;

			var prev = cloneState ();
			var zoom = captureZoom ();
			var pending = files.length;
			var decoded = multi ? new Array ( files.length ) : null;
			var added = 0;
			var missing_track = false;
			var new_track = false;		// [新增]
			app.fireEvent ('WillDownloadFile');

			files.forEach (function ( file, index ) {
				decodeFile ( file, function ( buffer ) {
					if (multi) {
						decoded[index] = {
							buffer: buffer,
							name: file.name || 'Audio'
						};
						done ();
						return ;
					}
					if (!findTrack ( track_id )) {
						missing_track = true;
						done ();
						return ;
					}
					var dest = track_id;		// [新增] 重疊時改放別軌
					if (avoid && trackOverlaps ( track_id, start + (index * 0.1), buffer.duration )) {
						var free = emptyTracks ()[0];
						if (!free) {
							free = makeTrack ( trackName ( file.name || 'Audio' ) );
							tracks.splice ( trackIndex ( track_id ) + 1, 0, free );
						}
						dest = free.id;
						selected_track = dest;
						new_track = true;
					}
					clips.push ( makeClip (
						dest,
						start + (index * 0.1),
						buffer,
						file.name || 'Audio'
					));
					++added;
					done ();
				}, done);
			});

			function done () {
				if (--pending > 0) return ;
				app.fireEvent ('DidDownloadFile');

				if (multi) {
					var first = null;
					var targets = emptyTracks ( track_id );
					for (var i = 0; i < decoded.length; ++i) {
						if (!decoded[i]) continue ;
						var track = targets[added];
						if (!track) {
							track = makeTrack ( trackName ( decoded[i].name ) );
							tracks.push ( track );
						}
						clips.push ( makeClip ( track.id, start, decoded[i].buffer, decoded[i].name ) );
						if (!first) first = track.id;
						++added;
					}
					if (added) {
						selected_track = first;
						selected_clip = null;
					}
				}

				if (added && (multi || findTrack ( track_id ))) {
					applyZoom ( zoom );
					pushState ( prev, multi ? t('mt.desc.add_tracks') : t('mt.desc.add_clip') );
					queuePlayRefresh ( true );
					render ();
					restoreZoomScroll ( zoom );
					app.fireEvent ('DidUpdateMultitrack');
					OneUp (t('mt.msg.added') + ' ' + added + (multi || new_track ?		// [修改]
						' ' + t(added === 1 ? 'mt.msg.added_track' : 'mt.msg.added_tracks') :
						' ' + t(added === 1 ? 'mt.msg.added_clip' : 'mt.msg.added_clips')));
				}
				else {
					OneUp (missing_track ? t('mt.msg.channel_removed') : t('mt.msg.decode_fail'), 1200);
				}
			}
		}

		function makeClip ( track_id, start, buffer, name ) {
			return {
				id: 'mc' + (clip_uid++),
				track: track_id,
				start: Math.max (0, start || 0),
				in: 0,
				out: buffer.duration,
				fi: 0,
				fo: 0,
				env: null,		// [新增]
				env_off: false,	// [新增]
				name: name || 'Audio',
				buffer: buffer
			};
		}

		function copyClipBuffer ( clip ) {
			var src = clip.buffer;
			var rate = src.sampleRate;
			var from = Math.max (0, (clipIn ( clip ) * rate) >> 0);
			var to = Math.min (src.length, (clipOut ( clip ) * rate) >> 0);
			var len = Math.max (1, to - from);
			var out = audioCtx ().createBuffer (src.numberOfChannels, len, rate);

			for (var i = 0; i < src.numberOfChannels; ++i)
				out.getChannelData (i).set (
					src.getChannelData (i).subarray (from, from + len)
				);

			return out;
		}

		function copySelectedClip () {
			var clip = findClip ( selected_clip );
			if (!clip) return true;

			var part = clipRegionPart ( clip );
			var buffer = copyClipBuffer ( part );
			if (app.engine.SetCopyBuff) app.engine.SetCopyBuff ( buffer );
			clip_copy = part.region ? null : {
				buffer: clip.buffer,
				in: clipIn ( clip ),
				out: clipOut ( clip ),
				fi: clip.fi || 0,
				fo: clip.fo || 0,
				env: cloneEnv ( clip.env ),			// [新增]
				env_off: !!clip.env_off,			// [新增]
				name: clip.name
			};
			app.fireEvent ('DidCopy', buffer);
					OneUp (t('mt.msg.copied'));
			return true;
		}

		function renameSelectedClip () {
			var clip = findClip ( selected_clip );
			if (!clip) return true;

			var name = w.prompt (PKLocale.t('mt.ctx.rename_clip'), clip.name || 'Audio');
			if (name === null) return true;
			name = name.replace (/^\s+|\s+$/g, '');
			if (!name || name === clip.name) return true;

			var prev = cloneState ();
			clip.name = name;
			pushState ( prev, t('mt.desc.rename_clip') );
			render ();
			app.fireEvent ('DidUpdateMultitrack');
			return true;
		}

		function duplicateSelectedClip () {
			var clip = findClip ( selected_clip );
			if (!clip) return true;

			var prev = cloneState ();
			var dup = {
				id: 'mc' + (clip_uid++),
				track: clip.track,
				start: clipEnd ( clip ),
				in: clipIn ( clip ),
				out: clipOut ( clip ),
				fi: clip.fi || 0,
				fo: clip.fo || 0,
				env: cloneEnv ( clip.env ),			// [新增]
				env_off: !!clip.env_off,			// [新增]
				name: clip.name,
				buffer: clip.buffer
			};

			clips.splice (clips.indexOf ( clip ) + 1, 0, dup);
			selected_track = dup.track;
			selected_clip = dup.id;
			pushState ( prev, t('mt.desc.duplicate_clip') );
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidSelectClip', dup);
			app.fireEvent ('DidUpdateMultitrack');
			OneUp (t('mt.msg.duplicated'), 900);
			return true;
		}

		function replaceBufferSegment ( src, from, old_len, rendered ) {
			var len = Math.max (1, src.length - old_len + rendered.length);
			var out = audioCtx ().createBuffer (
				src.numberOfChannels,
				len,
				src.sampleRate
			);

			for (var i = 0; i < src.numberOfChannels; ++i) {
				var src_data = src.getChannelData (i);
				var out_data = out.getChannelData (i);
				var fx_data = rendered.getChannelData (
					Math.min (i, rendered.numberOfChannels - 1)
				);

				out_data.set ( src_data.subarray (0, from) );
				out_data.set ( fx_data, from );
				out_data.set (
					src_data.subarray (from + old_len),
					from + rendered.length
				);
			}
			return out;
		}

		function disconnectFx ( filter ) {
			if (!filter) return ;
			if (filter.length !== undefined) {
				for (var i = 0; i < filter.length; ++i)
					try { filter[i].disconnect (); } catch (e) {}
				return ;
			}
			try { filter.stop && filter.stop (0); } catch (e1) {}
			try { filter.disconnect && filter.disconnect (); } catch (e2) {}
		}

		function setFxPreviewMeter ( filter, on ) {
			var host = app.engine && app.engine.FXPreviewHost;
			if (!host) return ;

			host.MTPreviewFilter = filter || null;
			host.MTPreviewing = !!on;
		}

		function selectedFxClip () {
			var clip = findClip ( selected_clip );
			if (!clip) OneUp (t('mt.msg.select_first'), 1200);
			return clip;
		}

		function clipRegionPart ( clip ) {
			var c = clipIn ( clip );
			var a = c;
			var b = clipOut ( clip );
			var hit = false;
			if (region && (!region.track || region.track === clip.track)) {		// [修改] 綁定單軌的範圍只對那一軌的 clip 生效
				var x = Math.max (a, region.start - clip.start + c);
				var y = Math.min (b, region.end - clip.start + c);
				if (y - x >= 0.005) {
					a = x;
					b = y;
					hit = true;
				}
			}
			return {buffer:clip.buffer, in:a, out:b, region:hit};
		}

		function fxName ( id ) {
			var map = {
				GAIN: 'Gain',
				FadeIn: 'FadeIn',
				FadeOut: 'FadeOut',
				HardLimit: 'HardLimit',
				PARAMEQ: 'ParametricEQ',
				COMPRESSOR: 'Compressor',
				Compressor: 'Compressor',
				Normalize: 'Normalize',
				NormalizeRMS: 'NormalizeRMS',
				NormalizeLUFS: 'NormalizeLUFS',
				DELAY: 'Delay',
				DISTORT: 'Distortion',
				REVERB: 'Reverb',
				Reverse: 'Reverse',
				Invert: 'Invert',
				DCOffset: 'DCOffset',
				HighPass: 'HighPass',
				RATE: 'Rate',
				SPEED: 'Speed'
			};
			return map[id];
		}

		function fxLabel ( name ) {
			return {
				Gain: t('fx.label.gain'),
				FadeIn: t('fx.label.fade_in'),
				FadeOut: t('fx.label.fade_out'),
				HardLimit: t('fx.label.hard_limit'),
				ParametricEQ: t('fx.label.parametric_eq'),
				Compressor: t('fx.label.compressor'),
				Normalize: t('fx.label.normalize'),
				NormalizeRMS: t('fx.label.rms_normalize'),
				NormalizeLUFS: t('fx.label.lufs_normalize'),
				Delay: t('fx.label.delay'),
				Distortion: t('fx.label.distortion'),
				Reverb: t('fx.label.reverb'),
				Reverse: t('fx.label.reverse'),
				Invert: t('fx.label.invert'),
				DCOffset: t('fx.label.dc_offset'),
				HighPass: t('fx.label.high_pass'),
				Rate: t('fx.label.rate'),
				Speed: t('fx.label.speed')
			}[name] || name;
		}

		function fxEventName ( id, preview ) {
			var pref = preview ? 'RequestActionFX_PREVIEW_' : 'RequestActionFX_';
			return id.substr (0, pref.length) === pref ?
				fxName ( id.substr (pref.length) ) :
				null;
		}

		function stopFxPreview ( silent ) {
			if (!fx_preview) return true;
			if (fx_preview.raf) w.cancelAnimationFrame ( fx_preview.raf );
			try { fx_preview.source.stop (0); } catch (e) {}
			try { fx_preview.source.disconnect (); } catch (e2) {}
			try { fx_preview.dry.disconnect (); } catch (e3) {}
			try { fx_preview.wet.disconnect (); } catch (e4) {}
			try { fx_preview.analyser.disconnect (); } catch (e5) {}
			disconnectFx ( fx_preview.filter );
			fx_preview.fx && fx_preview.fx.destroy && fx_preview.fx.destroy ();
			setFxPreviewMeter ( null, false );
			fx_preview = null;
			if (!silent) app.fireEvent ('DidStopPreview');
			return true;
		}

		function setFxPreviewOn ( on ) {
			fx_preview_on = !!on;
			if (fx_preview) {
				fx_preview.dry.gain.value = fx_preview_on ? 0 : 1;
				fx_preview.wet.gain.value = fx_preview_on ? 1 : 0;
				if (fx_preview.fx.preview)
					fx_preview.fx.preview ( fx_preview_on, fx_preview.source );
			}
			return fx_preview_on;
		}

		function tickFxPreview () {
			if (!fx_preview) return ;
			if (!fx_preview.freq)
				fx_preview.freq = new Uint8Array ( fx_preview.analyser.frequencyBinCount );
			fx_preview.analyser.getByteFrequencyData ( fx_preview.freq );
			app.fireEvent ('DidAudioProcess', [-1, null, w.performance.now ()], fx_preview.freq);
			fx_preview.raf = w.requestAnimationFrame ( tickFxPreview );
		}

		function toggleFxPreview ( val ) {
			setFxPreviewOn ( val === undefined ? !fx_preview_on : !!val );
			app.fireEvent ('DidTogglePreview', fx_preview_on);
			return true;
		}

		function analyzeFxLoudness ( done ) {
			var clip = selectedFxClip ();
			var lufs = app._deps && app._deps.lufs;

			if (!clip || !lufs) {
				done && done (null);
				return true;
			}

			var part = clipRegionPart ( clip );
			done && done (lufs.analyze (copyClipBuffer ( part )));
			return true;
		}

		function previewFx ( name, val ) {
			var clip = selectedFxClip ();
			if (!clip) return true;
			if (blockMissing ( clip )) return true;
			var hasSeek = val && val.seek !== undefined;
			var seek = hasSeek ? val.seek / 1 : 0;
			if (!(seek > 0)) seek = 0;
			if (hasSeek) val = val.val;
			if (fx_preview) {
				stopFxPreview ( hasSeek );
				if (!hasSeek) return true;
			}

			var ctx = audioCtx ();
			var part = clipRegionPart ( clip );
			var buffer = copyClipBuffer ( part );
			var source = ctx.createBufferSource ();
			var fx = app.engine.GetFX (
				name,
				name === 'Rate' ? 1 / Math.max (0.001, val) : val
			);
			var wet = ctx.createGain ();
			var dry = ctx.createGain ();
			var analyser = ctx.createAnalyser ();
			var filter = null;

			source.buffer = buffer;
			source.loop = true;
			source._pkSeek = seek;
			analyser.fftSize = 4096;	/* [修改] 1024 → 4096，頻譜低頻解析度提高 4 倍（此分析器只用於頻譜顯示） */
			wet.connect ( analyser );
			dry.connect ( analyser );
			analyser.connect ( ctx.destination );
			source.connect ( dry );
			filter = fx.filter ( ctx, wet, source, buffer.duration, true, seek );
			fx_preview = {
				source: source,
				filter: filter,
				fx: fx,
				ctx: ctx,
				wet: wet,
				dry: dry,
				analyser: analyser
			};
			setFxPreviewMeter ( filter, true );
			setFxPreviewOn ( fx_preview_on );
			source.onended = function () {
				if (fx_preview && fx_preview.source === source)
					stopFxPreview ();
			};
			source.start (0, Math.max (0, Math.min (seek, buffer.duration - 1 / buffer.sampleRate)));
			tickFxPreview ();
			app.fireEvent ('DidStartPreview', seek);
			return true;
		}

		function updateFxPreview ( val ) {
			var host = app.engine && app.engine.FXPreviewHost;
			if (!fx_preview || !fx_preview.fx.update) return true;
			if (host) host.PreviewFilter = fx_preview.filter;
			fx_preview.fx.update.call (
				host || fx_preview.fx,
				fx_preview.filter,
				fx_preview.ctx,
				val,
				fx_preview.source,
				fx_preview.wet
			);
			if (host && host.PreviewFilter !== fx_preview.filter)
				fx_preview.filter = host.PreviewFilter;
			setFxPreviewMeter ( fx_preview.filter, true );
			try { fx_preview.source.connect ( fx_preview.dry ); } catch (e) {}
			setFxPreviewOn ( fx_preview_on );
			return true;
		}

		function applyFx ( name, val ) {
			var clip = selectedFxClip ();
			if (!clip || !app.engine.GetFX) return true;
			if (blockMissing ( clip )) return true;

			stopFxPreview ( true );
			Stop ();

			var prev = cloneState ();
			var src = clip.buffer;
			var rate = src.sampleRate;
			var part = clipRegionPart ( clip );
			var from = Math.max (0, (clipIn ( part ) * rate) >> 0);
			var segment = copyClipBuffer ( part );
			var old_len = segment.length;
			var old_out = clipOut ( clip );
			var new_len = old_len;
			var fx_val = val;
			var Ctx = w.OfflineAudioContext || w.webkitOfflineAudioContext;
			if (name === 'Rate') {
				new_len = Math.max (1, (old_len / Math.max (0.001, val)) >> 0);
				fx_val = new_len / old_len;
			}
			var fx = app.engine.GetFX ( name, fx_val );
			if (name === 'Speed') {
				var fx_dur = fx.duration ?
					fx.duration ( segment.duration ) :
					segment.duration / Math.max (0.001, val);
				new_len = Math.max (1, (fx_dur * rate) >> 0);
			}
			var ctx = new Ctx (segment.numberOfChannels, new_len, rate);
			var source = ctx.createBufferSource ();
			var filter = null;

			source.buffer = segment;
			filter = fx.filter ( ctx, ctx.destination, source, segment.duration );
			source.start (0);

			function done ( rendered ) {
				if (findClip ( clip.id ) !== clip) return ;

				clip.buffer = replaceBufferSegment ( src, from, old_len, rendered );
				clip.out = old_out + ((rendered.length - old_len) / rate);
				disconnectFx ( filter );
				fx.destroy && fx.destroy ();
				try { source.disconnect (); } catch (e) {}
				pushState ( prev, 'Apply ' + fxLabel ( name ) + ' (fx)' );
				queuePlayRefresh ( true );
				render ();
				app.fireEvent ('DidUpdateMultitrack');
				OneUp (name === 'NormalizeLUFS' && val && val.limited ?
					t('mt.msg.applied_lufs') :
					t('mt.msg.applied_fx') + ' ' + fxLabel ( name ));
			}

			var ret = ctx.startRendering ();
			if (ret) ret.then ( done ).catch (function ( e ) {
				console.error('Rendering failed: ' + e);
			});
			else ctx.oncomplete = function ( e ) {
				done ( e.renderedBuffer );
			};
			return true;
		}

		function pasteClip () {
			var meta = clip_copy;
			var buffer = meta ? meta.buffer : app.engine.GetCopyBuff && app.engine.GetCopyBuff ();
			if (!buffer) return true;

			var track = selected_track || (tracks[0] && tracks[0].id);
			if (!track) return true;

			var prev = cloneState ();
			var clip = makeClip ( track, marker, buffer, meta ? meta.name : PKLocale.t('mt.paste_clip') );
			if (meta) {
				clip.in = meta.in;
				clip.out = meta.out;
				clip.fi = meta.fi || 0;
				clip.fo = meta.fo || 0;
				clip.env = cloneEnv ( meta.env );		// [新增]
				clip.env_off = !!meta.env_off;			// [新增]
			}
			clips.push ( clip );
			selected_track = track;
			selected_clip = clip.id;
			clearRegion ();
			setMarkerTime ( clip.start );
			pushState ( prev, t('mt.desc.paste_clip') );
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidSelectClip', clip);
			app.fireEvent ('DidUpdateMultitrack');
			OneUp (t('mt.msg.pasted'), 900);
			return true;
		}

		function makeSilenceBuffer ( seconds ) {
			var ctx = audioCtx ();
			var wv = app.engine && app.engine.wavesurfer;
			var src = wv && wv.backend && wv.backend.buffer;
			var rate = src ? src.sampleRate : ctx.sampleRate;
			var chans = src ? src.numberOfChannels : 1;

			return ctx.createBuffer (
				chans,
				Math.max (1, (seconds * rate) >> 0),
				rate
			);
		}

		function contentDuration () {
			var dur = 0;
			for (var i = 0; i < clips.length; ++i)
				dur = Math.max (dur, clips[i].start + clipLen ( clips[i] ));
			return dur;
		}

		function mixSample ( buffer, channel, time ) {
			var data = buffer.getChannelData ( Math.min (channel, buffer.numberOfChannels - 1) );
			var pos = time * buffer.sampleRate;
			var idx = pos >> 0;
			var frac = pos - idx;
			var a = data[idx] || 0;
			var b = data[idx + 1] || a;
			return a + ((b - a) * frac);
		}

		function clipTimelineStart ( clip, offset ) {
			return clip.start + offset - clipIn ( clip );
		}

		function applyClipEnvelope ( param, clip, base, when, offset, play_len ) {
			var start = clipTimelineStart ( clip, offset );
			var end = start + play_len;
			var points = [{t: start, v: base * clipGainAt (clip, start)}];

			function addPoint ( t ) {
				if (t > start && t < end)
					points.push ({t: t, v: base * clipGainAt (clip, t)});
			}

			function addSteps ( from, to ) {
				if (to <= from) return ;
				var steps = Math.max (4, Math.min (24, ((to - from) / 0.03) >> 0));
				for (var j = 0; j <= steps; ++j)
					addPoint (from + ((to - from) * j / steps));
			}

			param.cancelScheduledValues ( when );
			if (clip.fi) addSteps (start, Math.min (end, clip.start + clip.fi));
			if (clip.fo) addSteps (Math.max (start, clipEnd ( clip ) - clip.fo), end);

			for (var i = 0; i < clips.length; ++i) {
				var other = clips[i];
				if (other === clip || !activeXfade (clip, other)) continue;

				var ov = overlapOf (clip, other);
				if (!ov) continue;

				var from = Math.max (start, ov[0]);
				var to = Math.min (end, ov[1]);
				if (to <= from) continue;

				addSteps (from, to);
			}
			/* [新增] 片段波封：每個控制點都是一個折點，點之間用線性漸變（和 envelope.js 的 at() 完全一致） */
			if (clipEnvOn ( clip ))
				for (var ei = 0; ei < clip.env.length; ++ei)
					addPoint ( envTl ( clip, clip.env[ei].time ) );

			points.push ({t: end, v: base * clipGainAt (clip, end)});

			points.sort (function ( a, b ) {
				return a.t - b.t;
			});

			param.setValueAtTime ( points[0].v, when );
			for (i = 1; i < points.length; ++i) {
				if (points[i].t <= points[i - 1].t + 0.0001) continue;
				param.linearRampToValueAtTime (
					points[i].v,
					when + (points[i].t - start)
				);
			}
		}

		// 回傳每條音軌在 [time - span, time] 內的峰值 dB（含音軌音量、聲像、片段包絡）
		function meterAt ( time, span ) {
			span = span || 0;
			var solo = hasSolo ();
			var vals = {};
			for (var i = 0; i < clips.length; ++i) {
				var clip = clips[i];
				var tr = findTrack ( clip.track );
				var gain = trackGain ( tr, solo );
				var cend = clipEnd ( clip );
				if (!tr || gain <= 0 || time < clip.start || time - span > cend)
					continue;

				var t1 = Math.min ( time, cend );
				var t0 = Math.max ( time - span, clip.start );
				if (t0 > t1) t0 = t1;

				var buf = clip.buffer;
				var rate = buf.sampleRate;
				var s0 = ((clipIn ( clip ) + t0 - clip.start) * rate) >> 0;
				var n = Math.max (1, ((t1 - t0) * rate) >> 0);
				var step = Math.max (1, (n / 1024) >> 0);
				var dl = buf.getChannelData ( 0 );
				var dr = buf.numberOfChannels > 1 ? buf.getChannelData ( 1 ) : dl;
				var pl = 0;
				var pr = 0;
				for (var j = 0; j <= n; j += step) {
					var a = dl[s0 + j];
					var c = dr[s0 + j];
					if (a < 0) a = -a;
					if (c < 0) c = -c;
					if (a > pl) pl = a;
					if (c > pr) pr = c;
				}

				var pan = tr.pan || 0;
				var gl = gain * (pan > 0 ? 1 - pan : 1);
				var gr = gain * (pan < 0 ? 1 + pan : 1);
				var env = clipGainAt ( clip, time );
				var peak = Math.max ( pl * gl, pr * gr ) * env;

				vals[tr.id] = Math.max (vals[tr.id] || 0, peak);
			}

			for (var k in vals)
				vals[k] = vals[k] > 0.00001 ?
					20 * Math.log (vals[k]) / Math.LN10 :
					-100;
			return vals;
		}

		function Mixdown ( selection, only_track ) {		// [修改] 新增 only_track：只混這一軌
			if (!clips.length) return null;

			var ctx = audioCtx ();
			var rate = clips[0].buffer.sampleRate || ctx.sampleRate;
			var from = 0;
			var to = contentDuration ();
			if (selection) {
				from = Math.max (0, selection[0] || 0);
				to = Math.max (from, selection[1] || 0);
			}
			if (to <= from) return null;

			var out = ctx.createBuffer (2, Math.max (1, ((to - from) * rate) >> 0), rate);
			var left = out.getChannelData (0);
			var right = out.getChannelData (1);
			var solo = hasSolo ();

			for (var i = 0; i < clips.length; ++i) {
				var clip = clips[i];
				var tr = findTrack ( clip.track );
				var gain = trackGain ( tr, solo );
				var start = Math.max (from, clip.start);
				var end = Math.min (to, clip.start + clipLen ( clip ));
				if (!tr || gain <= 0 || end <= start) continue;
				if (only_track && clip.track !== only_track) continue;		// [新增]

				var off = ((start - from) * rate) >> 0;
				var len = Math.min (left.length - off, ((end - start) * rate) >> 0);
				var src = clipIn ( clip ) + start - clip.start;
				var pan = tr.pan || 0;
				var gl = gain * (pan > 0 ? 1 - pan : 1);
				var gr = gain * (pan < 0 ? 1 + pan : 1);

				for (var j = 0; j < len; ++j) {
					var t = src + (j / rate);
					var env = clipGainAt ( clip, start + (j / rate) ) * master_vol;
					left[off + j] += mixSample ( clip.buffer, 0, t ) * gl * env;
					right[off + j] += mixSample (
						clip.buffer,
						clip.buffer.numberOfChannels > 1 ? 1 : 0,
						t
					) * gr * env;
				}
			}
			return out;
		}

		function MixdownAsync ( selection, done ) {
			if (!clips.length) return done ( null );
			/* [新增] 有缺檔的片段：匯出時那一段是靜音，明確提醒（不阻擋） */
			if (GetMissing ().length) OneUp (tL ('mt.msg.missing_mix', '注意：有片段的素材還沒連結，匯出時那些片段是靜音', 'Note: some clips are not linked yet and will be silent in the export'), 3200);

			var Ctx = w.OfflineAudioContext || w.webkitOfflineAudioContext;
			if (!Ctx) {
				w.setTimeout (function () {
					done ( Mixdown ( selection ) );
				}, 20);
				return ;
			}

			var ctx = audioCtx ();
			var rate = clips[0].buffer.sampleRate || ctx.sampleRate;
			var from = 0;
			var to = contentDuration ();
			if (selection) {
				from = Math.max (0, selection[0] || 0);
				to = Math.max (from, selection[1] || 0);
			}
			if (to <= from) return done ( null );

			var render_ctx = new Ctx (2, Math.max (1, ((to - from) * rate) >> 0), rate);
			var master = render_ctx.createGain ();
			var solo = hasSolo ();
			var called = false;

			function finish ( buffer ) {
				if (called) return ;
				called = true;
				done ( buffer );
			}

			master.gain.value = master_vol;
			master.connect ( render_ctx.destination );

			for (var i = 0; i < clips.length; ++i) {
				var clip = clips[i];
				var tr = findTrack ( clip.track );
				var gain = trackGain ( tr, solo );
				var start = Math.max (from, clip.start);
				var end = Math.min (to, clip.start + clipLen ( clip ));
				if (!tr || gain <= 0 || end <= start) continue;

				var source = render_ctx.createBufferSource ();
				var track_gain = render_ctx.createGain ();
				var env = render_ctx.createGain ();
				var pan = render_ctx.createStereoPanner ? render_ctx.createStereoPanner () : null;
				var when = start - from;
				var offset = clipIn ( clip ) + start - clip.start;
				var play_len = end - start;

				source.buffer = clip.buffer;
				track_gain.gain.value = gain;
				if (pan) {
					pan.pan.value = tr.pan || 0;
					source.connect ( pan );
					pan.connect ( env );
				}
				else {
					source.connect ( env );
				}
				env.connect ( track_gain );
				track_gain.connect ( master );
				applyClipEnvelope ( env.gain, clip, 1, when, offset, play_len );
				source.start ( when, offset, play_len );
			}

			render_ctx.oncomplete = function ( e ) {
				finish ( e.renderedBuffer );
			};

			var ret = render_ctx.startRendering ();
			if (ret && ret.then) {
				ret.then ( finish ).catch (function () {
					finish ( Mixdown ( selection ) );
				});
			}
		}

		function GetTempoBuffer ( selection_only ) {
			var clip = findClip ( selected_clip );
			if (selection_only) {
				if (!region) return null;
				if (clip) {
					var part = clipRegionPart ( clip );
					if (part.region) return copyClipBuffer ( part );
				}
				return Mixdown ([ region.start, region.end ], region.track || null);		// [修改]
			}

			if (clip && blockMissing ( clip )) return null;
			if (clip) return copyClipBuffer ({
				buffer: clip.buffer,
				in: clipIn ( clip ),
				out: clipOut ( clip )
			});

			OneUp (t('mt.msg.select_first'), 1200);
			return null;
		}

		function GetFxBuffer () {
			var clip = findClip ( selected_clip );
			if (clip && blockMissing ( clip )) return null;
			return clip ? copyClipBuffer ( clipRegionPart ( clip ) ) : null;
		}

		function addSilence ( offset, seconds ) {
			var track = selected_track || (tracks[0] && tracks[0].id);
			if (!track) return true;
			if (!seconds || seconds < 0) seconds = 1;
			if (offset === undefined) offset = marker;

			if (rec) Pause ();
			var prev = cloneState ();
			var clip = makeClip (
				track,
				offset,
				makeSilenceBuffer ( seconds ),
				'Silence'
			);

			clips.push ( clip );
			selected_track = track;
			selected_clip = clip.id;
			clearRegion ();
			setMarkerTime ( clip.start );
			pushState ( prev, t('mt.desc.silence') );
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidUpdateMultitrack');
			app.fireEvent ('DidSelectClip', clip);
			OneUp (t('mt.msg.inserted_silence'));
			return true;
		}

		function addURL ( url, name ) {
			fetchBlob ( url, function ( blob ) {
				blob.name = fileName ( url, name );
				addFiles ( [ blob ], selected_track || (tracks[0] && tracks[0].id), marker, true );		// [修改] 加 true
			}, function () {
				OneUp (t('mt.msg.load_audio_fail'), 1200);
			});
		}

		function loadMultiSample () {
			if (sample_loading) return ;
			sample_loading = true;
			var prev = cloneState ();
			var zoom = captureZoom ();
			var pending = multi_sample_files.length;
			var items = new Array ( pending );
			var completed = new Array ( pending );
			var replace = !clips.length;
			var canceled = false;
			var abort = w.AbortController ? new w.AbortController () : null;

			app.listenFor ('RequestCancelModal', cancelMultiSample);
			app.fireEvent ('WillDownloadFile');

			for (var i = 0; i < multi_sample_files.length; ++i)
				loadMultiSampleFile ( i, sampleInfo ( multi_sample_files[i] ), 0 );

			function loadMultiSampleFile ( index, info, retry ) {
				if (canceled) return ;
				var url = 'mp3/multi/' + info.f;
				var cached = sample_cache[info.f];

				if (cached) {
					items[index] = {
						buffer: cached,
						name: fileName ( url ),
						vol: info.v,
						pan: info.p,
						clips: info.c
					};
					finishMultiSampleFile ( index );
					return ;
				}

				var settled = false;
				fetchArrayBuffer ( url, function ( arr ) {
					if (canceled) return ;
					decodeMp3Buffer ( arr, function ( buffer ) {
						if (canceled || settled) return ;
						settled = true;
						sample_cache[info.f] = buffer;
						items[index] = {
							buffer: buffer,
							name: fileName ( url ),
							vol: info.v,
							pan: info.p,
							clips: info.c
						};
						finishMultiSampleFile ( index );
					}, fail);
				}, fail, abort && abort.signal);

				function fail () {
					if (canceled || settled) return ;
					settled = true;
					if (retry < 2) loadMultiSampleFile ( index, info, retry + 1 );
					else finishMultiSampleFile ( index );
				}
			}

			function finishMultiSampleFile ( index ) {
				if (canceled || completed[index]) return ;
				completed[index] = true;
				done ();
			}

			function cancelMultiSample () {
				if (canceled) return ;
				canceled = true;
				if (abort) abort.abort ();
				finishMultiSampleLoad ();
				OneUp (t('mt.msg.canceled'), 1350);
			}

			function finishMultiSampleLoad () {
				sample_loading = false;
				app.fireEvent ('DidDownloadFile');
				app.stopListeningForName ('RequestCancelModal');
			}

			function done () {
				if (--pending > 0) return ;
				finishMultiSampleLoad ();
				addMultiSampleBuffers ( prev, items, replace, zoom );
			}
		}

		function addMultiSampleBuffers ( prev, items, replace, zoom ) {
			var first = null;
			var added = 0;
			for (var n = 0; n < multi_sample_files.length; ++n) {
				if (items[n]) continue ;
				OneUp (t('mt.msg.load_samples_fail'), 1400);
				return ;
			}

			if (replace) {
				tracks = [];
				selected_track = null;
			}

			for (var i = 0; i < items.length; ++i) {
				if (!items[i]) continue ;

				var track = makeTrack ( trackName ( items[i].name ) );
				if (items[i].vol !== undefined) track.vol = items[i].vol;
				if (items[i].pan !== undefined) track.pan = items[i].pan;
				var parts = items[i].clips || [[0,0]];
				var last = null;

				tracks.push ( track );
				for (var j = 0; j < parts.length; ++j) {
					var p = parts[j];
					var clip = makeClip ( track.id, p[0], items[i].buffer, items[i].name );
					clip.in = Math.min (clip.buffer.duration, p[1] || 0);
					if (p[2] !== undefined) clip.out = Math.min (clip.buffer.duration, p[2]);
					if (p[3]) clip.fi = p[3];
					if (p[4]) clip.fo = p[4];
					clampClipFades ( clip );
					if (clip.out > clip.in) {
						clips.push ( clip );
						if (p[5] && last) xfades[pairKey (last, clip)] = 1;
						last = clip;
					}
				}
				if (!first) first = track.id;
				++added;
			}

			if (!added) {
				OneUp (t('mt.msg.load_audio_fail'), 1200);
				return ;
			}

			selected_track = first;
			selected_clip = null;
			clearRegion ();
			setCursorTime ( 0 );
			setBeatBpm ( 136 );
			applyZoom ( zoom );
			pushState ( prev, t('mt.desc.load_sample') );
			queuePlayRefresh ( true );
			render ();
			restoreZoomScroll ( zoom );
			if (replace && app.mrk) app.mrk.loadMt ([
				{id:'m1', time:28.274, name:PKLocale.t('mt.marker_here'), color:'#9dff6a'}
			], false);
			app.fireEvent ('DidUpdateMultitrack');
			OneUp (added + ' ' + t('mt.msg.added_samples'));
		}

		function fetchBlob ( url, ok, bad ) {
			fetch ( url ).then (function ( res ) {
				if (!res.ok) throw 1;
				return res.blob ();
			}).then ( ok ).catch ( bad );
		}

		function fetchArrayBuffer ( url, ok, bad, signal ) {
			fetch ( url, signal ? {signal:signal} : undefined ).then (function ( res ) {
				if (!res.ok) throw 1;
				return res.arrayBuffer ();
			}).then ( ok ).catch ( bad );
		}

		function fileName ( url, name ) {
			return name || ((url.split ('/').pop () || '').split ('?')[0]) || 'Audio';
		}

		function trackName ( name ) {
			return name.replace (/\.[^\.]+$/, '').replace (/[-_]+/g, ' ');
		}

		function sampleInfo ( sample ) {
			if (typeof sample === 'string') return {f:sample};
			if (sample.f !== undefined) return sample;
			return {
				f: sample.file,
				v: sample.vol === undefined ? sample.volume : sample.vol,
				p: sample.pan
			};
		}

		function decodeFile ( file, ok, bad ) {
			var reader = new FileReader ();
			reader.onerror = bad;
			reader.onload = function () {
				decodeArrayBuffer ( reader.result, ok, bad );
			};
			reader.readAsArrayBuffer ( file );
		}

		/* [新增] 解碼成功後把「原始檔位元組」登記到這個緩衝（amss-format.js 的 audioSrc），存專案時就不必存解碼後的取樣 */
		function noteSrc ( buffer, bytes ) {
			try { PKAE._deps.audioSrc && bytes && PKAE._deps.audioSrc.set ( buffer, { bytes: bytes, kind: 1 }); } catch (e) {}
		}

		function decodeMp3Buffer ( arr, ok, bad ) {
			var called = false;
			var keep = null;
			try { keep = arr.slice (0); } catch (e) {}		// decodeAudioData 會把傳入的 ArrayBuffer 清空，先留一份
			var done = function ( buffer ) {
				if (called) return ;
				called = true;
				noteSrc ( buffer, keep );
				ok ( buffer );
			};
			var fail = function () {
				if (called) return ;
				called = true;
				bad && bad ();
			};
			var ret = audioCtx ().decodeAudioData ( arr, done, fail );
			if (ret && ret.then) ret.then ( done ).catch ( fail );
		}

		function decodeArrayBuffer ( arr, ok, bad ) {
			var ctx = audioCtx ();
			var called = false;
			var done = function ( buffer ) {
				if (called) return ;
				called = true;
				ok ( buffer );
			};
			var fail = function () {
				if (called) return ;
				called = true;
				bad && bad ();
			};
			var tryAiff = function () {
				if (called) return ;
				try {
					var buffer = decodeAiff ( arr, ctx );
					if (buffer) done ( buffer );
					else fail ();
				}
				catch (e) {
					fail ();
				}
			};

			var native_ok = function ( buffer ) {		// 瀏覽器原生解碼成功（AIFF 是自己解的，不登記）
				if (!called) noteSrc ( buffer, arr );
				done ( buffer );
			};
			var ret = ctx.decodeAudioData ( arr.slice (0), native_ok, tryAiff );
			if (ret && ret.then) ret.then (native_ok).catch (tryAiff);
		}

		function strAt ( data, off, len ) {
			var str = '';
			for (var i = 0; i < len; ++i)
				str += String.fromCharCode ( data.getUint8 ( off + i ) );
			return str;
		}

		function readAiffRate ( data, off ) {
			var sign = data.getUint8 ( off ) & 0x80 ? -1 : 1;
			var exp = ((data.getUint8 ( off ) & 0x7F) << 8) | data.getUint8 ( off + 1 );
			var hi = data.getUint32 ( off + 2, false );
			var lo = data.getUint32 ( off + 6, false );
			if (!exp && !hi && !lo) return 0;
			return sign * (
				hi * Math.pow (2, exp - 16383 - 31) +
				lo * Math.pow (2, exp - 16383 - 63)
			);
		}

		function readAiffSample ( data, off, bits, little ) {
			var val = 0;
			if (bits === 8) return data.getInt8 ( off ) / 128;
			if (bits === 16) return data.getInt16 ( off, little ) / 32768;
			if (bits === 24) {
				if (little)
					val = data.getUint8 ( off ) |
						(data.getUint8 ( off + 1 ) << 8) |
						(data.getUint8 ( off + 2 ) << 16);
				else
					val = (data.getUint8 ( off ) << 16) |
						(data.getUint8 ( off + 1 ) << 8) |
						data.getUint8 ( off + 2 );
				if (val & 0x800000) val |= 0xFF000000;
				return val / 8388608;
			}
			if (bits === 32) return data.getInt32 ( off, little ) / 2147483648;
			return 0;
		}

		function decodeAiff ( arr, ctx ) {
			var data = new DataView ( arr );
			var len = data.byteLength;
			if (len < 54 || strAt ( data, 0, 4 ) !== 'FORM') return null;

			var kind = strAt ( data, 8, 4 );
			if (kind !== 'AIFF' && kind !== 'AIFC') return null;

			var channels = 0;
			var frames = 0;
			var bits = 0;
			var rate = 0;
			var sound = 0;
			var sound_len = 0;
			var little = false;
			var compression = kind === 'AIFF' ? 'NONE' : '';
			var off = 12;

			while (off + 8 <= len) {
				var id = strAt ( data, off, 4 );
				var size = data.getUint32 ( off + 4, false );
				var start = off + 8;
				var end = Math.min ( start + size, len );

				if (id === 'COMM' && size >= 18) {
					channels = data.getUint16 ( start, false );
					frames = data.getUint32 ( start + 2, false );
					bits = data.getUint16 ( start + 6, false );
					rate = readAiffRate ( data, start + 8 );
					if (kind === 'AIFC' && size >= 22)
						compression = strAt ( data, start + 18, 4 );
				}
				else if (id === 'SSND' && size >= 8) {
					sound = start + 8 + data.getUint32 ( start, false );
					sound_len = Math.max (0, end - sound);
				}

				off = end + (size & 1);
			}

			if (compression === 'sowt') little = true;
			else if (compression !== 'NONE') return null;

			var bytes = (bits + 7) >> 3;
			var frame_size = bytes * channels;
			if (!channels || !frames || !bytes || !frame_size || !sound_len) return null;
			if (bits !== 8 && bits !== 16 && bits !== 24 && bits !== 32) return null;

			frames = Math.min ( frames, (sound_len / frame_size) >> 0 );
			rate = Math.round ( rate ) || ctx.sampleRate;

			var out = ctx.createBuffer ( channels, frames, rate );
			for (var i = 0; i < frames; ++i) {
				var pos = sound + i * frame_size;
				for (var ch = 0; ch < channels; ++ch)
					out.getChannelData ( ch )[i] =
						readAiffSample ( data, pos + ch * bytes, bits, little );
			}

			return out;
		}

		function loadClip ( clip ) {
			if (blockMissing ( clip )) return ;		// [新增] 缺檔的片段不能開到單軌編輯
			var buffer = clip.buffer;
			var wv = app.engine.wavesurfer;
			var clip_id = clip.id;

			if (wv.backend.buffer !== buffer && app.engine.PreserveCurrentForUndo)
				app.engine.PreserveCurrentForUndo ('Open Clip', function ( undo ) {
					editing_clip = undo ? null : clip_id;
				});

			Stop ();
			var was_open = opening_single;	// [修改] 載入片段自己的 Toggle(false) 不要再觸發自動載入
			opening_single = true;
			try { Toggle ( false ); } finally { opening_single = was_open; }
			editing_clip = clip_id;
			scheduleAutoSave ();	// [新增] 讓「正在編輯哪個片段」也被存進自動儲存
			updateToggleLabel ();
			app.engine.is_ready = true;
			wv.loadDecodedBuffer ( buffer );

			if (buffer.numberOfChannels === 1) {
				wv.backend.SetNumberOfChannels (1);
				wv.ActiveChannels = [1];
				wv.SelectedChannelsLen = 1;
				app.el.classList.add ('pk_mono');
			}
			else {
				wv.backend.SetNumberOfChannels (2);
				wv.ActiveChannels = [1, 1];
				wv.SelectedChannelsLen = 2;
				app.el.classList.remove ('pk_mono');
			}

			wv.drawer.params.ActiveChannels = wv.ActiveChannels;
			wv.getWaveEl().style.opacity = '1';
			app.fireEvent ('DidLoadFile');
			app.fireEvent ('DidUpdateLen', wv.getDuration ());
			envToSingle ( clip );		// [新增] DidLoadFile 會清掉控制點，所以在它之後把片段的波封帶進單軌
			app.fireEvent ('RequestSeekTo', 0);
			app.fireEvent ('RequestResize');
			wv.drawBuffer ();

			var dirty = d.getElementsByClassName ('pk_ed_empty');
			if (dirty.length) dirty[0].parentNode.removeChild (dirty[0]);
			OneUp (t('mt.msg.loaded_editor'), 1000);
		}

		function syncEditingClip () {
			if (!editing_clip || on) return ;
			var clip = findClip ( editing_clip );
			var buffer = app.engine &&
				app.engine.wavesurfer &&
				app.engine.wavesurfer.backend &&
				app.engine.wavesurfer.backend.buffer;

			if (!clip || !buffer) return ;
			clip.buffer = buffer;
			scheduleAutoSave ();
			if (clipOut ( clip ) > buffer.duration) clip.out = buffer.duration;
			if (clipIn ( clip ) > clipOut ( clip ) - 0.05)
				clip.in = Math.max (0, clipOut ( clip ) - 0.05);
			clampClipFades ( clip );
		}

		function Play ( x ) {
			if (rec) {
				RecordStop (function ( clip ) {
					if (clip) {
						setCursorTime ( clip.start );
						withAudio (function ( ctx ) {
							schedulePlayback ( false, ctx );
						});
					}
				});
				return ;
			}
			if (!clips.length) return ;
			if (play && !x) {
				Stop ();
				return ;
			}
			if (play) {
				cursor = playingCursor ();
				stopNodes ();
				play = null;
			}
			if (region && cursor >= region.end)
				setCursorTime ( region.start );

			withAudio (function ( ctx ) {
				schedulePlayback ( false, ctx );
			});
		}

		function schedulePlayback ( silent, ctx ) {
			ctx = ctx || audioCtx ();
			var start_ctx = ctx.currentTime;
			var solo = hasSolo ();
			var nodes = [];
			var dur = region ? region.end : duration ();
			var analyser = ctx.createAnalyser ();
			var splitter = ctx.createChannelSplitter (2);
			var merger = ctx.createChannelMerger (2);
			var meter_l = ctx.createAnalyser ();
			var meter_r = ctx.createAnalyser ();
			var master = ctx.createGain ();
			analyser.fftSize = logFrequencies () ? 4096 : 256;	/* [修改] 1024 → 4096 */
			meter_l.fftSize = meter_r.fftSize = 2048;
			master.gain.value = master_vol;
			master.connect ( analyser );
			analyser.connect ( splitter );
			splitter.connect ( meter_l, 0 );
			splitter.connect ( meter_r, 1 );
			meter_l.connect ( merger, 0, 0 );
			meter_r.connect ( merger, 0, 1 );
			merger.connect ( ctx.destination );

			for (var i = 0; i < clips.length; ++i) {
				var clip = clips[i];
				var tr = findTrack ( clip.track );
				var clip_len = clipLen ( clip );
				var clip_end = clip.start + clip_len;
				if (!tr || clip_end <= cursor) continue;
				if (region && clip.start >= region.end) continue;

				var source = ctx.createBufferSource ();
				var gain = ctx.createGain ();
				var env = ctx.createGain ();
				var pan = ctx.createStereoPanner ? ctx.createStereoPanner () : null;
				var when = start_ctx + Math.max (0, clip.start - cursor);
				var offset = clipIn ( clip ) + Math.max (0, cursor - clip.start);
				var play_len = Math.max (0.01, clipOut ( clip ) - offset);
				if (region)
					play_len = Math.min ( play_len, Math.max (0.01, region.end - Math.max (cursor, clip.start)) );

				source.buffer = clip.buffer;
				gain.gain.value = trackGain ( tr, solo );
				if (pan) {
					pan.pan.value = tr.pan;
					source.connect ( pan );
					pan.connect ( env );
				}
				else {
					source.connect ( env );
				}
				env.connect ( gain );
				gain.connect ( master );
				applyClipEnvelope ( env.gain, clip, 1, when, offset, play_len );
				source.start ( when, offset, play_len );
				nodes.push ({src: source, gain: gain, env: env, pan: pan, track: tr.id, clip: clip});
			}

			ResetClips ();
			play = {
				ctx: ctx,
				start: start_ctx,
				cursor: cursor,
				nodes: nodes,
				dur: dur,
				analyser: analyser,
				splitter: splitter,
				merger: merger,
				meter_l: meter_l,
				meter_r: meter_r,
				master: master,
				meter: [new Float32Array (2048), new Float32Array (2048)],
				freq: null
			};

			/* 即時響度：旁路的 ScriptProcessor 取得「連續、左右對齊」的立體聲樣本，
			 * 經零增益接到輸出才會被瀏覽器驅動；不在聲音路徑上，所以不增加延遲。 */
			var lm = liveMeter ( ctx.sampleRate );
			if (lm && !silent) lm.reset ();
			if (lm && ctx.createScriptProcessor) {
				var sp = ctx.createScriptProcessor ( 2048, 2, 2 );
				var sink = ctx.createGain ();
				sink.gain.value = 0;
				sp.onaudioprocess = function ( ev ) {
					var inp = ev.inputBuffer;
					var l = inp.getChannelData ( 0 );
					lm.push ( l, inp.numberOfChannels > 1 ? inp.getChannelData ( 1 ) : null, 0, l.length, true );
				};
				master.connect ( sp );
				sp.connect ( sink );
				sink.connect ( ctx.destination );
				play.sp = sp;
				play.sink = sink;
			}
			if (!silent) app.fireEvent ('DidPlay');
			tick ();
		}

		function playingCursor () {
			return play ? play.cursor + (play.ctx.currentTime - play.start) : cursor;
		}

		function refreshPlayNow () {
			if (!play) return ;
			if (play_sync) {
				w.clearTimeout ( play_sync );
				play_sync = 0;
			}

			cursor = playingCursor ();
			stopNodes ();
			play = null;
			if (clips.length) {
				schedulePlayback ( true );
			}
			else {
				app.fireEvent ('DidAudioProcess', [cursor, null, w.performance.now ()]);
				app.fireEvent ('DidStopPlay');
				updatePlayhead ();
				fireZoom ();
			}
		}

		function queuePlayRefresh ( force ) {
			if (!play) return ;
			if (force) {
				refreshPlayNow ();
				return ;
			}
			if (play_sync) return ;

			play_sync = w.setTimeout (function () {
				play_sync = 0;
				refreshPlayNow ();
			}, 1000);
		}

		function tick () {
			if (!play) return ;
			cursor = playingCursor ();
			if (region && region.loop && cursor >= region.end) {
				setCursorTime ( region.start );
				return ;
			}
			if (cursor >= play.dur) {
				Stop ();
				return ;
			}
			play.meter_l.getFloatTimeDomainData ( play.meter[0] );
			play.meter_r.getFloatTimeDomainData ( play.meter[1] );
			var loudness = [meterDb (play.meter[0], 512), meterDb (play.meter[1], 512)];
			var db = Math.max (loudness[0], loudness[1]);
			var stamp = w.performance.now ();
			var freq = null;
			if (logFrequencies ()) {
				if (play.analyser.fftSize !== 4096) {	/* [修改] 1024 → 4096 */
					play.analyser.fftSize = 4096;
					play.freq = null;
				}
				if (!play.freq)
					play.freq = new Uint8Array ( play.analyser.frequencyBinCount );
				play.analyser.getByteFrequencyData ( play.freq );
				freq = play.freq;
			}
			else if (play.freq) {
				play.freq = null;
				play.analyser.fftSize = 256;
			}
				app.fireEvent ('DidAudioProcess', [cursor, loudness, stamp], freq);
			var span = level_last ? Math.max (0.008, Math.min (0.06, (stamp - level_last) / 1000)) : 0.016;
			updateMixerMeters ( meterAt ( cursor, span ), db, loudness );
			followPlayback ();
			updatePlayhead ();
			raf = w.requestAnimationFrame ( tick );
		}

		function followPlayback () {
			var ws = app.engine && app.engine.wavesurfer;
			if (!main || GetZoomFactor () <= 1 || active_drag ||
				(ws && (!ws.FollowCursor || ws.Interacting)) ||
				(app.ui.InteractionHandler && app.ui.InteractionHandler.on))
				return ;
			var width = main.clientWidth;
			var max = totalPixels ();
			var half = width >> 1;
			var real = cursor * px_per_sec;
			var target = real - half;
			var left_middle = (main.scrollLeft + half) >> 0;
			var max_left = Math.max (0, max - width);

			if (left_middle > real || real > left_middle + half) return ;
			if (left_middle + half > real && left_middle + half < max) {
				var pos = ((real - main.scrollLeft) / width * 100) >> 0;
				if (pos > 99) {
					var x = target - left_middle + half;
					target -= Math.max (0, x - 2 * GetZoomFactor ());
				}
				else target = Math.max (0, Math.min (max_left, target));
			}
			else target = Math.max (0, Math.min (max_left, target));

			target = target >> 0;
			if (target === main.scrollLeft) return ;
			main.scrollLeft = target;
			redrawRuler ();
			fireZoom ();
		}

		function Pause () {
			++wake_id;
			if (rec) {
				RecordStop ();
				return ;
			}
			if (!play) return ;
			cursor = playingCursor ();
			stopNodes ();
			play = null;
			app.fireEvent ('DidAudioProcess', [cursor, null, w.performance.now ()]);
			app.fireEvent ('DidStopPlay');
			levelIdle ();
			updatePlayhead ();
			fireZoom ();
		}

		function Stop () {
			++wake_id;
			if (rec) {
				RecordStop ();
				return ;
			}
			if (play) {
				stopNodes ();
				play = null;
			}
			if (region) marker = region.start;
			cursor = marker;
			app.fireEvent ('DidAudioProcess', [cursor, null, w.performance.now ()]);
			app.fireEvent ('DidStopPlay');
			updateMixerMeters ( null );
			updatePlayhead ();
			fireZoom ();
		}

		function stopNodes () {
			if (raf) {
				w.cancelAnimationFrame ( raf );
				raf = 0;
			}
			if (play_sync) {
				w.clearTimeout ( play_sync );
				play_sync = 0;
			}
			if (!play) return ;
			for (var i = 0; i < play.nodes.length; ++i) {
				try { play.nodes[i].src.stop (0); } catch (e) {}
				try { play.nodes[i].src.disconnect (); } catch (e2) {}
				try { play.nodes[i].gain.disconnect (); } catch (e3) {}
				try { play.nodes[i].env.disconnect (); } catch (e4) {}
				if (play.nodes[i].pan) {
					try { play.nodes[i].pan.disconnect (); } catch (e5) {}
				}
			}
			if (play.sp) {
				play.sp.onaudioprocess = null;
				try { play.sp.disconnect (); } catch (e12) {}
				try { play.sink.disconnect (); } catch (e13) {}
			}
			if (play.master) {
				try { play.master.disconnect (); } catch (e6) {}
			}
			if (play.analyser) {
				try { play.analyser.disconnect (); } catch (e7) {}
			}
			if (play.splitter) {
				try { play.splitter.disconnect (); } catch (e8) {}
			}
			if (play.meter_l) {
				try { play.meter_l.disconnect (); } catch (e9) {}
			}
			if (play.meter_r) {
				try { play.meter_r.disconnect (); } catch (e10) {}
			}
			if (play.merger) {
				try { play.merger.disconnect (); } catch (e11) {}
			}
			}

		function refreshMix () {
			if (!play) return ;
			var solo = hasSolo ();
			if (play.master) play.master.gain.value = master_vol;
			for (var i = 0; i < play.nodes.length; ++i) {
				var node = play.nodes[i];
				var tr = findTrack ( node.track );
				node.gain.gain.value = trackGain ( tr, solo );
				if (node.pan && tr) node.pan.pan.value = tr.pan;
			}
		}

		function updatePlayhead () {
			var x = (cursor * px_per_sec) >> 0;
			var mx = (marker * px_per_sec) >> 0;
			if (playhead && x !== playhead_x) {
				playhead_x = x;
				playhead.style.transform = 'translate3d(' + x + 'px,0,0)';
			}
			if (marker_el && mx !== marker_x) {
				marker_x = mx;
				marker_el.style.transform = 'translate3d(' + mx + 'px,0,0)';
			}
		}

		function resizeTrackers ( height ) {
			height = trackerHeight ( height );
			if (playhead) playhead.style.height = height + 'px';
			if (marker_el) marker_el.style.height = height + 'px';
			region_full_h = height;		// [新增]
			if (region_el && !(region && region.track)) region_el.style.height = height + 'px';		// [修改] 綁定單軌時高度由 renderRegion 決定
			syncRegionVis ();		// [新增]
		}

		function trackerHeight ( height ) {
			return Math.max (height || 0, main ? main.clientHeight - 24 : 0);
		}

		function totalPixels () {
			return Math.max (1, duration () * px_per_sec);
		}

		function GetZoomFactor () {
			if (!main) return 1;
			return Math.max (1, totalPixels () / Math.max (1, main.clientWidth));
		}

		function GetSeekZoomFactor () {
			return Math.max (1, px_per_sec / default_px_per_sec);
		}

		function GetCursorPercent () {
			return cursor / Math.max (0.0001, duration ());
		}

		function leftPercent () {
			if (!main) return 0;
			return (main.scrollLeft / totalPixels ()) * 100;
		}

		function fireZoom () {
			if (!on || !main) return ;
			app.fireEvent ('DidZoom', [
				GetZoomFactor (),
				leftPercent (),
				row_h / default_row_h,
				GetCursorPercent ()
			]);
		}

		function captureZoom () {
			if (!main || !main.clientWidth) return null;
			return {
				factor: GetZoomFactor (),
				left: main.scrollLeft / Math.max (0.0001, px_per_sec)
			};
		}

		function applyZoom ( zoom ) {
			if (!zoom || !main || !main.clientWidth) return ;
			px_per_sec = Math.max (
				fitHorizontalPxPerSec (),
				Math.min (1200, fitHorizontalPxPerSec () * Math.max (1, zoom.factor || 1))
			);
		}

		function restoreZoomScroll ( zoom ) {
			if (!zoom || !main) return ;
			main.scrollLeft = (zoom.left || 0) * px_per_sec;
			clampScroll ();
			redrawRuler ();
			fireZoom ();
		}

		function clampScroll () {
			if (!main) return ;
			var max = Math.max (0, totalPixels () - main.clientWidth);
			if (main.scrollLeft < 0) main.scrollLeft = 0;
			else if (main.scrollLeft > max) main.scrollLeft = max;
		}

		function fitHorizontalPxPerSec () {
			if (!main || !main.clientWidth) return default_px_per_sec;
			return main.clientWidth / Math.max (0.001, duration ());
		}

		function resetHorizontalZoom () {
			if (!main || !main.clientWidth) {
				px_per_sec = default_px_per_sec;
				return ;
			}
			px_per_sec = fitHorizontalPxPerSec ();
			main.scrollLeft = 0;
		}

		function zoomTo ( next_pps, center_time, where ) {
			next_pps = Math.max (main ? fitHorizontalPxPerSec () : 12, Math.min (1200, next_pps));
			if (!main) {
				px_per_sec = next_pps;
				return ;
			}
			if (where === undefined) where = 0.5;
			if (center_time === undefined)
				center_time = (main.scrollLeft + main.clientWidth * where) / px_per_sec;

			px_per_sec = next_pps;
			if (gesture_zoom || touch_zoom) renderZoom ();
			else render ();
			main.scrollLeft = (center_time * px_per_sec) - main.clientWidth * where;
			clampScroll ();
			redrawRuler ();
			fireZoom ();
		}

		function ZoomUI ( type, val ) {
			if (!hasClips ()) return ;
			if (type === 0) {
				var top = main ? main.scrollTop / row_h : 0;
				row_h = default_row_h;
				resetHorizontalZoom ();
				if (main) main.scrollTop = top * row_h;
				render ();
				fireZoom ();
				return ;
			}

			if (type === 'h') {
				/* [修改] 以游標（播放線）位置為中心縮放；游標不在目前畫面內才退回以畫面中央為中心 */
				var zf = val < 0 ? 1.25 : 0.8;
				if (main && main.clientWidth) {
					var zt = play ? playingCursor () : cursor;
					var zl = main.scrollLeft / px_per_sec;
					var zv = main.clientWidth / px_per_sec;
					if (zt >= zl && zt <= zl + zv) {
						zoomTo ( px_per_sec * zf, zt, (zt - zl) / zv );
						return ;
					}
				}
				zoomTo ( px_per_sec * zf );
				return ;
			}

			if (type === 'v') {
				row_h = Math.max (min_track_h, Math.min (ROW_H_MAX, row_h * (val < 0 ? 1.15 : 1 / 1.15)));
				render ();
				fireZoom ();
			}
		}

		function Zoom ( diff, mode ) {
			if (!hasClips ()) return ;
			var factor = 1;

			if (mode === -1) {
				factor = 1 + (diff / Math.max (160, main.clientWidth));
				main.scrollLeft += diff;
			}
			else if (mode === 1) {
				factor = 1 - (diff / Math.max (160, main.clientWidth));
			}

			if (factor <= 0.05) factor = 0.05;
			zoomTo ( px_per_sec * factor );
		}

		function Pan ( diff, mode ) {
			if (!main || !hasClips ()) return ;
			var wave = app.el.getElementsByClassName ('pk_wavescroll')[0];
			var ww = wave ? wave.clientWidth : main.clientWidth;
			if (mode === 2) {
				main.scrollLeft = (diff / Math.max (1, ww)) * totalPixels ();
			}
			else {
				main.scrollLeft += diff * (totalPixels () / Math.max (1, ww));
			}
			clampScroll ();
			redrawRuler ();
			fireZoom ();
		}

		function CenterToCursor () {
			if (!main || !hasClips ()) return ;
			main.scrollLeft = (cursor * px_per_sec) - (main.clientWidth / 2);
			clampScroll ();
			redrawRuler ();
			fireZoom ();
		}

		function RecordToggle () {
			if (rec) RecordStop ();
			else if (app._deps.recCountdown && app._deps.recCountdown.active ()) app._deps.recCountdown.cancel ();
			else RecordStart ();
		}

		function RecordStart ( go ) {
			if (rec) return ;
			var tr = activeTrack ();
			if (!tr) {
				OneUp (t('mt.msg.arm_record'), 1200);
				return ;
			}

			/* [新增] 設定了錄音倒數時，先倒數再開始 */
			var cd = app._deps.recCountdown;
			if (go !== true && cd && cd.seconds () > 0) {
				if (!cd.active ()) {
					Pause ();
					cd.run (function ( ok ) { ok && RecordStart ( true ); });
				}
				return ;
			}

			Pause ();
			var ctx = audioCtx ();
			var size = 4096;
			var buffers = [];
			var buffers_r = [];   /* [新增] 立體聲錄音的右聲道片段（與 buffers 逐段等長） */
			var skip = 1;
			/* [新增] 偏好設為立體聲時要求 2 聲道；裝置只有 1 聲道會自動退回單聲道（見 recorder.js） */
			var want_ch = (app._deps.recPrefs && app._deps.recPrefs.get ().channels === 2) ? 2 : 1;
			var r = rec = {
				ctx: ctx,
				track: tr.id,
				size: size,
				buffers: buffers,
				buffers_r: buffers_r,
				start: cursor,
				len: 0,
				t0: 0
			};

			if (!app.rec.startCapture ({
				ctx: ctx,
				chunkSize: size,
				channels: want_ch,   /* [新增] */
				ondata: function ( b, br ) {   /* [修改] 多收右聲道 br（立體聲才有） */
					if (rec !== r) return ;
					if (skip > 0) {
						--skip;
						return ;
					}
					buffers.push ( b );
					if (br) buffers_r.push ( br );   /* [新增] */
					r.len += b.length;
					if (buffers.length === 1 || ++rec_redraw >= 3) {
						rec_redraw = 0;
						if (!rec_raf)
							rec_raf = w.requestAnimationFrame (function () {
								rec_raf = 0;
								renderRecPreview ();
							});
					}
				},
				onstart: function () {
					if (rec !== r) return ;
					rec_redraw = 0;
					r.t0 = w.performance.now ();
					renderRecPreview ();
					app.fireEvent ('DidActionRecordStart');
					OneUp (t('mt.msg.recording') + ' ' + app.escapeHtml (tr.name), 1000);
				},
				onerror: function () {
					if (rec === r) rec = null;
					OneUp (t('mt.msg.no_device'), 1200);
				}
			})) {
				rec = null;
				return ;
			}
		}

		function RecordStop ( done ) {
			if (!rec || rec.stopping) return ;
			var r = rec;
			r.stopping = true;
			if (rec_raf) {
				w.cancelAnimationFrame ( rec_raf );
				rec_raf = 0;
			}
			app.rec.stopCapture (function () {
				rec = null;

				app.fireEvent ('DidActionRecordStop', !!r.buffers.length);
				if (!r.buffers.length) {
					rec_el = null;
					rec_canvas = null;
					render ();
					done && done ( null );
					return ;
				}

				var prev = cloneState ();
				var len = r.len || r.buffers.reduce(function (sum, b) {
					return sum + b.length;
				}, 0);
				/* [修改] 右聲道片段數量與左聲道一致時，建立 2 聲道的片段；否則維持原本的單聲道 */
				var stereo = r.buffers_r.length > 0 && r.buffers_r.length === r.buffers.length;
				var buffer = r.ctx.createBuffer (stereo ? 2 : 1, len, r.ctx.sampleRate);
				var chan = buffer.getChannelData (0);
				var chan_r = stereo ? buffer.getChannelData (1) : null;
				for (var i = 0, off = 0; i < r.buffers.length; ++i) {
					chan.set ( r.buffers[i], off );
					if (chan_r) chan_r.set ( r.buffers_r[i], off );   /* [新增] */
					off += r.buffers[i].length;
				}

				var clip = makeClip ( r.track, r.start, buffer, 'Recording' );
				clips.push ( clip );
				selected_track = r.track;
				selected_clip = clip.id;
				pushState ( prev, t('mt.desc.record_clip') );
				render ();
				rec_el = null;
				rec_canvas = null;
				app.fireEvent ('DidUpdateMultitrack');
				app.fireEvent ('DidSelectClip', clip);
				OneUp (t('mt.msg.recorded'), 1000);
				done && done ( clip );
			});
		}

		function deleteSelectedClip () {
			if (!selected_clip) return false;
			stopFxPreview ( true );
			var removed = false;
			var prev = cloneState ();
			/* [階段 2 項目 10] 波紋刪除（標記清單面板的選項，預設關閉）：後面的片段與標記一起往前移 */
			var rip_clip = findClip ( selected_clip );
			var rip = !!(rip_clip && app.mrk && app.mrk.ripple && app.mrk.ripple ());
			var rip_at = rip ? rip_clip.start : 0, rip_len = rip ? clipLen ( rip_clip ) : 0;
			for (var i = clips.length - 1; i >= 0; --i) {
				if (clips[i].id === selected_clip) {
					clips.splice (i, 1);
					removed = true;
					break;
				}
			}
			if (!removed) return false;
			if (rip && rip_len > 0.001) {
				/* 只移動「整個在被刪片段之後」的片段（所有軌）；跨過被刪範圍的片段維持原位 */
				for (var ri = 0; ri < clips.length; ++ri)
					if (clips[ri].start >= rip_at + rip_len - 0.0005) clips[ri].start = Math.max (0, clips[ri].start - rip_len);
			}
			if (editing_clip === selected_clip) editing_clip = null;
			selected_clip = null;
			app.fireEvent ('DidDeselectClip');
			pushState ( prev, t('mt.desc.delete_clip') );
			/* 標記要在 pushState 之後位移：復原快照已在 pushState 時附上（見 markers.js） */
			if (rip && rip_len > 0.001) { try { app.mrk.editShift ('remove', rip_at, rip_len, 0, 'mt'); } catch (e) {} }
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidUpdateMultitrack');
			return true;
		}

		function splitSelectedClip ( at ) {
			if (!selected_clip) return false;

			var clip = findClip ( selected_clip );
			if (!clip) return false;

			if (at === undefined) at = marker;
			var rel = at - clip.start;
			var len = clipLen ( clip );

			if (rel <= 0.005 || rel >= len - 0.005) {
				OneUp (t('mt.msg.move_marker'), 1200);
				return false;
			}

			var prev = cloneState ();
			var split = clipIn ( clip ) + rel;
			var right = {
				id: 'mc' + (clip_uid++),
				track: clip.track,
				start: at,
				in: split,
				out: clipOut ( clip ),
				fi: 0,
				fo: clip.fo || 0,
				env: cloneEnv ( clip.env ),			// [新增] 波封存「音檔來源時間」，兩半各留一份完整曲線，位置不會錯位
				env_off: !!clip.env_off,			// [新增]
				name: clip.name,
				buffer: clip.buffer
			};

			clip.out = split;
			clip.fo = 0;
			clampClipFades ( clip );
			clampClipFades ( right );
			clips.splice (clips.indexOf ( clip ) + 1, 0, right);
			selected_clip = right.id;
			selected_track = right.track;
			pushState ( prev, t('mt.desc.split_clip') );
			queuePlayRefresh ( true );
			render ();
			app.fireEvent ('DidSelectClip', right);
			OneUp (t('mt.msg.split'), 900);
			return true;
		}

		q.IsOn = IsOn;
		q.SetWheel = setWheel;							// [新增]
		q.GetWheel = function () { return mt_wheel; };	// [新增]
		q.CycleWheel = cycleWheel;						// [新增]
		q.SetTool = setTool;							// [新增]
		q.GetTool = function () { return mt_tool; };	// [新增]
		/* [新增] 波封工具列（envelope-ui.js）在多軌時使用的介面，全部作用在「選取的片段」 */
		/* [新增] 供 local.js 判斷：有沒有可還原的多軌自動儲存（有就由多軌還原，單軌不要搶著還原） */
		q.WasInMultitrack = mtFlagGet;
		q.HasAutoSession = function ( cb ) {
			autoGet (function ( rec ) {
				cb ( !!(rec && rec.buf && app.amss && app.amss.IsBuffer && app.amss.IsBuffer ( rec.buf )) );
			});
		};
		q.EnvEdit = toggleEnvEdit;		// EnvEdit ()：切換；EnvEdit (true|false)
		q.EnvState = function () {
			var c = envClip ();
			var has = !!(c && c.env && c.env.length);
			return {editing: env_edit, clip: !!c, has: has, use: has && !c.env_off, sel: !!env_sel, line: env_line};
		};
		q.EnvUse = function ( v ) { return setClipEnvUse ( envClip (), !!v ); };
		q.EnvLine = function () { env_line = !env_line; render (); envState (); };
		q.EnvClear = function () { var r = clearClipEnv ( envClip () ); envState (); return r; };
		q.EnvBake = function () { var r = bakeClipEnv ( envClip () ); envState (); return r; };
		q.EnvDelSel = function () {
			var c = envClip ();
			var ce = c && clip_els[c.id];
			if (c && ce && ce._env && env_sel) removeEnvPoint ( c, ce._env, env_sel );
			envState ();
		};
		q.ExportSession = ExportSession;
		q.SaveProject = SaveProject;			// [新增]
		q.AnalyzeSave = AnalyzeSave;			// [新增] 存檔前分析（連結／內含）
		q.GetMissing = GetMissing;			// [新增] 缺檔的音訊清單
		q.ReplaceBuffer = ReplaceBuffer;		// [新增] 占位緩衝換成真音訊
		q.NewProject = NewProject;			// [新增]
		q.LoadSessionBuffer = LoadSessionBuffer;
		q.LoadSessionFiles = LoadSessionFiles;
		q.AddFilesAuto = function ( file_list ) {
			if (!file_list || !file_list.length) return false;
			if (file_list.length > 1) {
				addFiles ( file_list, null, 0 );
				return true;
			}
			var target = emptyTracks ()[0];
			if (!target) {
				addTrack ();
				target = tracks[tracks.length - 1];
			}
			else {
				selected_track = target.id;
			}
			addFiles ( file_list, target.id, 0 );
			return true;
		};
		q.IsRecording = function () { return !!rec; };
		q.IsPlaying = function () { return !!play; };
		q.Toggle = Toggle;
		q.Play = Play;
		q.Pause = Pause;
		q.Stop = Stop;
		q.ZoomUI = ZoomUI;
		q.Zoom = Zoom;
		q.Pan = Pan;
		q.GetZoomFactor = GetZoomFactor;
		q.GetSeekZoomFactor = GetSeekZoomFactor;
		q.GetCursor = function () { return cursor; };
		q.GetMarker = function () { return marker; };
		q.GetCursorPercent = GetCursorPercent;
		/* 目前可見的時間範圍 [起, 迄]（秒）；標記跳轉時判斷要不要捲動 */
		q.GetVisible = function () { return main && main.clientWidth ? [main.scrollLeft / Math.max (0.0001, px_per_sec), (main.scrollLeft + main.clientWidth) / Math.max (0.0001, px_per_sec)] : null; };
		q.GetDuration = duration;
		q.GetRegion = function () { return region; };
		q.HasClips = hasClips;
		q.Mixdown = Mixdown;
		q.MixdownAsync = MixdownAsync;
		q.GetTempoBuffer = GetTempoBuffer;
		q.GetFxBuffer = GetFxBuffer;
		q.RecordToggle = RecordToggle;
		q.RecordStart = RecordStart;
		q.RecordStop = RecordStop;
		q.ToggleMixer = ToggleMixer;
		q.MixerData = MixerData;
		q.MixerSet = MixerSet;
		q.Propagate = function ( id, arg1, arg2 ) {
			if (!IsOn () && id !== 'RequestActionRecordStop') return false;

			if (id === 'RequestTransportToggle') {
				if (arg1 === 'pause') {
					if (play) Pause ();
					else Play ();
				}
				else {
					if (play) Stop ();
					else Play ();
				}
				return true;
			}
			if (id === 'RequestStop') {
				Stop ();
				return true;
			}
			if (id === 'RequestPlay') {
				Play ( arg1 );
				return true;
			}
			if (id === 'RequestPause') {
				Pause ();
				return true;
			}
			if (id === 'RequestSeekTo') {
				SeekTo ( arg1 );
				return true;
			}
			if (id === 'RequestSkipBack') {
				Skip ( -(arg1 || 0) );
				return true;
			}
			if (id === 'RequestSkipFront') {
				Skip ( arg1 || 0 );
				return true;
			}
			if (id === 'RequestZoom') {
				Zoom ( arg1, arg2 );
				return true;
			}
			if (id === 'RequestPan') {
				Pan ( arg1, arg2 );
				return true;
			}
			if (id === 'RequestViewCenterToCursor') {
				CenterToCursor ();
				return true;
			}
			if (id === 'RequestMixerToggle') {
				ToggleMixer ();
				return true;
			}
			if (id === 'RequestChannelMove') {
				return moveSelectedTrack ( arg1 || 0 );
			}
			if (id === 'RequestChannelSelect') {
				return selectTrackByOffset ( arg1 || 0 );
			}
			if (id === 'RequestLoadPickedFiles') {
				var track = selected_track || (tracks[0] && tracks[0].id);
				if (track) addFiles ( arg1, track, marker, true );		// [修改] 加 true
				return true;
			}
			if (id === 'RequestLoadSampleFile') {
				addURL ( (window.PKSampleURL ? window.PKSampleURL () : 'https://gnisew.github.io/holo/gisu/' + (1 + Math.floor (Math.random () * 14600)) + '.mp3'), 'Sample File' );
				return true;
			}
			if (id === 'RequestLoadURL') {
				addURL ( arg1 );
				return true;
			}
			if (id === 'RequestZoomUI') {
				ZoomUI ( arg1, arg2 );
				return true;
			}
			if (id === 'RequestActionFX_PREVIEW_STOP') {
				return stopFxPreview ();
			}
			if (id === 'RequestActionFX_TOGGLE') {
				return toggleFxPreview ( arg1 );
			}
			if (id === 'RequestActionFX_UPDATE_PREVIEW') {
				updateFxPreview ( arg1 );
				return false;
			}
			if (id === 'RequestActionFX_Loudness') {
				return analyzeFxLoudness ( arg1 );
			}
			if (fxEventName (id, true)) {
				return previewFx ( fxEventName (id, true), arg1 );
			}
			if (fxEventName (id, false)) {
				return applyFx ( fxEventName (id, false), arg1 );
			}
			if (id === 'RequestActionFX_NoiseRNN' ||
				id === 'RequestActionFX_RemSil' ||
				id === 'RequestActionFX_Flip')
			{
				OneUp (t('mt.msg.fx_editor'), 1400);
				return true;
			}
			if (id === 'RequestActionFXUI_Flip') {
				OneUp (t('mt.msg.channel_editor'), 1400);
				return true;
			}
			if ((id === 'RequestFXUI_Gain' ||
				id.substr (0, 17) === 'RequestActionFXUI') &&
				!selected_clip)
			{
				OneUp (t('mt.msg.select_first'), 1200);
				return true;
			}
			if (id === 'RequestSelect') {
				if (!hasClips ()) return true;
				if (arg1 && selected_clip) {
					app.fireEvent ('DidSelectClip', findClip ( selected_clip ));
					return true;
				}
				clearSelectedClip ( true );
				setRegion ( 0, duration () );
				setCursorTime ( 0 );
				return true;
			}
			if (id === 'RequestRegionSet') {
				if (!hasClips ()) return true;
				if (arg1 === undefined)
					arg1 = main.scrollLeft / px_per_sec;
				if (arg2 === undefined)
					arg2 = (main.scrollLeft + main.clientWidth) / px_per_sec;
				clearSelectedClip ( true );
				setRegion ( arg1, arg2, true );
				return true;
			}
			if (id === 'RequestSetLoop') {
				if (!hasClips ()) return true;
				if (!region) setRegion (0.01, duration () - 0.01);
				region.loop = !region.loop;
				app.fireEvent ('DidSetLoop', region.loop);
				if (region.loop) setCursorTime ( region.start );
				return true;
			}
			if (id === 'RequestDeselect' || id === 'RequestRegionClear') {
				var cleared_region = clearRegion ();
				clearSelectedClip ( cleared_region );
				return true;
			}
			if (id === 'RequestActionCopy') {
				return copySelectedClip ();
			}
			if (id === 'RequestActionPaste') {
				return pasteClip ();
			}
			if (id === 'RequestActionSilence') {
				return addSilence ( arg1, arg2 );
			}
			if (id === 'RequestActionCut') {
				if (/INPUT|TEXTAREA|SELECT/.test ((d.activeElement && d.activeElement.tagName) || ''))
					return true;
				if (arg1) {
					splitSelectedClip ();
					return true;
				}
				if (region) return true;
				deleteSelectedClip ();
				return true;
			}
			if (id === 'RequestActionCrossfade') {
				return toggleXfade ();
			}
			if (id === 'RequestActionRecordToggle') {
				RecordToggle ();
				return true;
			}
			if (id === 'RequestActionRecordStart') {
				RecordStart ();
				return true;
			}
			if (id === 'RequestActionRecordStop' && rec) {
				RecordStop ();
				return true;
			}

			return false;
		};

		/* 切換淺色／深色：片段波形、格線是畫在畫布上的，要重畫 */
		w.PKTheme && w.PKTheme.onChange && w.PKTheme.onChange (function () {
			try { IsOn () && render (); } catch (e) {}
		});

		/* [新增] 切換拖曳工具：無參數＝切換，'hand'／'select'＝指定 */
		app.listenFor ('RequestMtWheel', function ( val ) {		// [新增] 無參數＝循環，'v'／'h'／'z'＝指定
			if (val === undefined || val === null) cycleWheel ();
			else setWheel ( val );
		});

		app.listenFor ('RequestMtTool', function ( val ) {
			setTool ( val === undefined || val === null ? (mt_tool === 'select' ? 'hand' : 'select') : val );
		});

		app.listenFor ('RequestOriginalEditor', function () {
			if (IsOn ()) Toggle ( false );
		});
		app.listenFor ('StateDidPop', function ( state, undo ) {
			if (state.type !== 'mult') return ;
			restoreState ( state.mt, true );
			if (undo) OneUp (t('mt.msg.undo') + ' ' + state.desc);
			else OneUp (t('mt.msg.redo') + ' ' + state.desc);
		});
		app.listenFor ('DidToggleFreqAn', function ( url, val ) {
			if (url === 'mix') updateMixerButton ( val );
		});
		// 快捷鍵 E：多軌中有選取片段 → 在單軌編輯器開啟該片段；否則在單軌／多軌之間切換
		app.listenFor ('RequestMultitrackSwitch', function () {
			if (rec) return ;
			var clip = IsOn () && selected_clip && findClip ( selected_clip );
			if (clip) loadClip ( clip );
			else Toggle ();
		});
		app.listenFor ('DidViewTimelineToggle', function ( val ) {
			timeline_on = !!val;
			redrawRuler ();
		});
		app.listenFor ('DidSetClipboard', function () {
			clip_copy = null;
		});
		app.listenFor ('RequestResize', function () {
			if (!el) return ;
			el.style.height = app.ui.MainHeight () + 'px';
			syncScroll ();
			resizeTrackers ( tracksHeight () );
			redrawRuler ();
			requestBeatGrid ();
		});
		app.listenFor ('DidUpdateLen', syncEditingClip);
		app.listenFor ('DidUnloadFile', function () {
			if (!on) editing_clip = null;
			updateToggleLabel ();
		});
		app.listenFor ('RequestDetachClipEditor', function () {
			editing_clip = null;
			updateToggleLabel ();
		});

		tracks.push ( makeTrack ('Channel 1') );
		tracks.push ( makeTrack ('Channel 2') );
		selected_track = tracks[0].id;
		build ();

		/* [新增] 「新增專案」在多軌時觸發的重新載入：載入後回到（空的）多軌 */
		try {
			var nm = w.sessionStorage.getItem ('pk_new_mt');
			if (nm !== null) {
				w.sessionStorage.removeItem ('pk_new_mt');
				if (nm === '1') w.setTimeout (function () { if (!on) Toggle ( true, true ); }, 800);
			}
		} catch (e) {}
	}

	PKAE._deps.multitrack = PKMultitrack;
})( window, document, PKAudioEditor );
