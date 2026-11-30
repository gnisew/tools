/* 範例音訊：從 gnisew.github.io/holo/gisu/ 的 1.mp3 ~ 14600.mp3 隨機取一個 */
window.PKSampleURL = function () {
	return 'https://gnisew.github.io/holo/gisu/' + (1 + Math.floor (Math.random () * 14600)) + '.mp3';
};
(function ( w, d, PKAE ) {
	'use strict';

	function PKEng ( app ) {
		var q = this;
		var t = PKLocale.t;
		function mainHeight () {
			var h = app.ui.MainHeight ();
			var av = app.el.getElementsByClassName ('pk_av')[0];
			if (av) h -= av.offsetHeight - av.clientHeight;
			return Math.max (1, h);
		}

		var wavesurfer = WaveSurfer.create ({
			container: '#' + 'pk_av_' + app.id,
			scrollParent: false,
			hideScrollbar:true,
			partialRender:false,
			fillParent:false,
			pixelRatio:1,
			progressColor:'rgba(128,85,85,0.24)',
			splitChannels:true,
			autoCenter:true,
			height:mainHeight (),
			plugins: [
				WaveSurfer.regions.create({
					dragSelection: {
						slop: 5
					}
				})
			]
		});
		this.wavesurfer = wavesurfer;

		var AudioUtils = new app._deps.audioutils ( app, wavesurfer );
		this.FXPreviewHost = AudioUtils;
		q.is_ready = false;
		var snap_sel = !w.localStorage || w.localStorage.pk_snapzc !== '0';
		var loadableAudioExtensions = /\.(aac|aif|aiff|flac|m4a|mp3|oga|ogg|opus|wav|wave|webm)$/i;
		function isLoadableAudioFile ( file ) {
			var type = (file.type || '').toLowerCase ();
			if (type.indexOf ('audio/') === 0) return true;
			return loadableAudioExtensions.test (file.name || '');
		}

		/* [新增] 開啟方式：已有音訊時問「開啟新檔（取代）／附加／取消」，本機檔、網址、範例檔共用。
		 * 沒有音訊時不問，直接取代。勾選「記住」只在本次使用期間有效（重新整理就恢復詢問）。 */
		var open_mode_memo = '';	/* '' = 每次詢問；'replace' / 'append' = 本次沿用 */
		function askOpenMode ( done ) {
			if (!q.is_ready) { done ('replace'); return ; }
			if (open_mode_memo) { done (open_mode_memo); return ; }

			var pick = function ( mode, m ) {
				var cb = m.el_body && m.el_body.querySelector ('.pk_om_rem');
				if (cb && cb.checked) open_mode_memo = mode;
				done (mode);
				m.Destroy ();
			};

			new PKSimpleModal ({
				title : t('engine.open_or_append'),
				clss  : 'pk_modal_anim pk_fnt10',
				ondestroy : function () {
					app.ui.InteractionHandler.on = false;
					app.ui.KeyHandler.removeCallback ('modalTempErr');
				},
				buttons : [
					{ title: t('engine.open_new'), callback: function ( m ) { pick ('replace', m); } },
					{ title: t('engine.add_in_existing'), callback: function ( m ) { pick ('append', m); } }
					/* [修改] 移除自訂的「取消」：PKSimpleModal 本來就會自動加一顆（modal.js），否則會出現兩個取消 */
				],
				body : '<p>' + t('engine.append_confirm') + '</p>' +
					'<p style="opacity:.7;font-size:12px">' + t('engine.replace_note') + '</p>' +
					'<label style="display:block;margin-top:8px;font-size:12px"><input type="checkbox" class="pk_om_rem"> ' + t('engine.open_remember') + '</label>',
				/* [修改] 原本 setup 沒接收彈窗參數，按 Esc 時的 q 指到的是引擎（沒有 Destroy），會丟錯誤：改成 m ＝彈窗 */
				setup : function ( m ) {
					app.ui.InteractionHandler.checkAndSet ('modal');
					app.ui.KeyHandler.addCallback ('modalTempErr', function ( e ) {
						m.Destroy ();
					}, [27]);
				}
			}).Show ();
		}

		/* [新增] 附加：載入會觸發 DidUnloadFile 而清掉標記，所以先記下來，載入完成（ready）後還原，
		 * 並替新接上去的片段加一個區間標記（名稱＝檔名）。原本若完全沒有標記而且有檔名，也順便標出第一段。 */
		var append_job = null;
		function nameFromFile ( f ) { return ((f && f.name) || '').replace (/\.[^.\/\\]+$/, ''); }
		function nameFromURL ( u ) {
			try { return decodeURIComponent (String (u).split ('#')[0].split ('?')[0].split ('/').pop () || '').replace (/\.[^.]+$/, ''); }
			catch (e) { return ''; }
		}
		function beginAppend ( name ) {
			append_job = {
				markers : app.mrk ? app.mrk.serEd () : [],
				old_dur : wavesurfer.getDuration () || 0,
				name    : name || '',
				base    : q.file_name || ''
			};
		}
		function finishAppend () {
			var job = append_job;
			append_job = null;
			if (!job || !app.mrk) return ;

			var total = wavesurfer.getDuration () || 0, list = job.markers.slice ();
			if (total > job.old_dur + 0.01) {
				if (!list.length && job.base && job.old_dur > 0.01)
					list.push ({ time: 0, end: job.old_dur, name: job.base });
				if (job.name)
					list.push ({ time: job.old_dur, end: total, name: job.name });
			}
			if (list.length) app.mrk.loadEd (list, false);
		}

		/* [新增] 目前緩衝的取樣率；取不到回傳 0 */
		function curRate () {
			try {
				var b = wavesurfer.backend;
				return (b.buffer && b.buffer.sampleRate) || (b.ac && b.ac.sampleRate) || 0;
			} catch (e) { return 0; }
		}

		this.TrimTo = function( val, num ) {
			/* [新增] num >= 3（選取起點／長度）改為取樣點精度：四捨五入到最近的取樣點，
			 * 不再截到毫秒（44.1 kHz 下最多差 44 個取樣點、起訖各自截斷最多差約 2 ms）。
			 * 加 1e-6 個取樣點的微量，是為了讓後面各處 (秒 * 取樣率) >> 0 不會因浮點誤差少一個取樣點。 */
			if (num >= 3) {
				var sr = curRate ();
				if (sr > 0 && isFinite (val)) return (Math.round (val * sr) + 1e-6) / sr;
			}
			var nums = {'0':1, '1':10, '2':100,'3':1000,'4':10000,'5':100000};
			var dec = nums[num];
			return Math.floor (val * dec) / dec;	/* [修改] 原本 ((val * dec) >> 0) / dec，超過 2^31 會溢位 */
		}

		/* [修改] snapTime：原本只看第一個作用中聲道；現在所有作用中聲道一起找。
		 * 先找「所有聲道同時過零」的點；找不到（立體聲常見）就取各聲道偏離零的幅度總和最小者。 */
		var SNAP_DIST_W = 0.02;	/* 距離權重：越小越傾向找最安靜的點，越大越傾向離原位置近 */
		function snapTime ( t ) {
			var b = wavesurfer.backend && wavesurfer.backend.buffer;
			if (!b) return t;
			if (t <= 0 || t >= b.duration) return Math.max (0, Math.min (b.duration, t));

			var chs = [];
			for (var c = 0; c < b.numberOfChannels; ++c)
				if (!wavesurfer.ActiveChannels || wavesurfer.ActiveChannels[c]) chs.push (b.getChannelData ( c ));
			if (!chs.length) chs.push (b.getChannelData ( 0 ));

			var r = b.sampleRate, len = chs[0].length;
			var i = Math.max (1, Math.min (len - 1, (t * r) >> 0));
			var m = Math.min ((r / 125) >> 0, i - 1, len - i - 1);
			if (m < 0) return t;

			function cross ( d, k ) {
				var a = d[k - 1], v = d[k];
				return v === 0 || (a < 0 && v > 0) || (a > 0 && v < 0);
			}

			var best = -1, best_cost = Infinity;
			for (var j = 0; j <= m; ++j) {
				for (var s = 0; s < (j ? 2 : 1); ++s) {
					var k = s ? i + j : i - j;
					var all = true, amp = 0;
					for (c = 0; c < chs.length; ++c) {
						if (cross (chs[c], k)) continue;
						all = false;
						amp += Math.min (Math.abs (chs[c][k - 1]), Math.abs (chs[c][k]));
					}
					if (all) return k / r;
					if (chs.length > 1) {
						var cost = amp + SNAP_DIST_W * j / (m || 1);
						if (cost < best_cost) { best_cost = cost; best = k; }
					}
				}
			}
			return best >= 0 ? best / r : t;
		}

		/* [新增] 接縫短淡化：剪下／刪除後，在接縫前後各 N ms 做淡出／淡入，避免爆音。
		 * 預設 3 ms；localStorage 'pk_splice_fade' 可設 0（關閉）～10。 */
		function spliceFadeMs () {
			try {
				var v = localStorage.getItem ('pk_splice_fade');
				return v === null ? 3 : Math.max (0, Math.min (10, +v || 0));
			} catch (e) { return 3; }
		}
		function fadeSplice ( buffer, at_sec, ms ) {
			if (!buffer || !ms) return ;
			var r = buffer.sampleRate, at = Math.round (at_sec * r);
			var n = Math.max (8, Math.round (r * ms / 1000));
			if (at <= 0 || at >= buffer.length) return ;
			var a = Math.max (0, at - n), z = Math.min (buffer.length, at + n);
			for (var c = 0; c < buffer.numberOfChannels; ++c) {
				var d = buffer.getChannelData (c);
				for (var i = a; i < at; ++i) d[i] *= (at - i) / n;
				for (i = at; i < z; ++i) d[i] *= (i - at + 1) / n;
			}
		}
		wavesurfer.SnapTime = snap_sel ? snapTime : null;

		this.PreserveCurrentForUndo = function ( desc, cb ) {
			var buffer = wavesurfer.backend && wavesurfer.backend.buffer;
			if (!q.is_ready || !buffer) return false;

			var region = wavesurfer.regions && wavesurfer.regions.list[0];
			var state = {
				desc : desc || t('desc.open_audio'),
				meta : region ? [ q.TrimTo (region.start, 3), q.TrimTo (region.end - region.start, 3) ] : [ q.TrimTo (wavesurfer.getCurrentTime (), 3) ],
				data : buffer
			};
			if (cb) state.cb = cb;

			app.fireEvent ('StateRequestClearAll');
			app.fireEvent ('StateRequestPush', state);
			return true;
		};

		this.LoadArrayBuffer = function ( e ) {
			var func = function () {
				app.listenFor ('RequestCancelModal', function() {
					wavesurfer.cancelBufferLoad ();
					if (wavesurfer.arraybuffer) q.is_ready = true;

					app.fireEvent ('RequestResize');
					setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
					app.stopListeningForName ('RequestCancelModal');

					OneUp (t('mt.msg.canceled'), 1350);
				});

				app.fireEvent ('RequestZoomUI', 0);

				app.fireEvent ('WillDownloadFile');
				q.is_ready = false;
				wavesurfer.loadBlob( e );
				app.fireEvent ('DidUnloadFile');

				wavesurfer.regions && wavesurfer.regions.clear();
			};

			if ( q.is_ready )
			{

					new PKSimpleModal ({
					title : t('engine.open_or_append'),
						clss  : 'pk_modal_anim pk_fnt10',
						ondestroy : function ( q ) {
							app.ui.InteractionHandler.on = false;
							app.ui.KeyHandler.removeCallback ('modalTempErr');
						},
						buttons:[
							{
						title: t('engine.open_new'),
								callback: function( q ) {
									wavesurfer.backend._add = 0;
									func ();
									q.Destroy ();
								}
							},
							{
						title: t('engine.add_in_existing'),
								callback: function( q ) {
									wavesurfer.backend._add = 1;
									func ();
									q.Destroy ();
								}
							}
						],
					body    : '<p>' + t('engine.append_confirm') + '</p>',
						setup   : function( q ) {
							app.ui.InteractionHandler.checkAndSet ('modal');
							app.ui.KeyHandler.addCallback ('modalTempErr', function ( e ) {
								q.Destroy ();
							}, [27]);
						}
					}).Show ();

					return ;
			}

			wavesurfer.backend._add = 0;
			func ();

		};

		this.LoadDB = function ( e ) {
			var new_buffer = wavesurfer.backend.ac.createBuffer (
					e.data.length,
					e.data[0].byteLength / 4,
					e.samplerate
			);

			for (var i = 0; i < e.data.length; ++i) {

				var arr = new Float32Array (e.data[i]);

				if (new_buffer.copyToChannel)
				{
					new_buffer.copyToChannel (arr, i, 0);
				}
				else
				{
					var chan = new_buffer.getChannelData (i);
					chan.set (arr);
				}
			}

			var append = wavesurfer.backend._add;
			var old_durr = wavesurfer.getDuration ();

			/* [新增] 波封：載入會清掉控制點，所以先預約，載入完成後還原（e.env 沒有就代表這份紀錄沒有波封） */
			if (!append && app.envui && app.envui.stage) app.envui.stage ( e.env || null );

			PKAudioEditor.engine.wavesurfer.loadDecodedBuffer (new_buffer);
			_compute_channels ();
			var new_durr = wavesurfer.getDuration ();
			app.fireEvent ('DidUpdateLen', new_durr);
			if (app.mrk) {
				if (!append) app.mrk.loadEd (e.markers, false);
				else app.mrk.clearEd (false);
			}
			/* [新增] 保險：這次載入若沒有觸發 DidLoadFile，在這裡補套用波封 */
			if (!append && app.envui && app.envui.flushStage) app.envui.flushStage ();

			if (!append) app.fireEvent ('RequestSeekTo', 0);
			else {
					wavesurfer.regions.clear();
					wavesurfer.regions.add({
						start:old_durr,
						end:new_durr,
						id:'t'
					});
					/* [新增] 附加後游標放在新片段的左邊界 */
					app.fireEvent ('RequestSeekTo', new_durr > 0 ? old_durr / new_durr : 0);
			}

		};

		/* [新增] 估算解碼後（Float32）佔用的記憶體，超過門檻先警告 */
		var LARGE_FILE_WARN_BYTES = 800 * 1048576;
		function estimateDecodedBytes ( file ) {
			var m = /\.([^.\/\\]+)$/.exec (file.name || '');
			var ext = m ? m[1].toLowerCase () : '';
			var ratio = /^(wav|wave|aif|aiff)$/.test (ext) ? 2 : (ext === 'flac' ? 4 : 22);
			return file.size * ratio;
		}

		this.LoadFile = function ( e ) {
			var file = e.files && e.files[0];
			if (!file) return ;
			if (!isLoadableAudioFile ( file )) {
				app.fireEvent ('ShowError', t('engine.unsupported_type'));
				return ;
			}

			var est_bytes = estimateDecodedBytes ( file );
			if (est_bytes > LARGE_FILE_WARN_BYTES &&
				!window.confirm ( t('engine.large_file_confirm', { size: Math.round (est_bytes / 1048576) }) )) {
				return ;
			}

			var func = function ( mode ) {
				/* [新增] 由 askOpenMode 決定取代或附加；附加時先記下標記 */
				var add = mode === 'append';
				wavesurfer.backend._add = add ? 1 : 0;
				if (add) beginAppend (nameFromFile (file)); else append_job = null;

				app.listenFor ('RequestCancelModal', function() {
					wavesurfer.cancelBufferLoad ();
					AudioUtils.DownloadFileCancel ();
					append_job = null;	/* [新增] */
					wavesurfer.backend._add = 0;	/* [新增] */
					if (wavesurfer.arraybuffer) q.is_ready = true;

					app.fireEvent ('RequestResize');
					setTimeout(function() {
						app.fireEvent ('DidDownloadFile');
					}, 12);
					app.stopListeningForName ('RequestCancelModal');

					OneUp (t('mt.msg.canceled'), 1350);
				});

				app.fireEvent ('WillDownloadFile');
				q.is_ready = false;
				// 記住檔名（附加到現有檔案時不改名），多軌匯入片段時會用到
				if (!wavesurfer.backend._add) {
					q.file_name = (file.name || '').replace (/\.[^.\/\\]+$/, '');
					document.title = q.file_name ? q.file_name + ' - Soundit 聲一' : 'Soundit 聲一';
				}
				wavesurfer.loadBlob( file );
				app.fireEvent ('DidUnloadFile');
				/* [新增] 檔案識別碼，供 local.js 記住 / 還原播放位置（附加檔案時不更動） */
				if (!wavesurfer.backend._add) q.file_key = [ file.name, file.size, file.lastModified ].join ('|');
				wavesurfer.regions && wavesurfer.regions.clear();
			};

			/* [修改] 原本的詢問視窗與兩個分支，改由共用的 askOpenMode 處理 */
			askOpenMode (func);

		};

		/* [新增] 提供匯入佇列（import-queue.js）使用的共用函式 */
		this.IsLoadableAudioFile = isLoadableAudioFile;
		this.EstimateDecodedBytes = estimateDecodedBytes;
		this.LargeFileWarnBytes = LARGE_FILE_WARN_BYTES;
		this.GetOpenModeMemo = function () { return open_mode_memo; };
		this.NameFromFile = nameFromFile;
		this.NameFromURL = nameFromURL;

		/* [新增] 一次載入「已經合併好」的 AudioBuffer（匯入佇列解碼、串接完成後呼叫）。
		 * 取代與附加都可以用 Ctrl+Z 還原（連同標記、檔名、聲道模式）。
		 * o.mode     'replace'（預設）或 'append'；附加時 buffer 必須是「現有音訊＋新內容」整段
		 * o.old_dur  附加前的長度（秒），用來在原本沒有標記時替第一段補標記
		 * o.markers  新內容的標記 [{ time, end, name }]（秒，已含附加的位移）；沒有就不加
		 * o.name     取代時的檔名（顯示在分頁標題）
		 * o.key      取代時的檔案識別碼（local.js 記住播放位置用）
		 * o.desc     復原清單上的說明
		 * 成功回傳 true。載入是同步的：ready → DidLoadFile 都在這個呼叫裡完成。 */
		this.LoadBuffer = function ( buffer, o ) {
			o = o || {};
			if (!buffer || !buffer.length) return false;

			var cur = wavesurfer.backend && wavesurfer.backend.buffer;
			var had = !!(q.is_ready && cur);
			var add = o.mode === 'append' && had;
			var old_markers = had && app.mrk ? app.mrk.serEd () : [];
			var old = null;

			if (had && o.undo !== false) {
				var rg = wavesurfer.regions && wavesurfer.regions.list[0];
				old = {
					data  : cur,
					meta  : rg ? [ q.TrimTo (rg.start, 3), q.TrimTo (rg.end - rg.start, 3) ] : [ q.TrimTo (wavesurfer.getCurrentTime (), 3) ],
					name  : q.file_name || '',
					chans : cur.numberOfChannels
				};
			}

			function setName ( name ) {
				q.file_name = name || '';
				document.title = q.file_name ? q.file_name + ' - Soundit 聲一' : 'Soundit 聲一';
			}

			app.fireEvent ('RequestPause');
			wavesurfer.backend._add = 0;	/* 串接已由呼叫端完成，不要再走 backend 的附加路徑 */
			append_job = null;
			if (!add) {
				setName ( o.name );
				q.file_key = o.key || null;	/* 要在 ready（DidLoadFile）之前設好 */
			}

			q.is_ready = false;
			wavesurfer.empty ();
			app.fireEvent ('DidUnloadFile');	/* 與 LoadFile 一致：清掉舊標記與各面板狀態 */
			wavesurfer.regions && wavesurfer.regions.clear ();
			wavesurfer.loadDecodedBuffer ( buffer );	/* 同步觸發 ready */

			/* 標記：附加時保留原有的；沒有舊標記又有檔名，順便把第一段標出來 */
			if (app.mrk) {
				var list = add ? old_markers.slice () : [];
				if (add && o.markers && !list.length && q.file_name && o.old_dur > 0.01)
					list.push ({ time: 0, end: o.old_dur, name: q.file_name });
				if (o.markers) list = list.concat ( o.markers );
				if (list.length) app.mrk.loadEd ( list, false );
			}

			if (old) {
				var new_chans = wavesurfer.backend.buffer.numberOfChannels;
				var new_name  = q.file_name || '';
				var sync_chans = function ( n ) {
					if (n !== 1 && n !== 2) return ;
					wavesurfer.backend.SetNumberOfChannels ( n );
					_compute_channels ();
					wavesurfer.drawBuffer ( true );
				};
				/* mk：markers.js 會在推入時自動附上「目前標記」；這裡要的是載入前的標記，所以先指定好 */
				app.fireEvent ('StateRequestPush', {
					desc : o.desc || t('desc.open_audio'),
					meta : old.meta,
					data : old.data,
					mk   : old_markers,
					cb   : function ( is_undo ) {
						var to = is_undo ? old.chans : new_chans;
						var from = is_undo ? new_chans : old.chans;
						if (to !== from) sync_chans ( to );
						if (!add) setName ( is_undo ? old.name : new_name );
					}
				});
			}
			return true;
		};

		this.DownloadFile = function ( name, format, kbps, selection, stereo, bit_depth, dither, target_rate, tag, loud ) {
			var canceled = false;
			var mt = app.multitrack &&
				app.multitrack.IsOn &&
				app.multitrack.IsOn () &&
				app.multitrack.Mixdown ?
				app.multitrack :
				null;

			if (mt || q.is_ready) {
				app.fireEvent ('WillDownloadFile');
			}
			else return ;

			app.listenFor ('RequestCancelModal', function() {
				canceled = true;
				AudioUtils.DownloadFileCancel ();
				if (wavesurfer.arraybuffer) q.is_ready = true;

				app.fireEvent ('RequestResize');
				setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
				app.stopListeningForName ('RequestCancelModal');
			});

			if (mt)
			{
				app.fireEvent ('DidProgressModal', 0);
				setTimeout(function () {
					var done = function ( mt_buffer ) {
						if (canceled) return ;
						if (!mt_buffer) {
							OneUp (t('engine.nothing_export'), 1200);
							app.fireEvent ('DidDownloadFile');
							app.stopListeningForName ('RequestCancelModal');
							return ;
						}
						startDownload ( mt_buffer );
					};

					if (mt.MixdownAsync) mt.MixdownAsync ( selection, done );
					else done ( mt.Mixdown ( selection ) );
				}, 20);
				return ;
			}

			setTimeout(function() {
				startDownload ();
			}, 220);

			function startDownload ( mt_buffer ) {
				if (canceled) return ;
				/* [新增] 波封開啟時，匯出的是「套用波封後」的副本（所聽即所得）；原始音訊不動 */
				var env_buf = (!mt_buffer && app.envui && app.envui.Baked) ? app.envui.Baked () : null;
				AudioUtils.DownloadFile ( name, format, kbps, mt_buffer ? false : selection, stereo, bit_depth, dither, function ( val ) {
					if (val === 'done')
					{
						setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
						app.stopListeningForName ('RequestCancelModal');
					}
					else
						app.fireEvent ('DidProgressModal', val);
				}, mt_buffer || env_buf, target_rate, null, tag, loud);	/* [修改] 原本是 mt_buffer */
			}
		}
		/* [新增] 依區段分別匯出，全部打包成一個 zip
		 * names：每段的檔名；segs：[[起,迄], ...]（秒）；zip_name：壓縮檔名 */
		this.ExportSegments = function ( zip_name, names, format, kbps, segs, stereo, bit_depth, dither, target_rate, tags, loud ) {
			var mt = app.multitrack &&
				app.multitrack.IsOn &&
				app.multitrack.IsOn () &&
				app.multitrack.Mixdown ?
				app.multitrack :
				null;

			if (!(mt || q.is_ready) || !segs || !segs.length) return ;
			if (!app._deps.zip) return ;

			var canceled = false;
			var i = 0;
			var files = [];

			app.fireEvent ('WillDownloadFile');
			app.listenFor ('RequestCancelModal', function() {
				canceled = true;
				AudioUtils.DownloadFileCancel ();
				if (wavesurfer.arraybuffer) q.is_ready = true;

				app.fireEvent ('RequestResize');
				setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
				app.stopListeningForName ('RequestCancelModal');
			});

			function end () {
				setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
				app.stopListeningForName ('RequestCancelModal');
			}

			function saveZip () {
				if (!files.length) { OneUp (t('engine.nothing_export'), 1200); end (); return ; }

				app._deps.zip.build ( files ).then(function ( zip_blob ) {
					if (canceled) return ;
					var url = (window.URL || window.webkitURL).createObjectURL ( zip_blob );
					var a = document.createElement ('a');
					a.href = url;
					a.download = zip_name || 'soundit-output.zip';
					a.style.display = 'none';
					document.body.appendChild ( a );
					a.click ();
					setTimeout(function () {
						(window.URL || window.webkitURL).revokeObjectURL ( url );
						a.parentNode && a.parentNode.removeChild ( a );
					}, 100);
					end ();
				}).catch(function ( err ) {
					app.fireEvent ('ShowError', t('export.encode_failed') + ' ' + (err && err.message ? err.message : ''));
					end ();
				});
			}

			function next () {
				if (canceled) return ;
				if (i >= segs.length) { saveZip (); return ; }

				var sel = segs[ i ];
				var before = files.length;

				var run = function ( mt_buffer ) {
					if (canceled) return ;
					if (mt && !mt_buffer) { ++i; setTimeout ( next, 0 ); return ; }

					var env_buf = (!mt_buffer && app.envui && app.envui.Baked) ? app.envui.Baked () : null;	/* [新增] */
					AudioUtils.DownloadFile ( names[ i ], format, kbps, mt_buffer ? false : sel, stereo, bit_depth, dither, function ( val ) {
						if (canceled) return ;
						if (val === 'done') {
							/* 該段沒有產生檔案（編碼失敗）就中止整批 */
							if (files.length === before) { end (); return ; }
							++i;
							setTimeout ( next, 10 );
						}
						else
							app.fireEvent ('DidProgressModal', ((i + val / 100) / segs.length * 100) >> 0);
					}, mt_buffer || env_buf, target_rate, function ( blob ) {	/* [修改] 原本是 mt_buffer */
						files.push ({ name: names[ i ], blob: blob });
					}, tags && tags[ i ], loud);
				};

				if (mt) {
					if (mt.MixdownAsync) mt.MixdownAsync ( sel, run );
					else run ( mt.Mixdown ( sel ) );
				}
				else
					setTimeout ( run, 0 );
			}

			app.fireEvent ('DidProgressModal', 0);
			setTimeout ( next, 220 );
		};

		/* [修改] 網址與範例檔共用：已有音訊時先問取代或附加（原本一律直接取代） */
		function loadRemote ( src, is_sample ) {
			askOpenMode (function ( mode ) {
				var add = mode === 'append', had = q.is_ready;
				wavesurfer.backend._add = add ? 1 : 0;

				if (add) beginAppend (nameFromURL (src));
				else {
					append_job = null;
					q.file_name = is_sample ? '' : nameFromURL (src);
					document.title = q.file_name ? q.file_name + ' - Soundit 聲一' : 'Soundit 聲一';
				}

				app.fireEvent ('WillDownloadFile');

				setTimeout(function () {
					app.listenFor ('RequestCancelModal', function() {
						if (wavesurfer.cancelAjax ())
						{
							append_job = null;
							wavesurfer.backend._add = 0;
							if (wavesurfer.arraybuffer) q.is_ready = true;

							app.fireEvent ('RequestResize');
							setTimeout(function() { app.fireEvent ('DidDownloadFile'); }, 12);
							app.stopListeningForName ('RequestCancelModal');

							OneUp (t('mt.msg.canceled'), 1350);
						}
					});

					if (is_sample) app.fireEvent ('RequestZoomUI', 0);
					q.is_ready = false;
					wavesurfer.load ( src );
					if (!add && !is_sample) q.file_key = 'url|' + src;
					/* 與本機檔相同：載入開始就通知卸載（會清掉舊標記）。沒有舊內容時不需要 */
					if (had) app.fireEvent ('DidUnloadFile');
				}, 180);
			});
		}

		this.LoadSample = function ( file ) {
			loadRemote (file && file !== 'test.mp3' ? file : window.PKSampleURL (), true);
		};
		this.LoadURL = function ( url ) {
			loadRemote ( url, false );
		};

		/* [修改] 選取區（region）的位置依 drawer.width 計算，但 drawer.drawPeaks 是在下一個 animation frame 才
		 * 呼叫 setWidth；setHeight → drawBuffer 同步送出的 'redraw' 讓 region 拿到的還是「舊寬度」。
		 * 停靠聲調轉換／標記清單等面板、視窗大小改變後，波形變窄了，選取區卻停在原本的像素位置而錯亂。
		 * 解法：等 setWidth 完成之後（雙 rAF，確保排在 drawPeaks 的 rAF 後面）再重排一次選取區。 */
		function refreshRegions () {
			var list = wavesurfer.regions && wavesurfer.regions.list, id;
			if (!list) return ;
			for (id in list) if (list[ id ] && list[ id ].updateRender) list[ id ].updateRender ();
		}
		app.listenFor ('RequestResize', function () {
			wavesurfer.fireEvent ('resize');
			wavesurfer.setHeight ( mainHeight () );

			window.requestAnimationFrame ( function () {
				window.requestAnimationFrame ( refreshRegions );
			});
		});

		/* 切換淺色／深色時，波形畫布要重畫（畫布顏色不吃 CSS） */
		w.PKTheme && w.PKTheme.onChange && w.PKTheme.onChange (function () {
			try { if (q.is_ready && wavesurfer.drawBuffer) wavesurfer.drawBuffer (true); } catch (e) {}
		});

		wavesurfer.on ('ready', function () {
			app.fireEvent ('DidReadyFire');

			var was_add = wavesurfer.backend._add;	/* [新增] 先記下是不是附加，下面會歸零 */
			if (wavesurfer.backend._add) {
				wavesurfer.backend._add = 0;
			}

			if (q.is_ready) {
				/* [修改] 保險：附加卻走到這裡時，一樣還原標記 */
				if (was_add && append_job) { try { finishAppend (); } catch (e) { console.error (e); } }
				append_job = null;
				return ;
			}
			q.is_ready = true;

			var dirtymsg = document.getElementsByClassName('pk_ed_empty');
			if (dirtymsg.length > 0)
			{
				dirtymsg = dirtymsg[0];
				dirtymsg.parentNode.removeChild( dirtymsg );
			}

			copy_buffer = null;
			app.fireEvent ('DidDownloadFile');

			app.fireEvent ('StateRequestClearAll');
			app.fireEvent ('DidLoadFile');
			app.fireEvent ('DidUpdateLen', wavesurfer.getDuration ());
			app.fireEvent ('DidSetClipboard', 0);
			app.fireEvent ('RequestSeekTo', 0);

			app.fireEvent ('RequestResize');
			wavesurfer.getWaveEl().style.opacity = '1';

			app.stopListeningForName ('RequestCancelModal');

			setTimeout(function () {OneUp (t('engine.loaded_success'))}, 180);

			if (wavesurfer.backend.buffer.numberOfChannels === 1) {
				wavesurfer.backend.SetNumberOfChannels (1);
				wavesurfer.ActiveChannels = [1];
				wavesurfer.drawer.params.ActiveChannels = wavesurfer.ActiveChannels;
				wavesurfer.SelectedChannelsLen = 1;

				app.el.classList.add ('pk_mono');
			} else if (wavesurfer.backend.buffer.numberOfChannels === 2) {
				wavesurfer.backend.SetNumberOfChannels (2);
				wavesurfer.ActiveChannels = [1, 1];
				wavesurfer.drawer.params.ActiveChannels = wavesurfer.ActiveChannels;
				wavesurfer.SelectedChannelsLen = 2;

				app.el.classList.remove ('pk_mono');
			}

			/* [新增] 附加完成：還原原有標記，並加上新片段的標記 */
			if (was_add && append_job) { try { finishAppend (); } catch (e) { console.error (e); } }
			append_job = null;
		});

		wavesurfer.on ('pause', function() {
			app.fireEvent ('DidStopPlay');
		});
		wavesurfer.on ('play', function() {
			app.fireEvent ('DidPlay');
		});
		wavesurfer.on ('seek', function ( where, stamp ) {
			var time = wavesurfer.getCurrentTime();
			var loudness = wavesurfer.getLoudness();

			app.fireEvent ('DidAudioProcess', [time, loudness, stamp]);
		});

		app.listenFor ('RequestStop', function( val ) {
			if (app.rec.isActive ()) {
				app.fireEvent ('RequestActionRecordStop');
				return (false);
			}

			var region = wavesurfer.regions.list[0];
			if (region) wavesurfer.ActiveMarker = region.start / wavesurfer.getDuration ();

			wavesurfer.stop ( val );
		});
		var record_stop_done = null;
		function playLoop () {
			var region = wavesurfer.regions.list[0];
			if (region && region.loop && wavesurfer.backend.playLoop) {
				var at = wavesurfer.getCurrentTime ();
				wavesurfer.backend.playLoop (region.start, region.end, at >= region.start && at < region.end ? at : region.start);
				return ;
			}
			wavesurfer.play ();
		}
		function afterRecordStop ( ok, dims ) {
			var done = record_stop_done;
			record_stop_done = null;
			done && done ( ok, dims );
		}
		function playAfterRecordStop () {
			app.fireEvent ('RequestActionRecordStop', function ( ok ) {
				if (ok && !wavesurfer.isPlaying ()) playLoop ();
			});
		}

		app.listenFor ('RequestPlay', function ( x ) {
			if (q.in_fx) return ;

			if (app.rec.isActive ()) {
				playAfterRecordStop ();
				return ;
			}

			app.fireEvent ('RequestActionRecordStop');

			if ( !x && wavesurfer.isPlaying ()) {
				wavesurfer.stop ();
				playLoop ();
			}
			else {
				if (!app.rec.isActive ()) {
					playLoop ();
				} else {
					setTimeout(function() {
						if (!app.rec.isActive () && !x && !wavesurfer.isPlaying ()) {
							playLoop ();
						}
					}, 220);
				}
			}
		});
		app.listenFor ('RequestPause', function () {
			app.fireEvent ('RequestActionRecordStop');
			wavesurfer.pause();
		});
		app.listenFor ('RequestTransportToggle', function ( mode ) {
			if (mode === 'pause') {
				wavesurfer.isPlaying () ? wavesurfer.pause () : playLoop ();
				return ;
			}

			if (app.rec.isActive ()) {
				playAfterRecordStop ();
				return ;
			}

			if (wavesurfer.isPlaying())
			{
				app.fireEvent ('RequestStop');
			}
			else
			{
				app.fireEvent ('RequestPlay');
			}
		});

		app.listenFor ('RequestSetLoop', function () {
			if (!q.is_ready) return ;

			var skip_seek = false;

			if (wavesurfer.regions.list[0])
			{
				if (wavesurfer.regions.list[0].loop)
					wavesurfer.regions.list[0].loop = false;
				else
					wavesurfer.regions.list[0].loop = true;
			}
			else
			{
				skip_seek = true;
				wavesurfer.regions.add({
					start:0,
					end:wavesurfer.getDuration(),
					id:'t'
				});
				wavesurfer.regions.list[0].loop = true;
			}

			var will_loop = wavesurfer.regions.list[0].loop;
			app.fireEvent('DidSetLoop', will_loop);
			if (will_loop && !skip_seek  ) {
				app.fireEvent ('RequestSeekTo', wavesurfer.regions.list[0].start / wavesurfer.getDuration ());
			}
		});
		wavesurfer.on ('finish', function () {
			var region = wavesurfer.regions.list[0];
			if (region && region.loop && region.end >= wavesurfer.getDuration ())
				setTimeout (function () {
					region = wavesurfer.regions.list[0];
					region && region.loop && (wavesurfer.backend.playLoop ? wavesurfer.backend.playLoop (region.start, region.end) : wavesurfer.play (region.start));
				}, 0);
		});
		app.listenFor ('RequestSkipBack', function( val ) {
			wavesurfer.skipBackward ( val )
		});
		app.listenFor ('RequestSkipFront', function( val ) {
			wavesurfer.skipForward ( val );
		});
		app.listenFor ('RequestSeekTo', function( val ) {
			val = val < 0 ? 0 : val > 1 ? 1 : val;
			wavesurfer.seekTo( val );
		});
		app.ui.KeyHandler.addCallback ('zkA', function ( key, m, e ) {
			e.preventDefault ();
		}, [38]);
		app.ui.KeyHandler.addCallback ('zkD', function ( key, m, e ) {
			e.preventDefault ();
		}, [40]);
		app.ui.KeyHandler.addSingleCallback ('KeyPlayPause', function ( e ) {
			if (app.ui.InteractionHandler.on) return ;
			e.preventDefault();

		}, 32);

		app.ui.KeyHandler.addSingleCallback ('KeyTilda', function ( e ) {
			var open_el = app.ui.TopHeader.getOpenElement();

			if (open_el)
			{
				app.ui.TopHeader.closeMenu ();
				e.preventDefault();
				return ;
			}

			if (app.ui.InteractionHandler.on) return ;
			e.preventDefault();

			app.ui.TopHeader.openMenu (-1);
		}, 96);

		app.ui.KeyHandler.addSingleCallback ('KeyQ', function ( e ) {
			if (app.ui.InteractionHandler.on) return ;
			e.preventDefault();
			app.fireEvent ('RequestDeselect');
		}, 113);

		app.ui.KeyHandler.addCallback ('kF12', function ( k, i, e ) {
			e.preventDefault();
			e.stopPropagation();
		}, [123]);

		function accelAct ( e, fn ) {
			if (app.ui.InteractionHandler.on ||
				app.ui.KeyHandler.isEditTarget ( e ) ||
				!app.ui.KeyHandler.isAccel ( e )) return ;
			e.preventDefault ();
			e.stopPropagation ();
			fn ();
		}
		function accelHeld ( e ) {
			return e && (e.ctrlKey || e.metaKey);
		}
		function accelBind ( name, key, fn ) {
			app.ui.KeyHandler.addCallback (name + app.id, function ( k, m, e ) {
				accelAct ( e, function () { fn ( e ); });
			}, [key]);
		}

		app.ui.KeyHandler.addCallback ('KeyShiftSpace' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;
			app.fireEvent ('RequestTransportToggle', 'pause');
		}, [16, 32]);
		app.ui.KeyHandler.addCallback ('KeySpace' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on) return ;
			if (map[16] === 1 || accelHeld ( e )) return ;

			app.fireEvent ('RequestTransportToggle', 'stop');
		}, [32]);
		app.ui.KeyHandler.addCallback ('KeyShiftCopy' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			app.fireEvent( 'RequestActionCopy');
		}, [16, 67]);
		accelBind ('KeyModCopy', 67, function () {
			app.fireEvent( 'RequestActionCopy');
		});
		app.ui.KeyHandler.addCallback ('KeyShiftUndo' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			app.fireEvent ('StateRequestUndo');
		}, [16, 90]);
		accelBind ('KeyModUndo', 90, function ( e ) {
			app.fireEvent (e.shiftKey ? 'StateRequestRedo' : 'StateRequestUndo');
		});
		app.ui.KeyHandler.addCallback ('KeyShiftRedo' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			app.fireEvent ('StateRequestRedo');
		}, [16, 89]);
		accelBind ('KeyModRedo', 89, function () {
			app.fireEvent ('StateRequestRedo');
		});
		app.ui.KeyHandler.addCallback ('KeyShiftPaste' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			app.fireEvent( 'RequestActionPaste');
		}, [16, 86]);
		accelBind ('KeyModPaste', 86, function () {
			app.fireEvent( 'RequestActionPaste');
		});
		app.ui.KeyHandler.addCallback ('KeyShiftCut' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			app.fireEvent( 'RequestActionCut', 1);
		}, [16, 88]);
		accelBind ('KeyModCut', 88, function () {
			app.fireEvent( 'RequestActionCut', 1);
		});
		app.ui.KeyHandler.addCallback ('KeyCrossfade' + app.id, function ( key, map, e ) {
			var target = e && e.target;
			if (app.ui.InteractionHandler.on ||
				map[16] === 1 ||
				accelHeld ( e ) ||
				(target && /INPUT|TEXTAREA|SELECT/.test (target.tagName))) return ;

			app.fireEvent( 'RequestActionCrossfade');
		}, [88]);
		app.ui.KeyHandler.addCallback ('KeyDel' + app.id, function ( key ) {
			if (app.ui.InteractionHandler.on) return ;

			app.fireEvent( 'RequestActionCut');
		}, [8]);
		app.ui.KeyHandler.addCallback ('KeyDelete' + app.id, function ( key, map, e ) {
			var target = e && e.target;
			if (app.ui.InteractionHandler.on ||
				(target && /INPUT|TEXTAREA|SELECT/.test (target.tagName))) return ;

			app.fireEvent( 'RequestActionCut');
		}, [46]);
		app.ui.KeyHandler.addCallback ('KeyShiftSelectAll' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;
			app.fireEvent ('RequestSelect');
		}, [16, 65]);
		accelBind ('KeyModSelectAll', 65, function () {
			app.fireEvent ('RequestSelect');
		});
		app.ui.KeyHandler.addSingleCallback ('KeyLoopToggle', function ( e ) {
			if (app.ui.InteractionHandler.on) return ;
			e.preventDefault();
			e.stopPropagation();
			app.fireEvent ('RequestSetLoop');
		}, 108);
		function markerKey ( e, fn ) {
			if (app.ui.InteractionHandler.on ||
				app.ui.KeyHandler.isEditTarget ( e ) ||
				accelHeld ( e ) ||
				e.altKey) return ;
			e.preventDefault ();
			e.stopPropagation ();
			fn ();
		}
		app.ui.KeyHandler.addCallback ('KeyMrkrAdd' + app.id, function ( key, map, e ) {
			markerKey (e, function () { app.fireEvent ('MrkrAdd'); });
		}, [77]);
		app.ui.KeyHandler.addCallback ('KeyMrkrPrv' + app.id, function ( key, map, e ) {
			markerKey (e, function () { app.fireEvent ('MrkrPrv', map[16] || (e && e.shiftKey) ? 1 : 0); });
		}, [219]);
		app.ui.KeyHandler.addCallback ('KeyMrkrNxt' + app.id, function ( key, map, e ) {
			markerKey (e, function () { app.fireEvent ('MrkrNxt', map[16] || (e && e.shiftKey) ? 1 : 0); });
		}, [221]);
		app.ui.KeyHandler.addCallback ('KeyShiftSave' + app.id, function ( key, map, e ) {
			if (app.ui.InteractionHandler.on || accelHeld ( e )) return ;

			document.querySelector('.pk_opt[data-id="dl"]').click();
		}, [16, 83]);
		accelBind ('KeyModSave', 83, function () {
			document.querySelector('.pk_opt[data-id="dl"]').click();
		});

		wavesurfer.container.addEventListener('mousedown', function(e) {
			if (e.which === 3) {

				e.preventDefault();
			}
		},false);

		app.listenFor ('RequestSelect', function( ifnot, custom ) {
			if (!q.is_ready) return ;

			if (ifnot)
			{
				var region = wavesurfer.regions.list[0];
				if (region) return (false);
			}

			if (!custom)
			{
				wavesurfer.regions.add({
					start:0.000,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});

				if (!wavesurfer.isPlaying ())
				setTimeout(function () {
					app.fireEvent ('RequestSeekTo', 0.00);
				},0);
			}
			else
			{
				wavesurfer.regions.add({
					start:custom[0],
					end:custom[1],
					id:'t'
				});
				if (!wavesurfer.isPlaying ())
				setTimeout(function () {
					app.fireEvent ('RequestSeekTo', custom[0]/wavesurfer.getDuration ());
				},0);
			}
		});
		app.listenFor ('RequestDeselect', function() {
			wavesurfer.regions.clear ();
			app.fireEvent ('RequestSeekTo', 0);
		});

		(function() {
			var input = null;
			app.listenFor ('RequestLoadLocalFile', function () {
				wavesurfer.pause();

				if (input)
				{
					input.parentNode.removeChild( input );
					input.onchange = null;
				}

				input = d.createElement( 'input' );
				input.setAttribute ('type', 'file');
				input.setAttribute ('accept', 'audio/*,.amss');
				input.multiple = true;	/* [新增] 可一次選多個檔案 */
				input.className = 'pk_inpfile';
				input.onchange = function () {
					var picked = Array.prototype.slice.call ( input.files || [] );	/* [新增] 先複製成陣列，下面會移除 input */
					if (app.multitrack &&
						app.multitrack.LoadSessionFiles &&
						app.multitrack.LoadSessionFiles ( picked ))
					{}
					else if (app.fireEvent ('RequestLoadPickedFiles', picked) !== true) {
						/* [修改] 原本一律 q.LoadFile ( input )（只取第一個）；有匯入佇列就交給它，沒有則維持舊行為 */
						if (app.importq) app.importq.Open ( picked );
						else q.LoadFile ({ files: picked });
					}

					input.parentNode.removeChild( input );
					input.onchange = null;
					input = null;
				};
				app.el.appendChild ( input );

				input.click ();
			});
		})();

		wavesurfer.container.addEventListener('dblclick', function(e){
			app.fireEvent ('RequestSelect', false,
				[ wavesurfer.LeftProgress,
				wavesurfer.LeftProgress + wavesurfer.VisibleDuration ]
			);
		}, false);
		wavesurfer.container.addEventListener ('click', function( e ) {
			if (!q.is_ready) return ;

			if (!app.ui.KeyHandler.keyMap[16])
				wavesurfer.regions.clear();
		}, false);

		var dbncr = null;
		w.addEventListener('resize', function() {
			if (!wavesurfer) return ;

			if (dbncr) {
				clearTimeout (dbncr);
			}

			dbncr = setTimeout(function(){

					app.fireEvent ('RequestResize');

					if (app.isMobile) {
						window.scrollTo (0, 200);
					}

			},84);
		}, false);

		w.addEventListener('beforeunload', function (e) {
		  app.fireEvent ('WillUnload');

		});

		wavesurfer.on('error', function (error_msg) {

			setTimeout(function() {
				app.fireEvent ('DidDownloadFile');
				q.is_ready = false;
			}, 20);

			app.fireEvent ('ShowError', error_msg);
		});

		wavesurfer.on('audioprocess', function ( time, stamp ) {

			var loudness = wavesurfer.getLoudness();

			app.fireEvent ('DidAudioProcess', [time, loudness, stamp], wavesurfer.backend.FreqArr);
		});
		wavesurfer.on('DidZoom', function ( e ) {
			app.fireEvent ('DidZoom', [wavesurfer.ZoomFactor, (wavesurfer.LeftProgress/wavesurfer.getDuration()) * 100, wavesurfer.params.verticalZoom], e);
		});
		 wavesurfer.on('region-removed', function (){
			app.fireEvent('DidSetLoop', 0);
			app.fireEvent('DidDestroyRegion');
		 });
		 app.listenFor ('RequestRegionClear', function () {
			wavesurfer.regions.clear();
		 });
		 app.listenFor ('RequestRegionSet', function ( start, end, exact ) {
			if (!q.is_ready) return ;

			if (start === undefined) {
				start =  wavesurfer.LeftProgress / 1;
			}
			if (end === undefined) {
				end = (wavesurfer.LeftProgress + wavesurfer.VisibleDuration) / 1;
			}
			var dur = wavesurfer.getDuration ();
			start = Math.max (0, Math.min (dur, +start || 0));
			end = Math.max (0, Math.min (dur, +end || 0));
			if (snap_sel && wavesurfer.SnapTime && !exact) {	/* [修改] exact：標記範圍要精準對齊，不吸附到零交越點 */
				start = wavesurfer.SnapTime (start);
				end = wavesurfer.SnapTime (end);
			}
			if (end < start) {
				var tmp = start;
				start = end;
				end = tmp;
			}

			wavesurfer.regions.clear();
			wavesurfer.regions.add({
				start: start,
				end:   end,
				id:'t'
			});
		});

		var copy_buffer = null;

		this.GetCopyBuff = function () {
			return (copy_buffer);
		};
		this.SetCopyBuff = function ( buffer ) {
			copy_buffer = buffer || null;
			app.fireEvent ('DidSetClipboard', copy_buffer ? 1 : 0);
		};

		this.GetSel = function () {
			var region = wavesurfer.regions.list[0];
			if (!region) return (false);

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			var copybuffer = AudioUtils.Copy (
				start,
				end
			);

			return (copybuffer);
		};

		this.PlayBuff = function ( buff_arr, chans, sample_rate, aud_cont ) {
			var audio_ctx;

			if (aud_cont) audio_ctx = aud_cont;
			else audio_ctx = new (w.AudioContext || w.webkitAudioContext)();

			if (!audio_ctx) return ;

			var bytes = buff_arr[0].byteLength / 4;

			var buffer = audio_ctx.createBuffer (
				chans,
				bytes,
				sample_rate
			);

			for (var i = 0; i < chans; ++i) {
				buffer.getChannelData ( i ).set (
					new Float32Array (buff_arr[ i ])
				);
			}

			var source = audio_ctx.createBufferSource ();
			source.buffer = buffer;

			source.connect ( audio_ctx.destination );
			source.start ( 0 );

			return (source);
		};

		this.GetFX = function ( fx, val ) {
			return AudioUtils.FXBank[fx]( val );
		};

		this.GetWave = function ( buffer, ww, hh, offset, llen, cnv, cx ) {
			var chan_data = buffer.getChannelData ( 0 );
			var sample_rate = buffer.sampleRate;

			var peaks = [];

			var width = ww || 200;
			var height = hh || 80;
			var half_height = (height / 2);
			var new_width = width;

			var start_offset = offset || 0;
			var end_offset   = llen || ((buffer.duration * sample_rate) >> 0);
			var length       = end_offset - start_offset;
			var mod          = Math.max (1, (length / width) >> 0);

			var max   = 0;
			var min   = 0;

			for (var i = 0; i < new_width; ++i) {
				var new_offset = start_offset + (mod * i);

				max = 0;
				min = 0;

				if (new_offset >= 0)
				{
					for (var j = 0; j < mod && new_offset + j < end_offset; j += 3) {
						if ( chan_data[ new_offset + j] > max ) {
							max = chan_data[ new_offset + j];
						}
						else if ( chan_data[ new_offset + j] < min ) {
							min = chan_data[ new_offset + j];
						}
					}
				}

				peaks[2 * i] = max;
				peaks[2 * i + 1 ] = min;
			}

			var canvas = cnv;
			var ctx = cx;

			if (!canvas) {
				canvas = document.createElement('canvas');
				canvas.width = width;
				canvas.height = height;

				ctx = canvas.getContext ('2d', {alpha:false,antialias:false});
			}

			var _pkp = (window.PKPal ? window.PKPal () : {bg:'#000',wave:'#99c2c6',off:'#505253',limit:'#fff',rulerBg:'#111',rulerFg:'#aaa',meterBg:'#000',meterTick:'#ffffff',meterGrid:'rgba(255,255,255,0.28)',meterText:'#cfd8dc',recBg:'#101008',recWave:'#e13030',fade:'rgba(240,216,120,.75)',fadeFill:'rgba(240,216,120,.08)',beatMinor:'rgba(90,242,255,.09)',beatMajor:'rgba(240,216,120,.22)'});
			ctx.fillStyle = _pkp.bg;
			ctx.fillRect ( 0, 0, width, height );
			ctx.fillStyle = _pkp.wave;

			ctx.beginPath ();
	        ctx.moveTo ( 0, half_height );

			for (var i = 0; i < width; ++i) {
				var peak = peaks[i * 2];
				var _h = Math.round (peak * half_height);
				ctx.lineTo ( i, half_height - _h);
			}

			for (var i = width - 1; i >= 0; --i) {
				var peak = peaks[ (i * 2) + 1];
				var _h = Math.round (peak * half_height);
				ctx.lineTo ( i, half_height - _h);
			}

			ctx.closePath();
			ctx.fill();

			return (cnv ? canvas : canvas.toDataURL('image/jpeg', 0.56));

		};

		app.listenFor ('RequestActionCut', function ( use_clipboard ) {
			if (!q.is_ready) return ;

			var region = wavesurfer.regions.list[0];
			if (!region) return (false);

			app.fireEvent ('RequestPause');

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ( (region.end - region.start), 3)

			app.fireEvent ('StateRequestPush', {
				desc : use_clipboard ? t('desc.cut') : t('desc.delete'),
				meta : [ start, end ],
				data : wavesurfer.backend.buffer
			});

			var cutbuffer = AudioUtils.Trim (
				start,
				end
			);
			fadeSplice ( wavesurfer.backend.buffer, start, spliceFadeMs () );	/* [新增] 接縫淡化（復原狀態已在 Trim 前存好，不受影響） */
			app.fireEvent ('RequestEnvelopeRemap', start, end, 0);	/* [新增] 波封控制點跟著位移（at, 刪除長度, 插入長度） */
			wavesurfer.regions.clear();

			var tmp = (start - 0.03);
			if (tmp < 0) tmp = 0;

			app.fireEvent ('RequestSeekTo', tmp / wavesurfer.getDuration ());

			if (use_clipboard) {
				copy_buffer = cutbuffer;

				app.fireEvent ('DidSetClipboard', 1);
				app.fireEvent ('DidCut', cutbuffer);

				OneUp (t('engine.cut_from') + ' :: ' + q.TrimTo (start, 2) + ' - ' + q.TrimTo (start/1 + end/1, 2), 1100);
			}
			else {
				OneUp (t('engine.delete_from') + ' :: ' + q.TrimTo (start, 2) + ' - ' + q.TrimTo (start/1 + end/1, 2), 1100);
			}

		});

		app.listenFor ('RequestActionCopy', function () {
			if (!q.is_ready) return ;

			var region = wavesurfer.regions.list[0];
			if (!region) return (false);

			app.fireEvent('RequestPause');

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			var copybuffer = AudioUtils.Copy (
				start,
				end
			);

			copy_buffer = copybuffer;
			app.fireEvent ('DidSetClipboard', 1);
			app.fireEvent ('DidCopy', copybuffer);

			OneUp (t('engine.copied_range'));
		});

		app.listenFor ('RequestActionSilence', function ( offset, silence_duration ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var dims = [ 0, 0 ];

			if (!silence_duration || silence_duration < 0) silence_duration = 1;

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.silence'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			var start = offset;
			var end = silence_duration;

			handleStateInline ( start, end );
			dims = AudioUtils.Insert (
				offset,
				AudioUtils.MakeSilence ( silence_duration )
			);
			app.fireEvent ('RequestEnvelopeRemap', offset, 0, silence_duration);	/* [新增] */

			wavesurfer.regions.clear();
			wavesurfer.regions.add({
				start:dims[0],
				end:dims[1],
				id:'t'
			});

			app.fireEvent ('RequestSeekTo', (dims[0]/wavesurfer.getDuration()));

			OneUp (t('mt.msg.inserted_silence'));
		});

		app.listenFor ('RequestActionPaste', function () {
			if (!q.is_ready) return ;
			if (!copy_buffer) return (false);

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];
			var dims = [ 0, 0 ];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.paste'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				var offset = q.TrimTo (wavesurfer.getCurrentTime(), 3);

				handleStateInline ( offset );
				dims = AudioUtils.Insert ( offset, copy_buffer );
				app.fireEvent ('RequestEnvelopeRemap', offset, 0, copy_buffer.duration || 0);	/* [新增] */
			}
			else {
				var start = q.TrimTo (region.start, 3);
				var end = q.TrimTo ((region.end - region.start), 3);

				handleStateInline ( start, end );

				dims = AudioUtils.Replace (
					start,
					end,
					copy_buffer
				);
				app.fireEvent ('RequestEnvelopeRemap', start, end, copy_buffer.duration || 0);	/* [新增] */
			}

			wavesurfer.regions.clear();
			wavesurfer.regions.add({
				start:dims[0],
				end:dims[1],
				id:'t'
			});

			var new_seek = 0;
			if (wavesurfer.getDuration () > 0.0001) {
				new_seek = dims[0]/wavesurfer.getDuration ();
			}
			app.fireEvent ('RequestSeekTo', new_seek);

			OneUp (t('engine.paste_to') + ' ' + dims[0].toFixed(2), 982);
		});

		var _sk = false;
		app.listenFor ('RequestActionRecordToggle', function () {
			if (!q.is_ready) {

				app.fireEvent('RequestActionNewRec');

				return ;
			}

			if (app.rec.isActive ()) {
				app.fireEvent('RequestActionRecordStop');
			} else if (app._deps.recCountdown && app._deps.recCountdown.active ()) {
				/* [新增] 倒數中再按一次錄音鍵 = 取消倒數 */
				app._deps.recCountdown.cancel ();
			} else {

				if (_sk) return ;

				_sk = true;
				setTimeout(function () {
					app.fireEvent('RequestActionRecordStart');
					setTimeout(function() {
						_sk = false;
					}, 50);
				},26);
			}
		});

		app.listenFor ('RequestActionRecordStop', function ( done ) {
			if (!q.is_ready) return ;
			if (!app.rec.isActive ()) {
				done && done (false);
				return (false);
			}

			record_stop_done = done || null;
			app.rec.stop ();
		});

		app.listenFor ('RequestActionRecordStart', function ( go ) {
			if (!q.is_ready) return ;

			/* [新增] 設定了錄音倒數時，先倒數；倒數完成再以 'go' 重新觸發真正的開始 */
			var cd = app._deps.recCountdown;
			if (go !== 'go' && cd && cd.seconds () > 0) {
				if (!app.rec.isActive () && !cd.active ()) {
					app.fireEvent ('RequestPause');
					cd.run (function ( ok ) {
						ok && app.fireEvent ('RequestActionRecordStart', 'go');
					});
				}
				return ;
			}

			app.fireEvent ('RequestPause');

			if (app.rec.isActive ()) return (false);

			var pos = wavesurfer.getCurrentTime () * wavesurfer.backend.buffer.sampleRate;
			app.rec.start ( pos, function ( offset, buffers ) {

				function handleStateInline ( start, end ) {
					app.fireEvent ('StateRequestPush', {
						desc : t('desc.record_audio'),
						meta : [ start, end ],
						data : wavesurfer.backend.buffer
					});
				}

				app.fireEvent ('DidActionRecordStop', !!buffers);
				if (!buffers)
				{
					afterRecordStop (false);
					return ;
				}

				handleStateInline ( offset );
				var dims = AudioUtils.ReplaceFloatArrays ( offset, buffers );

				wavesurfer.regions.clear();
				wavesurfer.regions.add({
					start:dims[0],
					end:dims[1],
					id:'t'
				});

				app.fireEvent ('RequestSeekTo', (dims[0]/wavesurfer.getDuration()));
				OneUp (t('engine.recorded_audio') + ' ' + dims[0].toFixed(2), 982);
				afterRecordStop (true, dims);
			}, function () {

				app.fireEvent ('DidActionRecordStart');
			});

			var region = wavesurfer.regions.list[0];
			if (region)
				app.rec.setEndingOffset ( region.end * wavesurfer.backend.buffer.sampleRate );
			else
				app.rec.setEndingOffset ( wavesurfer.getDuration () * wavesurfer.backend.buffer.sampleRate );
		});

		app.listenFor ('RequestActionFX_PREVIEW_HardLimit', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.HardLimit ( val ) );
			app.fireEvent ('DidStartPreview');
		});
		app.listenFor ('RequestActionFX_HardLimit', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.hard_limit'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.HardLimit ( val ) );

			OneUp (t('engine.applied_hard_limit'));
		});

		app.listenFor ('RequestActionFX_PARAMEQ', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.parametric_eq'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.ParametricEQ ( val ) );

			OneUp (t('engine.applied_parametric_eq'));
		});
		app.listenFor ('RequestActionFX_PREVIEW_PARAMEQ', function ( val ) {
			if (!q.is_ready || !val) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.ParametricEQ ( val ) );
			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_PREVIEW_DISTORT', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Distortion ( val ) );
			app.fireEvent ('DidStartPreview');
		});
		app.listenFor ('RequestActionFX_DISTORT', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.distortion'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Distortion ( val ) );

			OneUp (t('engine.applied_distortion'));
		});

		app.listenFor ('RequestActionFX_PREVIEW_DELAY', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Delay ( val ) );
			app.fireEvent ('DidStartPreview');
		});
		app.listenFor ('RequestActionFX_DELAY', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.delay'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Delay ( val ) );

			OneUp (t('engine.applied_delay'));
		});

		app.listenFor ('RequestActionFX_PREVIEW_REVERB', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Reverb ( val ) );
			app.fireEvent ('DidStartPreview');
		});
		app.listenFor ('RequestActionFX_REVERB', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.reverb'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Reverb ( val ) );

			OneUp (t('engine.applied_reverb'));
		});

		app.listenFor ('RequestActionFX_PREVIEW_COMPRESSOR', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Compressor ( val ) );
			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_Compressor', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.compressor'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Compressor ( val ) );

			OneUp (t('engine.applied_compressor'));
		});
		function previewNormalize ( val, fx ) {
			if (!q.is_ready || !val) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, fx ( val ) );
			app.fireEvent ('DidStartPreview');
		}
		app.listenFor ('RequestActionFX_PREVIEW_Normalize', function ( val ) {
			previewNormalize ( val, AudioUtils.FXBank.Normalize );
		});
		app.listenFor ('RequestActionFX_PREVIEW_NormalizeRMS', function ( val ) {
			previewNormalize ( val, AudioUtils.FXBank.NormalizeRMS );
		});
		app.listenFor ('RequestActionFX_PREVIEW_NormalizeLUFS', function ( val ) {
			previewNormalize ( val, AudioUtils.FXBank.NormalizeLUFS );
		});
		app.listenFor ('RequestActionFX_Normalize', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.normalize') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3)
			var end = q.TrimTo ((region.end - region.start), 3)

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Normalize ( val ) );

			OneUp (t('engine.applied_normalize'));
		});
		app.listenFor ('RequestActionFX_Loudness', function ( done ) {
			if (!q.is_ready) {
				done && done (null);
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			done && done (AudioUtils.Loudness (start, end));
		});
		app.listenFor ('RequestActionFX_NormalizeRMS', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.normalize_rms') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.NormalizeRMS ( val ) );

			OneUp (t('engine.applied_rms_normalize'));
		});
		app.listenFor ('RequestActionFX_NormalizeLUFS', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.normalize_lufs') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.NormalizeLUFS ( val ) );

			OneUp (val && val.limited ? t('engine.applied_lufs_limited') : t('engine.applied_lufs_normalize'));
		});

		app.listenFor ('RequestActionFX_Invert', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.invert') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3)
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Invert() );

			OneUp (t('engine.applied_invert'));
		});

		/* [新增] 切除低頻隆隆聲（80 Hz 高通） */
		app.listenFor ('RequestActionFX_HighPass', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.high_pass') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.HighPass ( { freq: 80 } ) );

			OneUp (t('engine.applied_high_pass'));
		});

		/* [新增] 移除直流偏移 */
		app.listenFor ('RequestActionFX_DCOffset', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.dc_offset') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );

			var dc_fx = AudioUtils.FXBank.DCOffset ();
			AudioUtils.FX( start, end, dc_fx );

			var worst = 0;
			for (var di = 0; di < dc_fx.removed.length; ++di)
				worst = Math.max (worst, Math.abs (dc_fx.removed[di]));

			OneUp (t('engine.applied_dc_offset', { pct: (worst * 100).toFixed (3) }));
		});

		app.listenFor ('RequestActionFX_RemSil', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.remove_silence') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3)
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );

						var originalBuffer = wavesurfer.backend.buffer;
						var sil_arr = [];
						var sil_offset = 210;
						var vol_offset = 56;
						var region_start = Math.max (0, Math.min (
							originalBuffer.length,
							(region.start * originalBuffer.sampleRate) >> 0
						));
						var region_end = Math.max (region_start, Math.min (
							originalBuffer.length,
							(region.end * originalBuffer.sampleRate) >> 0
						));
						var count = 0;
						var inv_count = 0;
						var sil_start = 0;
						var sil_end   = 0;
						var found = false;
						var jump = 500;

						/* [修改] 原本只看第 1 個聲道，立體聲只有右聲道有聲音的段落會被當成靜音刪掉。
						 * 現在所有聲道在同一個取樣點都很小才算靜音；單聲道的行為與原本相同。 */
						var rs_chans = [];
						for (var rc = 0; rc < originalBuffer.numberOfChannels; ++rc)
							rs_chans.push (originalBuffer.getChannelData (rc));

						function isQuiet ( at ) {
							for (var c = 0; c < rs_chans.length; ++c) {
								if (Math.abs (rs_chans[c][at]) >= 0.000368) return false;
							}
							return true;
						}

						for (var i = 0; i < 1; ++i)
						{
							for (var j = region_start; j < region_end; ++j)
							{
								if (isQuiet (j))
								{
									if (count === 0) {
										sil_start = Math.max (region_start, j - jump);
									}
									if (++count > sil_offset)
									{
										inv_count = 0;
										sil_end = j;
										found = true;
									}
								}
								else
								{
									if (found)
									{
										if (++inv_count > vol_offset)
										{
											sil_arr.push([sil_start, sil_end]);
											j += jump;

											count = 0;
											sil_start = 0;
											sil_end =   0;
											found = false;
											inv_count = 0;
										}
										else
										{
											sil_end = j;
										}
									}
									else
									{
										count = 0;
										sil_start = 0;
										sil_end =   0;
										found = false;
										inv_count = 0;
									}
								}
							}

							if (found) {
								sil_arr.push([sil_start, sil_end]);
							}
						}

						if (sil_arr.length > 0)
						{
								var reduce = 0;
								for (var i = 0; i < sil_arr.length; ++i)
								{
									reduce += (sil_arr[i][1] - sil_arr[i][0]);
								}

								/* [階段 2 項目 9] 標記跟著位移：每段被移除的靜音視為一次「移除」，從最後一段往前處理，
								 * 前面段落的時間才不受影響；靜音裡的標記收攏到該段起點。要在緩衝區被換掉之前呼叫。
								 * 復原：上面的 StateRequestPush 已把標記快照附在這筆狀態上。 */
								if (app.mrk && app.mrk.editShift) {
									for (var si = sil_arr.length - 1; si >= 0; --si) {
										try { app.mrk.editShift ('remove', sil_arr[si][0] / originalBuffer.sampleRate, (sil_arr[si][1] - sil_arr[si][0]) / originalBuffer.sampleRate); } catch (er) {}
									}
								}

								var emptySegment   = wavesurfer.backend.ac.createBuffer (
									originalBuffer.numberOfChannels,
									Math.max (1, originalBuffer.length - reduce),
									originalBuffer.sampleRate
								);

								for (var i = 0; i < originalBuffer.numberOfChannels; ++i)
								{
									var channel = originalBuffer.getChannelData ( i );
									var new_channel = emptySegment.getChannelData ( i );

									var sil_offset = 0;
									var o = 0;
									var sil_curr = sil_arr[o];
									var sil_curr_start = sil_curr[0];
									var sil_curr_end   = sil_curr[1];
									var h = 0;

									for (var j = 0; j < new_channel.length; ++j)
									{
										h = j + sil_offset;
										if (h > sil_curr_start && h < sil_curr_end)
										{
											if (h < sil_curr_start + jump)
											{
												var perc = (jump - (h - sil_curr_start)) / jump;
												new_channel[ j ] = ((channel[ h ] || 0) * perc) ;
												new_channel[ j ] += (1 - perc) *
													(channel[ j + (sil_offset + (sil_curr_end - sil_curr_start)) ] || 0);

												continue;
											}
											else
											{
												sil_offset = sil_offset + (sil_curr_end - sil_curr_start);
												sil_curr = sil_arr[++o];
												if (sil_curr)
												{
													sil_curr_start = sil_curr[0];
													sil_curr_end   = sil_curr[1];
												}
												h = j + sil_offset;
											}
										}

										new_channel[ j ] = channel[ h ] || 0;
									}
								}

								AudioUtils.FullReplace (
									emptySegment
								);

								var new_end = start + Math.max (0, end - (reduce / originalBuffer.sampleRate));
								wavesurfer.regions.clear ();
								if (new_end > start) {
									wavesurfer.regions.add ({
										start : start,
										end   : Math.min (new_end, wavesurfer.getDuration ()),
										id    : 't'
									});
								}
						}

			setTimeout (function() {
				wavesurfer.drawBuffer();
			},40);

			OneUp (t('engine.applied_remove_silence'));
		});

		var _compute_channels = function () {
			var buff = wavesurfer.backend.buffer;
			var chans = buff.numberOfChannels;

			if (chans === 1) {
				wavesurfer.ActiveChannels = [1];
				app.el.classList.add ('pk_mono');
			}
			else {
				wavesurfer.ActiveChannels = [1, 1];
				app.el.classList.remove ('pk_mono');
			}

			wavesurfer.drawer.params.ActiveChannels = wavesurfer.ActiveChannels;
			wavesurfer.SelectedChannelsLen = chans;
		};

		app.listenFor ('RequestActionFX_Flip', function ( val, val2 ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var start = 0;
			var end   = wavesurfer.getDuration();

			function handleStateInline ( start, end, title, cb ) {
				app.fireEvent ('StateRequestPush', {
					desc : title,
					meta : [ start, end ],
					data : wavesurfer.backend.buffer,
					cb   : cb
				});
			}

			if (val === 'flip')
			{
				handleStateInline ( start, end, 'Flip Channels' );
				AudioUtils.FX ( start, end, AudioUtils.FXBank.Flip ( val ) );
			}
			else if (val === 'stereo')
			{
				handleStateInline ( start, end, 'Make Stereo', function(){_compute_channels ()});

				var originalBuffer = wavesurfer.backend.buffer;
				var emptySegment   = wavesurfer.backend.ac.createBuffer (
					2,
					originalBuffer.length,
					originalBuffer.sampleRate
				);
				emptySegment.getChannelData ( 0 ).set (
					originalBuffer.getChannelData ( 0 )
				);
				emptySegment.getChannelData ( 1 ).set (
					originalBuffer.getChannelData ( 0 )
				);

				AudioUtils.FullReplace (
					emptySegment
				);

				wavesurfer.regions.clear();
				wavesurfer.regions.add({
					start:start,
					end:end,
					id:'t'
				});

				_compute_channels ();

				app.fireEvent ('RequestSeekTo', 0.00);
			}
			else if (val === 'mono')
			{
				handleStateInline ( start, end, 'Make Mono', function(){_compute_channels()} );

				var originalBuffer = wavesurfer.backend.buffer;
				var emptySegment   = wavesurfer.backend.ac.createBuffer (
					1,
					originalBuffer.length,
					originalBuffer.sampleRate
				);
				emptySegment.getChannelData ( 0 ).set (
					originalBuffer.getChannelData ( val2 )
				);
				AudioUtils.FullReplace (
					emptySegment
				);

				wavesurfer.regions.clear();
				wavesurfer.regions.add({
					start:start,
					end:end,
					id:'t'
				});

				_compute_channels ();

				app.fireEvent ('RequestSeekTo', 0.00);
			}

			OneUp (t('engine.applied_channel_change') + ': ' + val);
		});

		function repairSpliceChannel ( x, sampleRate, sens ) {
			var len = x.length;
			if (len < 512) return 0;
			var k = sens === 'low' ? 8 : sens === 'high' ? 4 : 6;
			var absFloor = sens === 'low' ? 0.05 : sens === 'high' ? 0.015 : 0.025;
			var dcFloor  = sens === 'low' ? 0.04 : sens === 'high' ? 0.008 : 0.018;
			var dcW = Math.max (256, (sampleRate * 0.020) >> 0);
			var fadeW = Math.max (16, (sampleRate * 0.004) >> 0);
			var halfFade = fadeW >> 1;
			var ema = 0;
			var boot = Math.min (2048, len);
			for (var i = 1; i < boot; ++i) ema += Math.abs (x[i] - x[i - 1]);
			ema = ema / (boot - 1) || 1e-4;
			if (ema < 1e-4) ema = 1e-4;
			var alpha = 1 / 2048;
			var count = 0;
			i = dcW + halfFade + 4;
			while (i < len - dcW - halfFade - 4) {
				var d = x[i] - x[i - 1];
				var absD = d < 0 ? -d : d;
				if (absD > ema * k && absD > absFloor) {
					var isolated = true;
					for (var ck = 1; ck <= 20; ++ck) {
						if (i + ck >= len) break;
						var dd = x[i + ck] - x[i + ck - 1];
						if ((dd < 0 ? -dd : dd) > absD * 0.5) { isolated = false; break; }
					}
					if (isolated) {
						var preMean = 0, postMean = 0, preE = 0, postE = 0;
						for (var j = 1; j <= dcW; ++j) {
							var pv = x[i - j], pov = x[i + j - 1];
							preMean += pv; postMean += pov;
							preE += pv * pv; postE += pov * pov;
						}
						preMean /= dcW;
						postMean /= dcW;
						var dcDiff = postMean - preMean;
						var absDc = dcDiff < 0 ? -dcDiff : dcDiff;
						var sameDir = (d > 0 && dcDiff > 0) || (d < 0 && dcDiff < 0);
						var preVar  = preE  / dcW - preMean  * preMean;
						var postVar = postE / dcW - postMean * postMean;
						var loV = preVar < postVar ? preVar : postVar;
						var hiV = preVar < postVar ? postVar : preVar;
						var balanced = loV > 1e-6 && hiV < loV * 4;
						if (sameDir && balanced && absDc > dcFloor && absDc > absD * 0.5) {
							var s = i - halfFade;
							var e = i + halfFade;
							if (s < 2) s = 2;
							if (e > len - 2) e = len - 2;
							var x0 = x[s - 1], x1 = x[e];
							var m0 = 0.5 * (x[s] - x[s - 2]);
							var m1 = 0.5 * (x[e + 1] - x[e - 1]);
							var span = e - (s - 1);
							for (var jj = s; jj < e; ++jj) {
								var t = (jj - (s - 1)) / span;
								var t2 = t * t, t3 = t2 * t;
								var h00 = 2 * t3 - 3 * t2 + 1;
								var h10 = t3 - 2 * t2 + t;
								var h01 = -2 * t3 + 3 * t2;
								var h11 = t3 - t2;
								x[jj] = h00 * x0 + h10 * m0 * span + h01 * x1 + h11 * m1 * span;
							}
							++count;
							i = e + dcW;
							continue;
						}
					}
				}
				ema = ema * (1 - alpha) + absD * alpha;
				if (ema < 1e-4) ema = 1e-4;
				++i;
			}
			return count;
		}

		function deClickChannel ( x, sampleRate, sens ) {
			var len = x.length;
			if (len < 128) return 0;
			var k = sens === 'low' ? 6 : sens === 'high' ? 3 : 4;
			var maxW = Math.max (8, (sampleRate * 0.002) >> 0);
			var minW = 2, margin = 2;
			var absFloor = sens === 'low' ? 0.03 : sens === 'high' ? 0.008 : 0.015;
			var i, d, sd, ema = 0;
			var boot = Math.min (2048, len);
			for (i = 1; i < boot; ++i) ema += Math.abs (x[i] - x[i - 1]);
			ema = ema / (boot - 1) || 1e-9;
			if (ema < 1e-4) ema = 1e-4;
			var alpha = 1 / 2048;
			var count = 0;
			i = 4;
			while (i < len - maxW - 4) {
				sd = x[i] - x[i - 1];
				d = sd < 0 ? -sd : sd;
				if (d > ema * k && d > absFloor) {
					var thresh = d * 0.4;
					var end = i + 1;
					var maxEnd = i + maxW;
					var posMax = sd, negMax = sd;
					while (end < maxEnd && Math.abs (x[end] - x[end - 1]) > thresh) {
						var dd = x[end] - x[end - 1];
						if (dd > posMax) posMax = dd;
						if (dd < negMax) negMax = dd;
						++end;
					}
					var w = end - i;
					var hitMax = end >= maxEnd;
					var bipolar = posMax > thresh && -negMax > thresh;
					if (w >= minW && !hitMax && bipolar) {
						var s = i - margin;
						var e = end + margin;
						if (s < 2) s = 2;
						if (e > len - 2) e = len - 2;
						var x0 = x[s - 1], x1 = x[e];
						var m0 = 0.5 * (x[s] - x[s - 2]);
						var m1 = 0.5 * (x[e + 1] - x[e - 1]);
						var span = e - (s - 1);
						for (var j = s; j < e; ++j) {
							var t = (j - (s - 1)) / span;
							var t2 = t * t;
							var t3 = t2 * t;
							var h00 = 2 * t3 - 3 * t2 + 1;
							var h10 = t3 - 2 * t2 + t;
							var h01 = -2 * t3 + 3 * t2;
							var h11 = t3 - t2;
							x[j] = h00 * x0 + h10 * m0 * span + h01 * x1 + h11 * m1 * span;
						}
						++count;
						i = e + 4;
						continue;
					}
				}
				ema = ema * (1 - alpha) + d * alpha;
				if (ema < 1e-4) ema = 1e-4;
				++i;
			}
			return count;
		}

		function goertzelMag ( x, freq, sampleRate, N ) {
			if (N > x.length) N = x.length;
			var k = (0.5 + (N * freq) / sampleRate) >> 0;
			var omega = 2 * Math.PI * k / N;
			var coeff = 2 * Math.cos (omega);
			var s0, s1 = 0, s2 = 0;
			for (var i = 0; i < N; ++i) {
				s0 = x[i] + coeff * s1 - s2;
				s2 = s1;
				s1 = s0;
			}
			return s1 * s1 + s2 * s2 - coeff * s1 * s2;
		}

		function resolveHumFreq ( mode, start, end, sr ) {
			if (mode === '50' || mode === 50) return 50;
			if (mode === '60' || mode === 60) return 60;
			var x = wavesurfer.backend.buffer.getChannelData (0);
			var off = (start * sr) >> 0;
			var N = Math.min (((end * sr) >> 0), (sr * 2) >> 0);
			if (N < 256) N = Math.min (x.length - off, 4096);
			var sub = x.subarray (off, off + N);
			var m50 = goertzelMag (sub, 50, sr, N);
			var m60 = goertzelMag (sub, 60, sr, N);
			var center = m60 > m50 ? 60 : 50;
			var best = center, bestMag = 0;
			for (var f = center - 1; f <= center + 1; f += 0.1) {
				var m = goertzelMag (sub, f, sr, N);
				if (m > bestMag) { bestMag = m; best = f; }
			}
			return best;
		}

		app.listenFor ('RequestActionFX_PREVIEW_HumNotch', function ( mode ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var end   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (end * sr < 256) return OneUp (t('engine.selection_too_short'), 1200);
			var freq  = resolveHumFreq (mode, start, end, sr);
			AudioUtils.FXPreview (start, end, AudioUtils.FXBank.HumNotch ({freq:freq, harmonics:8, q:12}));
			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_PREVIEW_DeClick', function ( sens ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var len   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (len * sr < 256) return OneUp (t('engine.selection_too_short'), 1200);
			var seg = AudioUtils.Copy (start, len);
			for (var c = 0; c < seg.numberOfChannels; ++c)
				deClickChannel (seg.getChannelData (c), sr, sens);
			AudioUtils.FXPreviewBuffer (seg);
			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_HumNotch', function ( mode ) {
			if (!q.is_ready) return ;
			app.fireEvent ('RequestPause');
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var end   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (end * sr < 256) return OneUp (t('engine.selection_too_short'), 1200);
			var freq  = resolveHumFreq (mode, start, end, sr);

			app.fireEvent ('StateRequestPush', {
				desc : t('desc.hum_notch') + ' ' + freq + 'Hz',
				meta : [start, end],
				data : wavesurfer.backend.buffer
			});

			AudioUtils.FX (start, end, AudioUtils.FXBank.HumNotch ({freq:freq, harmonics:8, q:12}));
			OneUp (t('engine.notted_hum') + ' ' + freq.toFixed (1) + t('engine.hz_hum'), 1400);
		});

		app.listenFor ('RequestActionFX_DeClick', function ( sens ) {
			if (!q.is_ready) return ;
			app.fireEvent ('RequestPause');
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var len   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (len * sr < 256) return OneUp (t('engine.selection_too_short'), 1200);

			app.fireEvent ('StateRequestPush', {
				desc : t('desc.declick'),
				meta : [start, len],
				data : wavesurfer.backend.buffer
			});

			var seg = AudioUtils.Copy (start, len);
			var total = 0;
			for (var c = 0; c < seg.numberOfChannels; ++c)
				total += deClickChannel (seg.getChannelData (c), sr, sens);
			AudioUtils.Replace (start, len, seg);

			wavesurfer.regions.clear ();
			wavesurfer.regions.add ({start:start, end:start + len, id:'t'});
			app.fireEvent ('RequestSeekTo', start / wavesurfer.getDuration ());
			OneUp (total ? t('engine.declick_removed') + ' ' + total + ' ' + (total > 1 ? t('engine.clicks') : t('engine.click')) : t('engine.declick_nothing'), 1400);
		});

		app.listenFor ('RequestActionFX_PREVIEW_RepairSplice', function ( sens ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var len   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (len * sr < 512) return OneUp (t('engine.selection_too_short'), 1200);
			var seg = AudioUtils.Copy (start, len);
			for (var c = 0; c < seg.numberOfChannels; ++c)
				repairSpliceChannel (seg.getChannelData (c), sr, sens);
			AudioUtils.FXPreviewBuffer (seg);
			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_RepairSplice', function ( sens ) {
			if (!q.is_ready) return ;
			app.fireEvent ('RequestPause');
			var region = wavesurfer.regions.list[0];
			if (!region) {
				wavesurfer.regions.add ({start:0, end:wavesurfer.getDuration (), id:'t'});
				region = wavesurfer.regions.list[0];
			}
			var start = q.TrimTo (region.start, 3);
			var len   = q.TrimTo (region.end - region.start, 3);
			var sr    = wavesurfer.backend.buffer.sampleRate;
			if (len * sr < 512) return OneUp (t('engine.selection_too_short'), 1200);

			app.fireEvent ('StateRequestPush', {
				desc : t('desc.edit_repair'),
				meta : [start, len],
				data : wavesurfer.backend.buffer
			});

			var seg = AudioUtils.Copy (start, len);
			var total = 0;
			for (var c = 0; c < seg.numberOfChannels; ++c)
				total += repairSpliceChannel (seg.getChannelData (c), sr, sens);
			AudioUtils.Replace (start, len, seg);

			wavesurfer.regions.clear ();
			wavesurfer.regions.add ({start:start, end:start + len, id:'t'});
			app.fireEvent ('RequestSeekTo', start / wavesurfer.getDuration ());
			OneUp (total ? t('engine.repair_smoothed') + ' ' + total + ' ' + (total > 1 ? t('engine.splices') : t('engine.splice')) : t('engine.repair_nothing'), 1400);
		});

		app.listenFor ('RequestActionFX_Reverse', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.reverse') + ' ',
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3)
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Reverse() );

			OneUp (t('engine.applied_reverse'));
		});

		var noisernn_load = !1;
        /* [修改] 原本的同步降噪（主執行緒、會凍結介面）改成具名函式 noiseRNNLegacy，
         * 只在 Worker 不可用（file://、舊瀏覽器、denoise-worker.js 載入失敗）時作為退路 */
        var noiseRNNLegacy = function (a) {
        	var h = wavesurfer;
            if (q.is_ready) {
                app.fireEvent("RequestPause");
                var b = function () {
                    var f = h.regions.list[0];
                    f || (h.regions.add({ start: 0, end: h.getDuration() - 0, id: "t" }), (f = h.regions.list[0]));
                    var m = q.TrimTo(f.start, 3),
                        k = q.TrimTo(f.end - f.start, 3);
                    f = f.end - f.start;
                    f = q.TrimTo(f, 3);
                    app.fireEvent("StateRequestPush", { desc: t('desc.noise_rnn'), meta: [m, k], data: h.backend.buffer });
                    for (var u = AudioUtils.Copy(m, k), w = 0; w < u.numberOfChannels; w++) {
                        var x = u.getChannelData(w),
                            z = wasm_denoise_stream_perf(x);
                        x.set(z);
                    }
                    AudioUtils.Replace(m, k, u);
                    app.fireEvent("RequestSeekTo", m / h.getDuration());
                    wavesurfer.regions.clear();
                    h.regions.add({ start: m, end: m + f, id: "t" });
                    OneUp(t('engine.applied_noise_rnn'));
                };
                noisernn_load
                    ? b()
                    : ((a = document.createElement("script")),
                      (a.src = "rnn_denoise.js"),
                      (a.onload = function () {
                          noisernn_load = !0;
                          var f = function () {
                              window.Module && window.Module.asm && window.Module.asm.malloc
                                  ? b()
                                  : setTimeout(function () {
                                        f();
                                    }, 350);
                          };
                          setTimeout(function () {
                              f();
                          }, 100);
                      }),
                      (a.onerror = function () {
                          alert(PKLocale.t('ui.noise_script_fail'));
                      }),
                      document.head.appendChild(a));
            }
        };

        /* [新增] 降噪 Worker 版 ------------------------------------------------
         * 在 denoise-worker.js 背景處理，介面不凍結，可取消、有進度。
         * 完成時才寫入復原紀錄與取代音訊；若處理期間音訊被編輯過（緩衝或復原紀錄變了），
         * 放棄這次結果，避免覆蓋使用者的新編輯。 */
        var noise_busy = false;
        function NL ( zh, en ) {
        	return (PKLocale.getLang && PKLocale.getLang () === 'en') ? en : zh;
        }
        function noiseBusyUI ( onCancel ) {
        	var el = d.createElement ('div');
        	el.className = 'pk_oneup';
        	el.style.cssText = 'top:58px;margin-top:0;opacity:1;transform:translateX(-50%);pointer-events:auto;font-size:13px';
        	var txt = d.createElement ('span');
        	var btn = d.createElement ('button');
        	btn.className = 'pk_modal_a_bottom pk_modal_a_accpt';
        	btn.style.cssText = 'float:none;display:inline-block;margin-left:10px';
        	btn.textContent = NL ('取消', 'Cancel');
        	btn.onclick = onCancel;
        	el.appendChild (txt);
        	el.appendChild (btn);
        	d.body.appendChild (el);
        	var ui = {
        		set: function ( p ) { txt.textContent = NL ('降噪處理中… ', 'Reducing noise… ') + p + '%'; },
        		close: function () { el.parentNode && el.parentNode.removeChild (el); }
        	};
        	ui.set (0);
        	return ui;
        }
        function lastUndo () {
        	try { return app.state && app.state.getLastUndoState (); } catch (e) { return null; }
        }

        /* 回傳 true＝已交給 Worker 處理；false＝無法使用 Worker，呼叫端改走 noiseRNNLegacy */
        function noiseRNNInWorker () {
        	if (!w.Worker || w.location.protocol === 'file:') return false;
        	var h = wavesurfer, wk;
        	try { wk = new Worker ('denoise-worker.js'); } catch (e) { return false; }

        	var f = h.regions.list[0];
        	if (!f) { h.regions.add ({ start: 0, end: h.getDuration (), id: 't' }); f = h.regions.list[0]; }
        	var m = q.TrimTo (f.start, 3);
        	var k = q.TrimTo (f.end - f.start, 3);
        	var src = h.backend.buffer;
        	var undo0 = lastUndo ();
        	var u = AudioUtils.Copy (m, k);
        	var chans = [], bufs = [];
        	for (var c = 0; c < u.numberOfChannels; ++c) {
        		var arr = u.getChannelData (c).slice ();
        		chans.push (arr);
        		bufs.push (arr.buffer);
        	}

        	noise_busy = true;
        	var finished = false;
        	var ui = noiseBusyUI (function () {
        		finish ();
        		OneUp (NL ('已取消降噪', 'Noise reduction canceled'), 1100);
        	});
        	function finish () {
        		if (finished) return ;
        		finished = true;
        		noise_busy = false;
        		try { wk.terminate (); } catch (e) {}
        		ui.close ();
        	}

        	wk.onmessage = function ( ev ) {
        		var msg = ev.data;
        		if (finished) return ;
        		if (msg.type === 'progress') { ui.set (msg.p); return ; }
        		if (msg.type === 'done') {
        			finish ();
        			if (h.backend.buffer !== src || lastUndo () !== undo0) {
        				OneUp (NL ('降噪已放棄：處理期間音訊被修改', 'Noise reduction discarded: audio changed while processing'), 1800);
        				return ;
        			}
        			for (var c = 0; c < u.numberOfChannels; ++c) u.getChannelData (c).set (msg.chans[c]);
        			app.fireEvent ('StateRequestPush', { desc: t('desc.noise_rnn'), meta: [m, k], data: src });
        			AudioUtils.Replace (m, k, u);
        			app.fireEvent ('RequestSeekTo', m / h.getDuration ());
        			wavesurfer.regions.clear ();
        			h.regions.add ({ start: m, end: m + k, id: 't' });
        			OneUp (t('engine.applied_noise_rnn'));
        			return ;
        		}
        		/* 錯誤：退回同步路徑（此時音訊還沒被動過） */
        		finish ();
        		console.error ('denoise worker:', msg.message);
        		noiseRNNLegacy ();
        	};
        	wk.onerror = function ( ev ) {
        		if (finished) return ;
        		finish ();
        		console.error ('denoise worker failed to load', ev && ev.message);
        		noiseRNNLegacy ();
        	};

        	/* [修改] 傳真實取樣率：Worker 會自己轉成 48 kHz 處理再轉回（原本固定標示 44100） */
        	wk.postMessage ({ id: 1, rate: src.sampleRate || 44100, chans: chans }, bufs);
        	return true;
        }

        app.listenFor ('RequestActionFX_NoiseRNN', function () {
        	if (!q.is_ready || noise_busy) return ;
        	app.fireEvent ('RequestPause');
        	if (noiseRNNInWorker ()) return ;
        	noiseRNNLegacy ();
        });

		app.listenFor ('RequestActionFX_FadeIn', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.fade_in'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.FadeIn() );

			OneUp (t('engine.applied_fade_in'));
		});
		app.listenFor ('RequestActionFX_FadeOut', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.fade_out'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.FadeOut() );

			OneUp (t('engine.applied_fade_out'));
		});

		var fx_preview_debounce = null;
		app.listenFor ('RequestActionFX_UPDATE_PREVIEW', function ( val ) {
			if (!AudioUtils.previewing) return ;

			clearTimeout (fx_preview_debounce);
			fx_preview_debounce = setTimeout(function () {
				AudioUtils.FXPreviewUpdate ( val );
			}, 44);
		});
		app.listenFor ('RequestActionFX_TOGGLE', function ( val ) {

			if (val)
			{
				AudioUtils.FXPreviewInit (true);
				return ;
			}

			app.fireEvent ('DidTogglePreview', AudioUtils.FXPreviewToggle ());
		});
		app.listenFor ('RequestActionFX_PREVIEW_STOP', function () {
			AudioUtils.FXPreviewStop ();
			app.fireEvent ('DidStopPreview');
		});
			function seamlessRegion () {
				var region = wavesurfer.regions.list[0];
				if (!region) {
					app.fireEvent ('RequestSelect');
					region = wavesurfer.regions.list[0];
					if (!region) return ;
				}

				var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);
			if (end <= 0.002) {
				OneUp (t('engine.selection_too_short'), 1200);
				return ;
			}

			return ([ start, end ]);
		}
		app.listenFor ('RequestActionFX_PREVIEW_SeamlessLoop', function ( val ) {
			var hasSeek = val && val.seek !== undefined;
			var seek = hasSeek ? val.seek / 1 : 0;
			if (!(seek > 0)) seek = 0;
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				if (!hasSeek) return ;
			}

			var r = seamlessRegion ();
			if (!r) return ;

			AudioUtils.FXPreviewBuffer (AudioUtils.SeamlessLoop (r[0], r[1], val), seek);
			app.fireEvent ('DidStartPreview', seek);
		});
		app.listenFor ('RequestActionFX_SeamlessLoop', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
			}

			var r = seamlessRegion ();
			if (!r) return ;

			app.fireEvent('RequestPause');
			app.fireEvent ('StateRequestPush', {
				desc : t('desc.seamless_loop'),
				meta : r,
				data : wavesurfer.backend.buffer
			});

			var dims = AudioUtils.Replace (r[0], r[1], AudioUtils.SeamlessLoop (r[0], r[1], val));
			wavesurfer.regions.clear();
			wavesurfer.regions.add({ start:dims[0], end:dims[1], id:'t' });
			app.fireEvent ('RequestSeekTo', (dims[0]/wavesurfer.getDuration()));

			OneUp (t('engine.seamless_loop'));
		});
		app.listenFor ('RequestActionFX_OpenSeamlessLoop', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
			}

			var r = seamlessRegion ();
			if (!r) return ;

			var win = val && val.win;
			var loop = AudioUtils.SeamlessLoop (r[0], r[1], val && val.val ? val.val : val);
			var open = function ( fls ) {
				var id = 'loop_' + Math.random().toString(36).substring(7);
				fls.SaveSession (loop, id, 'Seamless Loop', win && function () {
					var url = window.location.href.split('?')[0].split('#')[0] + '?local=' + id;
					win.location = url;
					OneUp (t('engine.opened_seamless'), 1000);
				}, !!win);
				app.stopListeningFor ('DidOpenDB', open);
			};

			if (!app.fls) {
				win && win.close && win.close ();
				return ;
			}
			app.listenFor ('DidOpenDB', open);
			if (!app.fls.on) app.fls.Init (function ( err ) {
				if (!err) return ;
				win && win.close && win.close ();
				app.stopListeningFor ('DidOpenDB', open);
				OneUp (t('engine.could_not_open_storage'), 1400);
			});
			else app.fireEvent ('DidOpenDB', app.fls);
		});
		app.listenFor ('RequestActionFX_PREVIEW_GAIN', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Gain( val ) );

			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_GAIN', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.gain'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			handleStateInline ( start, end );
			AudioUtils.FX( start, end, AudioUtils.FXBank.Gain( val ) );

			OneUp (t('engine.applied_gain'));
		});

		app.listenFor ('RequestActionFX_PREVIEW_SPEED', function ( val ) {
			var hasSeek = val && val.seek !== undefined;
			var seek = hasSeek ? val.seek / 1 : 0;
			if (!(seek > 0)) seek = 0;
			var fxval = val && val.val !== undefined ? val.val : val;
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				if (!hasSeek) return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Speed( fxval ), seek );

			app.fireEvent ('DidStartPreview', seek);
		});

		app.listenFor ('RequestActionFX_RATE', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.rate'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);
			var duration = (region.end - region.start) / val;
			duration = q.TrimTo (duration, 3);

			handleStateInline ( start, end );

			var fx_buffer = AudioUtils.Copy ( start, end );
			var originalBuffer = wavesurfer.backend.buffer;

			var new_len    = ((duration/1) * originalBuffer.sampleRate) >> 0;
			var old_len    = ((end/1) * originalBuffer.sampleRate) >> 0;
			var stretch_ratio = new_len / old_len;

			var getOfflineAudioContext = function (channels, sampleRate, duration) {
					return new (window.OfflineAudioContext ||
					window.webkitOfflineAudioContext)(channels, duration, sampleRate);
			};
			var audio_ctx = getOfflineAudioContext (
					wavesurfer.SelectedChannelsLen,
					fx_buffer.sampleRate,
					new_len
			);

			/*
			var TimeStretcher = function(o){o=o||{};this.ws=o.windowSize||1024;this.or=o.overlapRatio||0.5;this.sw=o.seekWindowMs||30;}
			TimeStretcher.prototype.stretch=function(buf,ts){
			  if(ts<=0) throw new Error("Stretch ratio must be positive");
			  var ch=buf.numberOfChannels, sr=buf.sampleRate, il=buf.length, ol=Math.floor(il*ts),
			      out=new AudioBuffer({numberOfChannels:ch,length:ol,sampleRate:sr});
			  for(var c=0;c<ch;c++){
			    var inD=buf.getChannelData(c), outD=out.getChannelData(c), ws=this.ws,
			        ov=Math.floor(ws*this.or), hs=ws-ov, sw=Math.floor(this.sw*sr/1000),
			        win=this._hannWindow(ws), iIdx=0, oIdx=0;
			    while(oIdx<ol-ws){
			      var nIdx=Math.min(Math.floor(oIdx/ts),il-ws-sw);
			      if(iIdx>0 && Math.abs(nIdx-iIdx)>hs){
			        var ssi=Math.max(0,nIdx-sw), sei=Math.min(il-ws,nIdx+sw);
			        iIdx=this._findBestMatch(inD,iIdx+hs,ssi,sei,ws);
			      } else { iIdx=nIdx; }
			      for(var i=0;i<ws;i++){
			        if(iIdx+i<il && oIdx+i<ol)
			          outD[oIdx+i]+= inD[iIdx+i]*win[i];
			      }
			      oIdx+=hs;
			    }
			    this._normalizeOutput(outD);
			  }
			  return out;
			};
			TimeStretcher.prototype._hannWindow=function(l){var w=new Float32Array(l);for(var i=0;i<l;i++)w[i]=0.5*(1-Math.cos(2*Math.PI*i/(l-1)));return w;};
			TimeStretcher.prototype._findBestMatch=function(d,ref,s,e,ws){
			  var bp=s,be=Number.MAX_VALUE, refArr=new Float32Array(ws);
			  for(var i=0;i<ws;i++) if(ref+i<d.length) refArr[i]=d[ref+i];
			  for(var pos=s;pos<=e;pos++){
			    var err=0;
			    for(var i=0;i<ws;i+=4) {
			      if(pos+i<d.length){var diff=refArr[i]-d[pos+i];err+=diff*diff;}
			    }
			    if(err<be){be=err;bp=pos;}
			  }
			  return bp;
			};
			TimeStretcher.prototype._normalizeOutput=function(d){
			  var m=0; for(var i=0;i<d.length;i++) m=Math.max(m,Math.abs(d[i]));
			  if(m>1){var g=0.95/m; for(var i=0;i<d.length;i++) d[i]*=g;}
			};*/
			var stretchAudio = function (input_buffer, sampleRate, stretchRatio) {

			  let channels_len = input_buffer.numberOfChannels;
			  let samples = [ input_buffer.getChannelData(0) ];
			  for (let i = 1; i < channels_len; ++i) {
			  	samples.push ( input_buffer.getChannelData(i) );
			  }

			  let grainDurationSec = 0.05;
			  const analysisHopSec = 0.025;
			  const desiredOverlap = 0.5;
			  const synthesisHopSec = analysisHopSec * stretchRatio;

			  if (stretchRatio > 1) {
			    grainDurationSec = synthesisHopSec / (1 - desiredOverlap);
			  }

			  const grainSize = Math.floor(grainDurationSec * sampleRate);
			  const analysisHop = Math.floor(analysisHopSec * sampleRate);
			  const synthesisHop = Math.floor(synthesisHopSec * sampleRate);

			  const window = new Float32Array(grainSize);
			  for (let i = 0; i < grainSize; i++) {

			    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
			  }

			  const numGrains = Math.floor((samples[0].length - grainSize) / analysisHop);
			  const outputLength = synthesisHop * numGrains + grainSize;
			  let output = [ new Float32Array(outputLength) ];
			  for (let i = 1; i < channels_len; ++i) {
			  	output.push ( new Float32Array(outputLength) );
			  }

			  let inputIndex = 0;
			  let outputIndex = 0;
			  for (let n = 0; n < numGrains; ++n) {

			    for (let i = 0; i < grainSize; ++i) {
			    	for (let j = 0; j < channels_len; ++j) {
			      		output[j][outputIndex + i] += samples[j][inputIndex + i] * window[i];
			      	}
			    }
			    inputIndex += analysisHop;
			    outputIndex += synthesisHop;
			  }

			  return output;
			};

			var filter = [];

				const stretchedSamples = stretchAudio(fx_buffer, fx_buffer.sampleRate, stretch_ratio);

				const newBuffer = audio_ctx.createBuffer(stretchedSamples.length, stretchedSamples[0].length, fx_buffer.sampleRate);

				for (let i = 0; i < stretchedSamples.length; ++i) {
					newBuffer.copyToChannel(stretchedSamples[i], i);
				}

				var source = audio_ctx.createBufferSource ();
				source.buffer = newBuffer;
				source.connect ( audio_ctx.destination );
				source.start ();

			q.in_fx = true;
			app.ui.InteractionHandler.on = true;

			var offline_callback = function( rendered_buffer ) {
				AudioUtils.Replace (start, end, rendered_buffer);

				wavesurfer.regions.clear();
				wavesurfer.regions.add({
					start:start,
					end: start + duration,
					id:'t'
				});

				app.fireEvent ('RequestSeekTo', (start/wavesurfer.getDuration()));

				OneUp (t('engine.applied_rate'));

				if (filter.length > 0) {
					for (var i = 0; i < filter.length; ++i) filter[i].disconnect ();
				} else filter && filter.disconnect && filter.disconnect ();

				rendered_buffer = fx_buffer = filter = null;
				source.disconnect ();

				q.in_fx = false;
				app.ui.InteractionHandler.on = false;
			};

			var offline_renderer = audio_ctx.startRendering();
			if (offline_renderer)
				offline_renderer.then( offline_callback ).catch(function(err) {
					console.error('Rendering failed: ' + err);
				});
			else
				audio_ctx.oncomplete = function ( e ) {
					offline_callback ( e.renderedBuffer );
				};
		});

		app.listenFor ('RequestActionFX_PREVIEW_RATE', function ( val ) {
			if (!q.is_ready) return ;
			if (AudioUtils.previewing) {
				AudioUtils.FXPreviewStop ();
				app.fireEvent ('DidStopPreview');
				return ;
			}

			var region = wavesurfer.regions.list[0];

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);
			if (end > 8) end = 8;
			var duration = end / val;

			var originalBuffer = wavesurfer.backend.buffer;

			var new_len    = ((duration/1) * originalBuffer.sampleRate) >> 0;
			var old_len    = ((end/1) * originalBuffer.sampleRate) >> 0;

			var stretch_ratio = new_len / old_len;

			AudioUtils.FXPreview( start, end, AudioUtils.FXBank.Rate( stretch_ratio ) );

			app.fireEvent ('DidStartPreview');
		});

		app.listenFor ('RequestActionFX_SPEED', function ( val ) {
			if (!q.is_ready) return ;

			app.fireEvent('RequestPause');

			var region = wavesurfer.regions.list[0];

			function handleStateInline ( start, end ) {
				app.fireEvent ('StateRequestPush', {
					desc : t('desc.speed'),
					meta : [ start, end ],
					data : wavesurfer.backend.buffer
				});
			}

			if (!region) {
				wavesurfer.regions.add({
					start:0.00,
					end:wavesurfer.getDuration() - 0.00,
					id:'t'
				});
				region = wavesurfer.regions.list[0];
			}

			var start = q.TrimTo (region.start, 3);
			var end = q.TrimTo ((region.end - region.start), 3);
			var selected_duration = region.end - region.start;
			var fx = AudioUtils.FXBank.Speed( val );
			var duration = fx.duration ? fx.duration (selected_duration) : selected_duration / val;
			duration = q.TrimTo (duration, 3);

			handleStateInline ( start, end );

			var fx_buffer = AudioUtils.Copy ( start, end );
			var originalBuffer = wavesurfer.backend.buffer;

			var new_len    = ((duration/1) * originalBuffer.sampleRate) >> 0;

			q.in_fx = true;
			app.ui.InteractionHandler.on = true;

			var getOfflineAudioContext = function (channels, sampleRate, duration) {
					return new (window.OfflineAudioContext ||
					window.webkitOfflineAudioContext)(channels, duration, sampleRate);
			};
			var audio_ctx = getOfflineAudioContext (
					wavesurfer.SelectedChannelsLen,
					originalBuffer.sampleRate,
					new_len
			);

			var source = audio_ctx.createBufferSource ();
			source.buffer = fx_buffer;

			var filter = fx.filter ( audio_ctx, audio_ctx.destination, source, duration );

			source.start ();

			var offline_callback = function( rendered_buffer ) {

				AudioUtils.Replace (start, end, rendered_buffer);

				wavesurfer.regions.clear();
				wavesurfer.regions.add({
					start:start,
					end: start + duration,
					id:'t'
				});

				app.fireEvent ('RequestSeekTo', (start/wavesurfer.getDuration()));

				OneUp (t('engine.applied_speed'));

				if (filter.length > 0) {
					for (var i = 0; i < filter.length; ++i) filter[i].disconnect ();
				} else filter && filter.disconnect && filter.disconnect ();

				rendered_buffer = fx_buffer = filter = null;
				source.disconnect ();

				q.in_fx = false;
				app.ui.InteractionHandler.on = false;
			};

			var offline_renderer = audio_ctx.startRendering();
			if (offline_renderer)
				offline_renderer.then( offline_callback ).catch(function(err) {
					console.error('Rendering failed: ' + err);
				});
			else
				audio_ctx.oncomplete = function ( e ) {
					offline_callback ( e.renderedBuffer );
				};
		});

		app.listenFor ('StateDidPop', function ( state, undo ) {
			if (state.type === 'mult') return ;
			if (state.type === 'mrk') return ;
			if (!q.is_ready) return ;
			app.fireEvent ('RequestPause');

			wavesurfer.regions.clear();
			wavesurfer.loadDecodedBuffer (state.data);

			if (state.cb) state.cb (undo);

			var new_durr = wavesurfer.getDuration ();
			app.fireEvent ('DidUpdateLen', new_durr);

			if (state.meta && state.meta.length > 0)
			{
				var st = Math.max (0, Math.min (new_durr, state.meta[0]/1 || 0));
				if (state.meta[1])
				{
					var en = Math.max (0, Math.min (new_durr, st + state.meta[1]/1));
					if (en > st) wavesurfer.regions.add({start:st, end:en, id:'t'});
					else app.fireEvent ('RequestSeekTo', new_durr ? st/new_durr : 0);
				}
				else
				{
					if (!new_durr) new_durr = 0.0001;
					app.fireEvent ('RequestSeekTo', (st/new_durr));
				}
			}

			if (undo) OneUp (t('mt.msg.undo') + ' ' + state.desc);
			else OneUp (t('mt.msg.redo') + ' ' + state.desc);
		});

		app.listenFor ('RequestChanToggle', function ( chan_index, force_val ) {
			if (!q.is_ready) return (false);

			if (wavesurfer.ActiveChannels.length <= chan_index) return (false);

			var oldval = wavesurfer.ActiveChannels[ chan_index ];
			var val = -1;

			if (force_val) val = force_val;
			else {
				if (oldval === 1) val = 0;
				else val = 1;
			}

			if (oldval !== val)
			{
				wavesurfer.ActiveChannels[ chan_index ] = val;
				if (val === 0) {
					--wavesurfer.SelectedChannelsLen;

					if (chan_index === 0) {
						wavesurfer.backend.gainNode2.gain.value = 0.0;
					} else {
						wavesurfer.backend.gainNode1.gain.value = 0.0;
					}
				}
				else {
					++wavesurfer.SelectedChannelsLen;

					if (chan_index === 0) {
						wavesurfer.backend.gainNode2.gain.value = 1.0;
					} else {
						wavesurfer.backend.gainNode1.gain.value = 1.0;
					}
				}

				wavesurfer.ForceDraw ();
				app.fireEvent ('DidChanToggle', chan_index, val);
			}
		});

		wavesurfer.on( 'region-updated', function () {
			if (wavesurfer.regions.list[0])
			{
				app.fireEvent ('DidCreateRegion', wavesurfer.regions.list[0]);
			}
		});
		wavesurfer.on( 'region-update-end', function () {
			app.fireEvent ('DidCreateRegion', wavesurfer.regions.list[0]);

			var start = wavesurfer.regions.list[0].start;
			if (!wavesurfer.isPlaying ())
				app.fireEvent ('RequestSeekTo', (start/wavesurfer.getDuration() ));
		});
		wavesurfer.on( 'cursorcenter', function ( e ) {
			app.fireEvent ('DidCursorCenter', e, wavesurfer.ZoomFactor);
		});

			var wave = wavesurfer.drawer.wrapper || wavesurfer.drawer.canvases[0].wave.parentNode;
			if (app.mrk) app.mrk.wave (wavesurfer, wave);

			var drag_x = 0;
			var wheel_axis = 0;
			var wheel_stamp = 0;
			var wheel_idle = 520;
			var wheel_x = 0;
			var wheel_y = 0;
			var viewport_draw_raf = 0;

			function queueViewportDraw () {
				if (viewport_draw_raf) return ;

				viewport_draw_raf = w.requestAnimationFrame (function () {
					viewport_draw_raf = 0;
					wavesurfer.ForceDraw ();
					app.fireEvent ('DidZoom', [
						wavesurfer.ZoomFactor,
						(wavesurfer.LeftProgress / wavesurfer.getDuration ()) * 100,
						wavesurfer.params.verticalZoom
					]);
				});
			}

			function waveWhere ( e ) {
				var rect = wave.getBoundingClientRect ();
				var x = typeof e.clientX === 'number' ?
					e.clientX :
					rect.left + rect.width / 2;
				var where = (x - rect.left) / Math.max (1, rect.width);
				return Math.max (0, Math.min (1, where));
			}

			function zoomAt ( factor, where ) {
				if (!q.is_ready) return ;

				var dur = wavesurfer.getDuration ();
				if (!dur) return ;
				if (where === undefined) where = 0.5;

				var old_vis = wavesurfer.VisibleDuration || dur / wavesurfer.ZoomFactor;
				var at = wavesurfer.LeftProgress + old_vis * where;
				var next = Math.max (1, wavesurfer.ZoomFactor * factor);
				var vis = dur / next;

				if (vis <= 0.5) return ;

				wavesurfer.ZoomFactor = next;
				wavesurfer.VisibleDuration = vis;
				wavesurfer.LeftProgress = at - vis * where;

				if (wavesurfer.LeftProgress + vis > dur)
					wavesurfer.LeftProgress = dur - vis;
				if (wavesurfer.LeftProgress < 0)
					wavesurfer.LeftProgress = 0;

				queueViewportDraw ();
			}

			function waveWheel ( e ) {
				if (!q.is_ready) return ;

				var info = app.wheelInfo ( e );
				/* [新增] 滾輪模式對調：Shift＋滾輪＝縮放；滾輪（以垂直量為主時）＝左右移動。
				 * 觸控板橫向滑動（水平量大於垂直量）本來就是左右移動，不受影響；Ctrl／捏合縮放不變 */
				if (app.wheelSwap && !info.pinch) {
					if (e.shiftKey) { info.y = info.x || info.y; info.x = 0; }
					else if (Math.abs (info.y) > Math.abs (info.x)) { info.x = info.y; info.y = 0; }
				}
				var now = e.timeStamp || w.performance.now ();
				e.preventDefault ();
				e.stopImmediatePropagation ? e.stopImmediatePropagation () : e.stopPropagation ();

				if (now - wheel_stamp > wheel_idle) {
					wheel_axis = 0;
					wheel_x = 0;
					wheel_y = 0;
				}
				wheel_stamp = now;

				if (info.pinch) {
					if (wheel_axis > 0) return ;
					if (!info.y) return ;
					zoomAt ( app.wheelZoomFactor ( info.y ), waveWhere ( e ) );
					return ;
				}

				var pan = info.x;
				if (!wheel_axis) {
					wheel_x += info.x;
					wheel_y += info.y;

					var ax = Math.abs (wheel_x);
					var ay = Math.abs (wheel_y);

					if (ax < 14 && ay < 14) return ;

					if (ax > 14 && ax > ay * 1.05) {
						wheel_axis = 1;
						pan = wheel_x;
						wheel_x = 0;
						wheel_y = 0;
					}
					else if (ay > 22 && ay > ax * 1.45) {
						wheel_axis = -1;
						wheel_x = 0;
						wheel_y = 0;
					}
					else return ;
				}

				if (wheel_axis > 0 && pan) {
					app.fireEvent ('RequestPan', pan);
				}
				else if (wheel_axis < 0 && info.y) {
					zoomAt ( app.wheelZoomFactor ( info.y * 0.78 ), waveWhere ( e ) );
				}
			}

			function gestureStart ( e ) {
				e.preventDefault ();
				if (wheel_axis > 0 && ((e.timeStamp || w.performance.now ()) - wheel_stamp) < wheel_idle)
					return ;
				wave._pk_scale = e.scale || 1;
			}

			function gestureChange ( e ) {
				e.preventDefault ();
				if (wheel_axis > 0 && ((e.timeStamp || w.performance.now ()) - wheel_stamp) < wheel_idle)
					return ;
				var scale = e.scale || 1;
				zoomAt ( scale / (wave._pk_scale || 1), waveWhere ( e ) );
				wave._pk_scale = scale;
			}

			var drag_move = function ( e ) {
				var diff = drag_x - e.clientX;

				app.fireEvent ('RequestPan', diff );

				drag_x = e.clientX;
			};

			wave.addEventListener ('wheel', waveWheel, {capture:true, passive:false});
			wave.addEventListener ('gesturestart', gestureStart, {passive:false});
			wave.addEventListener ('gesturechange', gestureChange, {passive:false});

		app.listenFor ('RequestZoom', function ( diff, mode ) {
			var wv = wavesurfer;

			diff *= wv.ZoomFactor;

			if (mode === -1)
			{
				var width = wv.drawer.width;
				var available_pixels = width - width/wv.ZoomFactor;
				var target = wv.ZoomFactor - 1;
				if (target <= 0) return ;

				 var old_zoomfactor = wv.ZoomFactor;
				 wv.ZoomFactor += (diff*target)/available_pixels;
				 if (wv.ZoomFactor < 1) wv.ZoomFactor = 1;

				 var new_vis_dur = wv.getDuration() / wv.ZoomFactor;

				 if (new_vis_dur <= 0.5)
				 {
				 	wv.ZoomFactor = old_zoomfactor;
				 	return ;
				 }

				 wv.VisibleDuration = new_vis_dur;

				var time_moved = wv.VisibleDuration * (diff / wv.drawer.width);
				wv.LeftProgress += time_moved;

				if (wv.LeftProgress + wv.VisibleDuration >= wv.getDuration ())
				{
					wv.LeftProgress = wv.getDuration () - wv.VisibleDuration;
				}
				else if (wv.LeftProgress < 0) {
					wv.LeftProgress = 0;
				}
			}
			else if (mode === 1)
			{
				var width = wv.drawer.width;
				var available_pixels = width - width/wv.ZoomFactor;
				var target = wv.ZoomFactor - 1;
				if (target <= 0) return ;

				var old_factor = wv.ZoomFactor;
				wv.ZoomFactor -= (diff*target)/available_pixels;
				if (wv.ZoomFactor < 1) wv.ZoomFactor = 1;
				var temp = wv.getDuration() / wv.ZoomFactor;
				if (temp + wv.LeftProgress > wv.getDuration()) {
					wv.ZoomFactor = old_factor;
				}
				else
				{
					if (temp <= 0.5)
					{
						wv.ZoomFactor = old_factor;
						return ;
					}

					wv.VisibleDuration = temp;
				}

			}

				queueViewportDraw ();
			});

			app.listenFor ('RequestPan', function( diff, mode ) {
				var wv = wavesurfer;

				if (mode === 1) diff *= wv.ZoomFactor;
				else if (mode === 2) {
					var time_moved = wv.getDuration() * (diff / wv.drawer.width);
						wv.LeftProgress = time_moved;

					queueViewportDraw ();
					return ;
					}

				if (wv.ZoomFactor > 0)
				{

				var time_moved = wv.VisibleDuration * (diff / wv.drawer.width);
				wv.LeftProgress += time_moved;

				if (wv.LeftProgress + wv.VisibleDuration >= wv.getDuration ())
				{
					wv.LeftProgress = wv.getDuration () - wv.VisibleDuration;
				}
				else if (wv.LeftProgress < 0) {
					wv.LeftProgress = 0;
				}

					queueViewportDraw ();
				}
			});

			/* [新增] 直接指定畫面範圍（重新整理後還原縮放用）：left＝畫面最左邊的時間（秒）、vis＝畫面涵蓋的長度（秒） */
			app.listenFor ('RequestViewSet', function ( left, vis ) {
				var wv = wavesurfer, dur = wv.getDuration ();
				if (!q.is_ready || !dur) return ;
				vis = +vis;
				if (!( vis > 0.5 ) || vis >= dur) return ;
				wv.ZoomFactor = dur / vis;
				wv.VisibleDuration = vis;
				wv.LeftProgress = Math.max (0, Math.min (dur - vis, +left || 0));
				queueViewportDraw ();
			});

		/* [新增] 手型拖曳：中鍵、或 Alt＋左鍵，按住拖曳＝左右移動畫面（原本只有右鍵）。
		 * 用捕捉階段先攔下，避免同時拉出選取範圍或移動播放游標；按住 Alt 時游標變成手型。 */
		function grabEnd () {
			document.removeEventListener ('mouseup', grabEnd, true);
			document.removeEventListener ('mousemove', drag_move);
			if (wave.className === 'pk_grabbing') {
				wave.className = alt_down ? 'pk_grab_ready' : '';
				setTimeout (function () { wavesurfer.Interacting &= ~(1 << 1); }, 20);
			}
		}
		var alt_down = false;
		function altSync ( v ) {
			if (v === alt_down) return ;
			alt_down = v;
			if (wave.className === '' || wave.className === 'pk_grab_ready') wave.className = v ? 'pk_grab_ready' : '';
		}
		window.addEventListener ('keydown', function ( e ) { if (e.key === 'Alt') altSync ( true ); }, true);
		window.addEventListener ('keyup', function ( e ) { if (e.key === 'Alt') altSync ( false ); }, true);
		window.addEventListener ('blur', function () { altSync ( false ); });
		wave.addEventListener ('mousedown', function ( e ) {
			if (!( e.which === 2 || ( e.which === 1 && e.altKey ) )) return ;
			e.preventDefault ();
			e.stopImmediatePropagation ();
			wavesurfer.Interacting |= (1 << 1);
			drag_x = e.clientX;
			wave.className = 'pk_grabbing';
			document.addEventListener ('mousemove', drag_move, false);
			document.addEventListener ('mouseup', grabEnd, true);
		}, true);

		wave.addEventListener ('mousedown', function( e ) {
			if (e.which === 3) {
				e.preventDefault();

				wavesurfer.Interacting |= (1 << 1);

				drag_x = e.clientX;
				wave.className = 'pk_grabbing';

				document.addEventListener ('mousemove', drag_move, false);
				return (false);
			} else {
				app.fireEvent ('MouseDown');
				app.fireEvent ('RequestChanToggle', 0, 1);
				app.fireEvent ('RequestChanToggle', 1, 1);
			}
		}, false);
		wave.addEventListener ('mouseleave', function( e ) {
			document.removeEventListener ('mousemove', drag_move);

			if (wave.className !== '')
			{
				wave.className = '';
				setTimeout(function () {
					wavesurfer.Interacting &= ~(1 << 1);
				}, 20);

			}
		}, false);
		wave.addEventListener ('mouseup', function( e ) {
			if (e.which === 3)
			{
				if (wave.className !== '')
				{
					wave.className = '';
					setTimeout(function () {
						wavesurfer.Interacting &= ~(1 << 1);
					}, 20);
				}
				document.removeEventListener ('mousemove', drag_move);
			}
		}, false);

		app.fireEvent ('RequestResize');

		/* [新增] 跟隨方式：置中（原本）／翻頁式。記在 localStorage（pk_follow_page） */
		try { wavesurfer.FollowPage = w.localStorage.getItem ('pk_follow_page') === '1' ? 1 : 0; } catch (e) {}
		app.listenFor ('RequestViewFollowModeToggle', function () {
			wavesurfer.FollowPage = wavesurfer.FollowPage ? 0 : 1;
			try { w.localStorage.setItem ('pk_follow_page', wavesurfer.FollowPage ? '1' : '0'); } catch (e) {}
			if (!wavesurfer.FollowCursor) {		/* 跟隨游標沒開時，選了跟隨方式就順便打開 */
				wavesurfer.FollowCursor = 1;
				app.fireEvent ( 'DidViewFollowCursorToggle', 1 );
			}
			app.fireEvent ( 'DidViewFollowModeToggle', !!wavesurfer.FollowPage );
		});
		app.listenFor ('RequestViewFollowCursorToggle', function () {
			var val = !wavesurfer.FollowCursor;
			wavesurfer.FollowCursor = val;

			if (val && q.is_ready) {
				wavesurfer.CursorCenter ();
			}

			app.fireEvent ( 'DidViewFollowCursorToggle', val );
		});
		app.listenFor ('RequestViewPeakSeparatorToggle', function () {
			if (!q.is_ready) return ;

			var val = !wavesurfer.params.limits ;
			wavesurfer.params.limits = val;

			wavesurfer.ForceDraw ();

			app.fireEvent ( 'DidViewPeakSeparatorToggle', val );
		});
		app.listenFor ('RequestSnapSelDrag', function () {
			snap_sel = !snap_sel;
			wavesurfer.SnapTime = snap_sel ? snapTime : null;
			if (w.localStorage) w.localStorage.pk_snapzc = snap_sel ? '1' : '0';
			OneUp (snap_sel ? t('engine.zero_cross_on') : t('engine.zero_cross_off'), 900);
			app.fireEvent ( 'DidSnapSelDrag', snap_sel );
		});

		app.listenFor ('RequestViewTimelineToggle', function () {
			var val = !wavesurfer.params.timeline ;
			wavesurfer.params.timeline = val;

			if (q.is_ready) wavesurfer.ForceDraw ();

			app.fireEvent ( 'DidViewTimelineToggle', val );
		});

		app.listenFor ('RequestViewCenterToCursor', function () {
			if (!q.is_ready) return ;
			wavesurfer.CursorCenter ();
		});

		app.listenFor ('RequestZoomUI', function (type, val) {
			if (!q.is_ready) return ;

			if (type === 0) {
				wavesurfer.ResetZoom ();
				return ;
			}

			if (type === 'h') {
				/* [修改] 以游標（播放線）位置為中心縮放；游標不在目前畫面內才退回以畫面中央為中心 */
				var zw = 0.5;
				try {
					var zdur = wavesurfer.getDuration (), zvis = wavesurfer.VisibleDuration;
					if (zdur > 0 && zvis > 0) {
						var zp = (wavesurfer.backend.getPlayedPercents () * zdur - wavesurfer.LeftProgress) / zvis;
						if (zp >= 0 && zp <= 1) zw = Math.max (0.001, zp);	/* SetZoom 把 0 當成「沒指定」，所以至少給一個很小的值 */
					}
				} catch (e) {}
				wavesurfer.SetZoom ( zw, val );
			}

			if (type === 'v') {
				wavesurfer.SetZoomVertical ( val );
			}
		});

		this.ID3 = function ( arraybuffer ) {
			var tags = null;

            var bytes = new Uint8Array( arraybuffer );
            if (bytes.length < 64) {
            	app.fireEvent ('RequestActionID3', 1, tags);
            	return tags;
            }

            if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
				tags = ID3v2.ReadTags ( arraybuffer );
				if (tags) {
					tags._type = 'mp3';
				}

            }
            else if (bytes[4] === 102 && bytes[5] === 116 && bytes[6] === 121 &&
                bytes[7] === 112 && bytes[8] === 77 && bytes[9] === 52) {

                tags = ID4.ReadTags ( arraybuffer );
				if (tags) {
					tags._type = 'm4a';
				}

            }
            bytes = null;

            app.fireEvent ('RequestActionID3', 1, tags);

            return (tags);
		};

	};

	PKAE._deps.engine = PKEng;

})( window, document, PKAudioEditor );
