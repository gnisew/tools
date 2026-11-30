(function ( w, d, PKAE ) {
	'use strict';

	var db;
	var db_name    = 'soundit';
	var db_version = 1;

	var compressors = {
		'l4z' : {
			ready: false,
			loading: false,
			compress: null,
			decompress: null,
			init : function ( callback ) {

				var q = this;
				q.loading = true;

				var lz4BlockWASM;

				lz4BlockCodec.createInstance('wasm').then(instance => {
				    lz4BlockWASM = instance;

				    q.ready = true;
				    q.loading = false;
				    q.compress = function( input, offset ) {
				    	if (!lz4BlockWASM) {
				    		if (input instanceof ArrayBuffer)
				    			return new Uint8Array(input);
				    		else
				    			return input;
				    	}

			    		return lz4BlockWASM.encodeBlock(input, 0);
					};
				    q.decompress = function( input, offset, size ) {
				    	if (!lz4BlockWASM) {
				    		if (input instanceof ArrayBuffer)
				    			return new Uint8Array(input);
				    		else
				    			return input;
				    	}

			    		return lz4BlockWASM.decodeBlock(input, 0, size);
					};

					callback && callback ();
				});

			}
		}
	};

	var compression = 'l4z';

	function SaveLocal ( app ) {
		var q = this;
		q.on = false;

		this.Init = function ( callback ) {
			if (q.on) {
				callback && callback ();
				return ;
			}

			if (!window.indexedDB) {
				callback && callback ('err');
				return ;
			}

			var request = indexedDB.open (db_name, db_version);

			request.onerror = function(e) {
				callback && callback ('err');

			};

			request.onupgradeneeded = function(e) {
				var db = e.target.result;
				db.createObjectStore('sessions', {keyPath:'id'});
			};

			request.onsuccess = function(e) {
				db = e.target.result;

				db.onerror = function( e ) {
					console.error ( 'IndexedDB error:', e );
				};

				setTimeout(function() {
					q.on = true;

					callback && callback ();
					app.fireEvent ('DidOpenDB', q);
				},120);
			};
		};

		this.SaveSession = function ( buffer, id, name, callback, quiet ) {
			var q = this;

			var comp = compressors[ compression ];
			if (!comp.loading && !comp.ready) {
				comp.init (function() {
					q.SaveSession (buffer, id, name, callback, quiet);
				});

				return ;
			}

			var chans = buffer.numberOfChannels;
			var arr_buffs = [];
			var arr_buffs2 = [];
			var arr;
			var tmp;

			var sample_rate = buffer.sampleRate;

			for (var i = 0; i < chans; ++i) {
				arr = buffer.getChannelData ( i );

				arr_buffs2.push (arr.buffer.byteLength);
				tmp = comp.compress ( arr.buffer, 0);
				arr_buffs.push ( tmp.buffer.slice (tmp.byteOffset, tmp.byteLength + tmp.byteOffset));
			}

			tmp = null;

			var ob = {
				id : id,
				name: name,
				created: new Date().getTime(),
				data: arr_buffs,
				data2: arr_buffs2,
				durr: buffer.duration.toFixed(3)/1,
				chans: chans,
				comp: compression,
				thumb: PKAudioEditor.engine.GetWave (buffer),
				samplerate: sample_rate,
				markers: app.mrk ? app.mrk.serEd () : [],
				env: app.envui && app.envui.serialize ? app.envui.serialize () : null	/* [新增] 波封控制點；載入草稿時由 engine.LoadDB 還原 */
			};

			var trans = db.transaction(['sessions'], 'readwrite');
			var addReq = trans.objectStore('sessions').add(ob);

			addReq.onerror = function(e) {
				app.fireEvent ('ErrorDB', e);

				console.error('error storing data');
				console.error(e);
			};

			trans.oncomplete = function ( e ) {
				if (!quiet) app.fireEvent ('DidStoreDB', ob, e );
				callback && callback (ob, e);

			};
		};

		this.GetSession = function ( id, callback ) {
			var trans = db.transaction(['sessions'], 'readonly');

			var req = trans.objectStore('sessions').get(id);

			req.onsuccess = function(e) {

				var record = e.target.result;

				if (record && record.comp)
				{
					var comp = compressors[ compression ];
					if (!comp.loading && !comp.ready) {
						comp.init (function() {

							var data_arr = [];
							var tmp = null;

							for (var i = 0; i < record.data.length; ++i) {
								tmp = comp.decompress (record.data[i], 0, record.data2[i]);
								data_arr.push (
									tmp.buffer.slice (tmp.byteOffset, tmp.byteLength + tmp.byteOffset)
								);
							}

							tmp = null;
							record.data = data_arr;

							callback && callback ( record );
						});

						return ;
					}

					var data_arr = [];
					var tmp = null;

					for (var i = 0; i < record.data.length; ++i) {
						tmp = comp.decompress (record.data[i], 0, record.data2[i]);
						data_arr.push (
							tmp.buffer.slice (tmp.byteOffset, tmp.byteLength + tmp.byteOffset)
						);
					}

					tmp = null;
					record.data = data_arr;
				}

				callback && callback ( record );
			};
		};

		this.DelSession = function ( id, callback ) {
			var trans = db.transaction(['sessions'], 'readwrite');

			var req = trans.objectStore('sessions').delete (id);
			req.onsuccess = function (e) {
				callback && callback ( id );
			};
		};

		this.ListSessions = function ( callback ) {
			var trans = db.transaction(['sessions'], 'readonly');
			var object_store = trans.objectStore('sessions');
			var req = object_store.openCursor();
			var ret = [];

			req.onerror = function(event) {
			   console.error("error fetching data");
			};
			req.onsuccess = function(event) {
			   var cursor = event.target.result;
			   if (cursor) {

			       var value = cursor.value;

			       if (value.id !== '__auto__') ret.push (value);
			       cursor.continue();
			   }
			   else {
					var rr = ret.sort(function compare( a, b ) {
						  if ( a.created > b.created ){
						    return -1;
						  }
						  if ( a.created < b.created ){
						    return 1;
						  }
						  return 0;
					});

					callback && callback (rr);

			   }
			};
		};


		/* ===== 自動保存／自動還原（單軌）=====
		 * 以固定 id '__auto__' 存進 IndexedDB；不會出現在「本機草稿」清單。 */
		var AUTO_ID = '__auto__';

		this.AutoSave = function ( buffer, markers, callback ) {
			var q = this;
			if (!q.on || !db) { callback && callback (false); return ; }

			var comp = compressors[ compression ];
			if (!comp.ready) {
				if (!comp.loading) comp.init (function () { q.AutoSave (buffer, markers, callback); });
				else callback && callback (false);
				return ;
			}

			try {
				var arr_buffs = [], arr_buffs2 = [], tmp;
				for (var i = 0; i < buffer.numberOfChannels; ++i) {
					var arr = buffer.getChannelData ( i );
					arr_buffs2.push (arr.buffer.byteLength);
					tmp = comp.compress ( arr.buffer, 0 );
					arr_buffs.push ( tmp.buffer.slice (tmp.byteOffset, tmp.byteLength + tmp.byteOffset));
				}

				var ob = {
					id : AUTO_ID,
					name: 'autosave',
					created: new Date().getTime(),
					data: arr_buffs,
					data2: arr_buffs2,
					durr: buffer.duration.toFixed(3)/1,
					chans: buffer.numberOfChannels,
					comp: compression,
					thumb: '',
					samplerate: buffer.sampleRate,
					markers: markers || []
				};

				var trans = db.transaction(['sessions'], 'readwrite');
				trans.objectStore('sessions').put (ob);
				trans.oncomplete = function () { callback && callback (true); };
				trans.onerror = trans.onabort = function () { callback && callback (false); };
			}
			catch (err) {
				callback && callback (false);
			}
		};

		this.ClearAuto = function ( callback ) {
			try {
				var trans = db.transaction(['sessions'], 'readwrite');
				trans.objectStore('sessions').delete (AUTO_ID);
				trans.oncomplete = function () { callback && callback (); };
			} catch (err) { callback && callback (); }
		};

		(function autoInit ( q ) {
			var last_buf = null, last_mk = '', busy = false, restored = false;

			function mtOn () {
				return !!(app.multitrack && app.multitrack.IsOn && app.multitrack.IsOn ());
			}
			function mkJSON () {
				try { return JSON.stringify (app.mrk ? app.mrk.serEd () : []); } catch (e) { return ''; }
			}
			function msg ( key, fb ) {
				try {
					var s = PKLocale.t ( key );
					return s && s !== key ? s : fb;
				} catch (e) { return fb; }
			}

			/* ===== [新增] 記住播放位置 =====
			 * localStorage 'pk_pos'：{ files:{ 檔案識別碼:{t,d,ts} }, auto:{t,d,ts} }
			 * files 對應「從電腦載入 / 網址」的檔案；auto 對應自動還原的工作階段。
			 * 以長度 d 比對（差 0.5 秒內才還原），避免同名但不同內容的檔案跳到錯的位置。 */
			var POS_KEY = 'pk_pos', POS_MAX = 40;
			var cur_key = null, pending_auto = null, armed = false, applying = false, last_sig = '';

			function posRead () {
				try {
					var o = JSON.parse ( w.localStorage.getItem ( POS_KEY ) || '{}' );
					o.files = o.files || {};
					return o;
				} catch (e) { return { files: {} }; }
			}
			function posWrite ( o ) {
				try {
					var ks = Object.keys ( o.files );
					if (ks.length > POS_MAX) {
						ks.sort (function ( a, b ) { return o.files[ a ].ts - o.files[ b ].ts; });
						for (var i = 0; i < ks.length - POS_MAX; ++i) delete o.files[ ks[ i ] ];
					}
					w.localStorage.setItem ( POS_KEY, JSON.stringify ( o ) );
				} catch (e) {}
			}
			function posWS () {
				var e = app.engine;
				return e && e.is_ready && e.wavesurfer && e.wavesurfer.backend && e.wavesurfer.backend.buffer ? e.wavesurfer : null;
			}
			function fmtTime ( s ) {
				s = Math.floor ( s );
				var h = Math.floor ( s / 3600 ), m = Math.floor ( s % 3600 / 60 ), sec = s % 60;
				return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
			}
			function savePos () {
				if (!armed || applying || mtOn ()) return ;
				var ws = posWS ();
				if (!ws) return ;
				var t = ws.getCurrentTime (), dur = ws.getDuration ();
				/* [新增] 畫面縮放範圍（有放大才記）與選取範圍（有選取才記） */
				var v = null, sl = null, rg = ws.regions && ws.regions.list && ws.regions.list[ 0 ];
				if (ws.ZoomFactor > 1.001 && ws.VisibleDuration > 0) v = [ +(+ws.LeftProgress || 0).toFixed (3), +(+ws.VisibleDuration).toFixed (3) ];
				if (rg && rg.end > rg.start) sl = [ +rg.start.toFixed (3), +rg.end.toFixed (3) ];
				var sig = cur_key + '|' + t.toFixed (1) + '|' + dur.toFixed (1) + '|' + (v ? v.join (',') : '') + '|' + (sl ? sl.join (',') : '');
				if (sig === last_sig) return ;
				last_sig = sig;
				var o = posRead ();
				var rec = ((t >= 3 && t <= dur - 3) || v || sl) ? { t: +t.toFixed (2), d: +dur.toFixed (2), ts: Date.now () } : null;
				if (rec && v) rec.v = v;
				if (rec && sl) rec.s = sl;
				if (cur_key) { if (rec) o.files[ cur_key ] = rec; else delete o.files[ cur_key ]; }
				if (rec) o.auto = rec; else delete o.auto;
				posWrite ( o );
			}
			/* [修改] 除了播放位置，也還原選取範圍與畫面縮放（rec.s＝[起,迄]、rec.v＝[畫面最左,畫面長度]，單位秒） */
			function applyPos ( rec ) {
				var ws = posWS ();
				if (!ws || !rec) return ;
				var dur = ws.getDuration ();
				if (Math.abs ( rec.d - dur ) > 0.5) return ;
				var s = rec.s, v = rec.v, tOk = rec.t >= 3 && rec.t <= dur - 3;
				if (!( s instanceof Array && s.length === 2 && s[ 0 ] >= 0 && s[ 1 ] > s[ 0 ] && s[ 1 ] <= dur + 0.01 )) s = null;
				if (!( v instanceof Array && v.length === 2 && v[ 1 ] > 0.5 && v[ 1 ] < dur )) v = null;
				if (!tOk && !s && !v) return ;
				applying = true;
				if (s) app.fireEvent ('RequestSelect', false, [ s[ 0 ], Math.min ( dur, s[ 1 ] ) ]);		/* 選取會把游標移到起點，所以游標、畫面放在後面再處理 */
				setTimeout (function () {
					try {
						if (tOk) app.fireEvent ('RequestSeekTo', rec.t / dur);
						else if (s) app.fireEvent ('RequestSeekTo', s[ 0 ] / dur);
						if (v) app.fireEvent ('RequestViewSet', v[ 0 ], v[ 1 ]);
					} catch (e) { console.error (e); }
					applying = false;
					last_sig = '';
				}, 40);
				if (tOk && typeof OneUp === 'function') {
					var m = PKLocale.t ('pos.resumed', { time: fmtTime ( rec.t ) });
					OneUp ( m && m !== 'pos.resumed' ? m : 'Resumed at ' + fmtTime ( rec.t ), 1800 );
				}
			}

			/* 檔案載入完成後（engine 會先 seek 到 0），稍後再跳到上次的位置 */
			app.listenFor ('DidLoadFile', function () {
				if (mtOn ()) return ;
				var key = app.engine && app.engine.file_key;
				if (app.engine) app.engine.file_key = null;
				cur_key = key || null;
				var rec = null;
				if (pending_auto) { rec = pending_auto; pending_auto = null; }
				else if (key) rec = posRead ().files[ key ];
				/* [新增] 一般載入檔案（有 file_key）：用檔案識別碼找上次的波封；自動還原／草稿走 LoadDB 預約，這裡 erec 會是空的 */
				var erec = key ? envRead ().files[ key ] : null;
				armed = false;
				last_sig = '';
				setTimeout (function () {
					applyPos ( rec );
					applyEnv ( erec );
					armed = true;
					last_env_sig = '';
					saveEnv ();	/* 載入完成後，用目前的狀態覆寫一次（換了檔案就清掉舊的 auto） */
				}, 80);
			});
			setInterval ( savePos, 2500 );
			w.addEventListener ('pagehide', savePos);
			w.addEventListener ('visibilitychange', function () {
				if (d.visibilityState === 'hidden') savePos ();
			});

			/* ===== [新增] 記住波封（重新整理後還原控制點）=====
			 * 標記跟著音訊存在自動保存（IndexedDB）裡；波封原本沒存，所以重新整理後點會消失。
			 * 做法比照上面的播放位置：localStorage 'pk_env'：{ files:{ 檔案識別碼:rec }, auto:rec }
			 *   rec = { d:長度, ts, p:[[時間,增益]…], u:波封/原音, l:顯示線 }（格式同 app.envui.serialize，多了 d、ts）
			 * 只存很小的一份資料，不必重存整段音訊，所以編輯後馬上存（延遲 0.4 秒），播放中、尚未自動保存時重新整理也不會丟。
			 * 要等載入／還原完成（armed）才開始寫，避免開頁面時的清除動作蓋掉還沒讀的紀錄。 */
			var ENV_KEY = 'pk_env', ENV_MAX = 40, last_env_sig = '', env_t = 0;

			function envRead () {
				try {
					var o = JSON.parse ( w.localStorage.getItem ( ENV_KEY ) || '{}' );
					o.files = o.files || {};
					return o;
				} catch (e) { return { files: {} }; }
			}
			function envWrite ( o ) {
				try {
					var ks = Object.keys ( o.files );
					if (ks.length > ENV_MAX) {
						ks.sort (function ( a, b ) { return o.files[ a ].ts - o.files[ b ].ts; });
						for (var i = 0; i < ks.length - ENV_MAX; ++i) delete o.files[ ks[ i ] ];
					}
					w.localStorage.setItem ( ENV_KEY, JSON.stringify ( o ) );
				} catch (e) {}
			}
			function saveEnv () {
				if (env_t) { clearTimeout ( env_t ); env_t = 0; }
				if (!armed || applying || mtOn ()) return ;
				var ws = posWS ();
				if (!ws) return ;
				var u = app.envui, st = u && u.serialize ? u.serialize () : null, dur = ws.getDuration ();
				var sig = cur_key + '|' + dur.toFixed (1) + '|' + (st ? JSON.stringify ( st ) : '');
				if (sig === last_env_sig) return ;
				last_env_sig = sig;
				var o = envRead (), rec = st ? { d: +dur.toFixed (2), ts: Date.now (), p: st.p, u: st.u, l: st.l } : null;
				if (cur_key) { if (rec) o.files[ cur_key ] = rec; else delete o.files[ cur_key ]; }
				if (rec) o.auto = rec; else delete o.auto;
				envWrite ( o );
			}
			function saveEnvLater () {
				if (env_t) return ;
				env_t = setTimeout (function () { env_t = 0; saveEnv (); }, 400);
			}
			/* 檔案長度相符（差 0.5 秒內）才還原，避免同名但不同內容的檔案套到錯的波封 */
			function applyEnv ( rec ) {
				var ws = posWS ();
				if (!ws || !rec || !app.envui || !app.envui.restore) return ;
				if (Math.abs ( rec.d - ws.getDuration () ) > 0.5) return ;
				applying = true;
				try { app.envui.restore ( rec ); } catch (e) { console.error (e); }
				applying = false;
			}
			app.listenFor ('DidEnvelopeEdit', saveEnvLater);
			app.listenFor ('DidEnvelopeState', saveEnvLater);
			app.listenFor ('DidUpdateLen', saveEnvLater);	/* 長度變了，記錄裡的長度也要跟著更新 */
			w.addEventListener ('pagehide', saveEnv);
			w.addEventListener ('visibilitychange', function () {
				if (d.visibilityState === 'hidden') saveEnv ();
			});

			function tick () {
				if (busy || !restored) return ;
				var e = app.engine;
				if (!e || !e.is_ready || !e.wavesurfer) return ;
				var ws = e.wavesurfer;
				var buf = ws.backend && ws.backend.buffer;
				if (!buf || mtOn () || e.in_fx) return ;
				if (ws.isPlaying && ws.isPlaying ()) return ;
				if (app.rec && app.rec.isActive && app.rec.isActive ()) return ;
				if (e.FXPreviewHost && e.FXPreviewHost.previewing) return ;

				var mk = mkJSON ();
				if (buf === last_buf && mk === last_mk) return ;

				busy = true;
				q.Init (function ( err ) {
					if (err) { busy = false; return ; }
					q.AutoSave (buf, app.mrk ? app.mrk.serEd () : [], function ( ok ) {
						busy = false;
						if (ok) { last_buf = buf; last_mk = mk; }
					});
				});
			}

			/* [新增] 重新整理前在多軌模式、且有多軌自動儲存：交給多軌還原（直接回多軌），單軌不要搶著還原 */
			function restore () {
				if (w.location.href.indexOf ('local=') !== -1) { restored = true; return ; }
				var m = app.multitrack;
				if (m && m.WasInMultitrack && m.WasInMultitrack () && m.HasAutoSession) {
					m.HasAutoSession ( function ( has ) {
						if (has) restored = true;
						else restoreSingle ();
					});
					return ;
				}
				restoreSingle ();
			}

			function restoreSingle () {

				q.Init (function ( err ) {
					if (err) { restored = true; return ; }
					q.GetSession (AUTO_ID, function ( rec ) {
						try {
							if (rec && rec.id === AUTO_ID && rec.data && rec.data.length &&
								app.engine && !app.engine.is_ready && !mtOn ())
							{
								var ap = posRead ().auto;
								pending_auto = ap && Math.abs ( ap.d - rec.durr ) <= 0.5 ? ap : null;
								/* [新增] 波封：自動保存的紀錄不含波封，改從 localStorage 補上（長度相符才還原），交給 LoadDB 預約還原 */
								var ea = envRead ().auto;
								rec.env = ea && Math.abs ( ea.d - rec.durr ) <= 0.5 ? ea : null;
								app.engine.LoadDB ( rec );
								/* 保險：若 LoadDB 沒觸發 DidLoadFile，仍要還原位置並啟用記錄 */
								setTimeout (function () {
									if (pending_auto) { var r0 = pending_auto; pending_auto = null; applyPos ( r0 ); }
									armed = true;
								}, 700);
								if (typeof OneUp === 'function')
									OneUp (msg ('autosave.restored', 'Restored previous session'), 1600);
							}
						} catch (e) { console.error (e); }
						restored = true;
					});
				});
			}

			setTimeout ( restore, 500 );
			setInterval ( tick, 3000 );
			w.addEventListener ('visibilitychange', function () {
				if (d.visibilityState === 'hidden') tick ();
			});
		})( this );
	};

	PKAudioEditor._deps.fls = SaveLocal;

})( window, document, PKAudioEditor );


