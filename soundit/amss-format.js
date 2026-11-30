(function ( w, d, PKAE ) {
	'use strict';

	/* ======================================================================
	 * [新增] 音訊來源登記（PKAudioEditor._deps.audioSrc）
	 *   匯入音訊時記下「原始檔案位元組」（mp3、wav、flac…），存專案時直接放進去，不必存解碼後的取樣（大 10 倍以上）。
	 *   沒有原檔的音訊（套用效果、剪貼、錄音後的新緩衝）則在存專案時編成 FLAC（16 位元無損）存入，結果也會登記起來，
	 *   之後自動儲存同一份音訊不必重編。
	 *   登記用 WeakMap（AudioBuffer → 資料），緩衝被丟掉就自動釋放。每筆附一份「指紋」（均勻取樣的取樣值）：
	 *   取用時若緩衝內容已被就地改過，指紋對不上，就當作沒有來源（退回 FLAC／原始取樣），避免存到過期內容。
	 * ====================================================================== */
	var SRC = typeof WeakMap === 'function' ? new WeakMap () : null;
	function fingerprint ( b ) {
		var n = b.length, nch = Math.min (2, b.numberOfChannels), out = [n, b.numberOfChannels, b.sampleRate];
		for (var c = 0; c < nch; ++c) {
			var d = b.getChannelData ( c );
			for (var i = 0; i < 2048; ++i) out.push ( d[ Math.min (n - 1, Math.floor (i * n / 2048)) ] );
			out.push ( d[ n - 1 ] );
		}
		return out;
	}
	function sameFp ( a, b ) {
		if (a.length !== b.length) return false;
		for (var i = 0; i < a.length; ++i) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false;
		return true;
	}
	/* [新增] 精簡專案用的「找不到原檔」登記：占位緩衝（靜音、低取樣率）→ { link, ch, rate, len, name }。
	 * 存專案時，這種緩衝不能編碼（內容是靜音），只能把當初的連結資訊原樣寫回去 */
	var MISS = typeof WeakMap === 'function' ? new WeakMap () : null;

	/* [新增] 原檔指紋：整個檔案的位元組雜湊（兩組 32 位元，每次讀 4 位元組，200 MB 約半秒；不分瀏覽器、同步計算）。
	 * 用來確認「連結的檔案」就是當初那一份：位元組數不同一定不同，數相同再比這個。不是密碼學雜湊，只用來防接錯檔 */
	function hashBytes ( ab ) {
		if (ab && ab.buffer && ab.buffer !== ab) ab = ab.buffer.slice ( ab.byteOffset, ab.byteOffset + ab.byteLength );
		var n = ab.byteLength, wn = n >> 2, u = new Uint32Array ( ab, 0, wn ), h1 = 0x811c9dc5, h2 = (0x9e3779b1 ^ n) >>> 0, v, i;
		for (i = 0; i < wn; ++i) {
			v = u[i];
			h1 = Math.imul ( h1 ^ v, 16777619 );
			h1 = h1 ^ (h1 >>> 15);
			h2 = Math.imul ( h2 + v, 2246822519 );
			h2 ^= h2 >>> 13;
		}
		var t = new Uint8Array ( ab, wn * 4 );
		for (i = 0; i < t.length; ++i) h1 = Math.imul ( h1 ^ t[i], 16777619 );
		return (h1 >>> 0).toString (16) + '-' + (h2 >>> 0).toString (16) + '-' + n.toString (16);
	}

	var audioSrc = {
		/* info = { bytes: ArrayBuffer, kind: 1（原始檔）| 2（FLAC）, url?: 從網址載入時的網址 } */
		set: function ( buf, info ) {
			try {
				if (!SRC || !buf || !buf.length || !info || !info.bytes || !info.bytes.byteLength) return ;
				SRC.set ( buf, { bytes: info.bytes, kind: info.kind === 2 ? 2 : 1, url: info.url || '', fp: fingerprint ( buf ) });
			} catch (e) {}
		},
		hash: hashBytes,
		setMissing: function ( buf, info ) { try { MISS && buf && info && MISS.set ( buf, info ); } catch (e) {} },
		getMissing: function ( buf ) { try { return (MISS && buf && MISS.get ( buf )) || null; } catch (e) { return null; } },
		clearMissing: function ( buf ) { try { MISS && buf && MISS.delete ( buf ); } catch (e) {} },
		isMissing: function ( buf ) { try { return !!(MISS && buf && MISS.get ( buf )); } catch (e) { return false; } },
		get: function ( buf ) {
			try {
				var s = SRC && buf && SRC.get ( buf );
				if (!s) return null;
				if (!sameFp ( s.fp, fingerprint ( buf ) )) { SRC.delete ( buf ); return null; }
				return s;
			} catch (e) { return null; }
		}
	};
	PKAE._deps.audioSrc = audioSrc;

	/* 浮點取樣 → 16 位元 FLAC（沿用匯出用的 flac.js Worker）。超出 ±1 的資料、超過 2 聲道、Worker 失敗都拒絕，由呼叫端退回原始取樣 */
	function flacEncode ( buf ) {
		return new Promise ( function ( ok, bad ) {
			var nch = buf.numberOfChannels, len = buf.length, chans = [], c, i;
			if (nch < 1 || nch > 2 || !len || typeof w.Worker !== 'function') return bad ('unsupported');
			for (c = 0; c < nch; ++c) {
				var f = buf.getChannelData ( c ), s = new Int16Array ( len );
				for (i = 0; i < len; ++i) {
					var v = f[i];
					if (v > 1 || v < -1) return bad ('over');
					v = Math.round ( v * 32768 );
					s[i] = v > 32767 ? 32767 : v;
				}
				chans.push ( s );
			}
			var wk;
			try { wk = new Worker ('flac.js'); } catch (e) { return bad ('worker'); }
			var done = false, timer = 0;
			function fin ( fn, v ) {
				if (done) return ;
				done = true;
				w.clearTimeout ( timer );
				try { wk.terminate (); } catch (e) {}
				fn ( v );
			}
			timer = w.setTimeout ( function () { fin ( bad, 'timeout' ); }, 120000 + (len / buf.sampleRate) * 1000 );
			wk.onmessage = function ( ev ) {
				var d = ev.data;
				if (d && d.size !== undefined && d.type) {		/* Blob；進度訊息是 { percentage } */
					var r = new FileReader ();
					r.onload = function () { fin ( ok, r.result ); };
					r.onerror = function () { fin ( bad, 'read' ); };
					r.readAsArrayBuffer ( d );
				}
			};
			wk.onerror = function () { fin ( bad, 'worker' ); };
			wk.postMessage ({ sample_rate: buf.sampleRate, flac_compression: 5, channels: nch, samples: len });
			wk.postMessage ( chans[0].buffer, [ chans[0].buffer ] );
			if (nch > 1) wk.postMessage ( chans[1].buffer, [ chans[1].buffer ] );
		});
	}

	/* 位元組 → AudioBuffer：用「原本的取樣率」的離線 context 解碼，結果和當初匯入時一致（decodeAudioData 會直接重取樣到 context 的取樣率） */
	function decodeBytes ( bytes, rate ) {
		return new Promise ( function ( ok, bad ) {
			var done = false;
			function fin ( fn, v ) { if (!done) { done = true; fn ( v ); } }
			var C = w.OfflineAudioContext || w.webkitOfflineAudioContext, c = null;
			try { c = new C ( 2, 2, rate ); } catch (e) { try { c = new C ( 2, 2, 44100 ); } catch (e2) { return bad ('decode'); } }
			try {
				var p = c.decodeAudioData ( bytes.slice (0), function ( b ) { fin ( ok, b ); }, function () { fin ( bad, 'decode' ); });
				if (p && p.then) p.then ( function ( b ) { fin ( ok, b ); }, function () { fin ( bad, 'decode' ); });
			}
			catch (e) { fin ( bad, 'decode' ); }
		});
	}

	PKAE._deps.amssDecode = decodeBytes;

	/* [新增] 連結資訊 ⇄ 位元組（種類 3 的內容）：{ v, size（原檔位元組數）, h（指紋）, n（名稱）, url? } */
	function linkEncode ( l ) {
		return new TextEncoder ().encode ( JSON.stringify ({ v: 1, size: l.size || 0, h: l.h || '', n: l.n || '', url: l.url || undefined }) ).buffer;
	}
	function linkDecode ( bytes ) {
		try {
			var o = JSON.parse ( new TextDecoder ().decode ( new Uint8Array ( bytes ) ) );
			return o && typeof o === 'object' ? { size: o.size / 1 || 0, h: String ( o.h || '' ), n: String ( o.n || '' ), url: o.url ? String ( o.url ) : '' } : null;
		} catch (e) { return null; }
	}

	function AMSSFormat ( app ) {
		var q = this;
		var enc = new TextEncoder ();
		var dec = new TextDecoder ();

		function nameOf ( name ) {
			name = (name || 'soundit-session').trim ();
			return /\.amss$/i.test ( name ) ? name : name + '.amss';
		}

		function isFile ( file ) {
			return !!(file && /\.amss$/i.test (file.name || ''));
		}

		function ctx () {
			return app.engine.wavesurfer.backend.ac;
		}

		function pairKey ( a, b ) {
			return a < b ? a + ':' + b : b + ':' + a;
		}

		function writer () {
			var a = [];
			var tmp = new ArrayBuffer (4);
			var dv = new DataView ( tmp );
			var tb = new Uint8Array ( tmp );
			function u8 ( n ) { a.push ( n & 255 ); }
			function u16 ( n ) { u8 ( n ); u8 ( n >> 8 ); }
			function f32 ( n ) {
				dv.setFloat32 (0, n || 0, true);
				a.push (tb[0], tb[1], tb[2], tb[3]);
			}
			function str ( s ) {
				var b = enc.encode ( s || '' );
				var l = Math.min (255, b.length);
				u8 ( l );
				for (var i = 0; i < l; ++i) u8 ( b[i] );
			}
			return {a:a, u8:u8, u16:u16, f32:f32, str:str};
		}

		/* [新增] 從 ENV 區塊取出第 i 個片段的波封點（資料不合格就當沒有） */
		function envFrom ( chunk, i ) {
			var e = chunk && chunk[i] && chunk[i].p;
			if (!e || !e.length) return null;
			var out = [];
			for (var k = 0; k < e.length && k < 5000; ++k) {
				var tm = e[k] && e[k][0] / 1;
				var gv = e[k] && e[k][1] / 1;
				if (isFinite ( tm ) && isFinite ( gv )) out.push ({time: Math.max (0, tm), val: Math.max (0, Math.min (8, gv))});
			}
			return out.length ? out : null;
		}

		q.IsBuffer = function ( buf ) {
			if (!buf || buf.byteLength < 4) return false;
			var u = new Uint8Array ( buf, 0, 4 );
			return u[0] > 0 && u[1] === 65 && u[2] === 77 && u[3] === 83;
		};

		q.ReadFile = function ( file, cb ) {
			if (!isFile ( file )) return false;
			var r = new FileReader ();
			r.onload = function () { cb ( r.result, file.name ); };
			r.onerror = function () { cb ( null, file.name ); };
			r.readAsArrayBuffer ( file );
			return true;
		};

		/* [修改] 原本的 EncodeMultitrack 改成內部函式：pick ( buffer ) 回傳 { kind, bytes }（把這段音訊以壓縮資料存入）或 null（存原始取樣） */
		function encodeWith ( st, pick ) {
			var wtr = writer ();
			var parts = [];
			var audio = [];
			var track_map = {};
			var clip_map = {};
			var xf = [];
			var tracks = st.tracks || [];
			var clips = st.clips || [];
			var xfs = st.xfades || {};

			function audioIndex ( buffer, name ) {
				for (var i = 0; i < audio.length; ++i)
					if (audio[i].buffer === buffer) return i;
				audio.push ({buffer:buffer, name:name || 'Audio'});
				return audio.length - 1;
			}

			for (var i = 0; i < tracks.length; ++i)
				track_map[tracks[i].id] = i;
			for (i = 0; i < clips.length; ++i) {
				if (!clips[i].buffer || track_map[clips[i].track] === undefined)
					return null;
				clip_map[clips[i].id] = i;
				audioIndex ( clips[i].buffer, clips[i].name );
			}
			for (var k in xfs) {
				var ids = k.split ( ':' );
				if (clip_map[ids[0]] !== undefined && clip_map[ids[1]] !== undefined)
					xf.push ([clip_map[ids[0]], clip_map[ids[1]]]);
			}
			if (tracks.length > 65534 || clips.length > 65534 ||
				audio.length > 65534 || xf.length > 65534)
				return null;

			var packs = [];
			for (i = 0; i < audio.length; ++i) {
				var pk = null;
				try { pk = pick ? pick ( audio[i].buffer, audio[i].name ) : null; } catch (e) { pk = null; }
				packs[i] = pk && pk.bytes && pk.bytes.byteLength ? pk : null;
			}

			wtr.u8 (1); wtr.u8 (65); wtr.u8 (77); wtr.u8 (83);
			wtr.u8 (0);
			wtr.u16 (tracks.length);
			wtr.u16 (clips.length);
			wtr.u16 (audio.length);
			wtr.u16 (xf.length);
			wtr.u16 (st.selected_track && track_map[st.selected_track] !== undefined ? track_map[st.selected_track] : 65535);
			wtr.u16 (st.selected_clip && clip_map[st.selected_clip] !== undefined ? clip_map[st.selected_clip] : 65535);
			wtr.f32 (st.cursor);
			wtr.f32 (st.marker);
			wtr.f32 (st.px_per_sec);
			wtr.f32 (st.row_h);
			wtr.f32 (st.master_vol);

			for (i = 0; i < tracks.length; ++i) {
				var t = tracks[i];
				wtr.u8 ((t.mute ? 1 : 0) | (t.solo ? 2 : 0) | (t.rec ? 4 : 0));
				wtr.f32 (t.vol === undefined ? 1 : t.vol);
				wtr.f32 (t.pan || 0);
				wtr.f32 (t.h || 1);
				wtr.str (t.name);
			}
			for (i = 0; i < audio.length; ++i) {
				var b = audio[i].buffer;
				/* 種類 3（連結）：標頭寫「原本」的聲道數、取樣率、長度（占位緩衝的不算），重新開啟才能建出一樣長的占位、核對解碼結果 */
				var hc = packs[i] && packs[i].kind === 3 ? packs[i] : b;
				var h_ch = hc === b ? b.numberOfChannels : hc.ch, h_rate = hc === b ? b.sampleRate : hc.rate, h_len = hc === b ? b.length : hc.len;
				wtr.u8 (h_ch | (packs[i] ? 128 : 0));		/* 最高位元 = 這段音訊以壓縮資料存放 */
				wtr.u16 (h_rate & 65535);
				wtr.u16 (h_rate / 65536);
				wtr.u16 (h_len & 65535);
				wtr.u16 (h_len / 65536);
				wtr.str (audio[i].name);
			}
			for (i = 0; i < clips.length; ++i) {
				var c = clips[i];
				wtr.u16 (track_map[c.track]);
				wtr.u16 (audioIndex (c.buffer, c.name));
				wtr.f32 (c.start);
				wtr.f32 (c.in || 0);
				wtr.f32 (c.out);
				wtr.f32 (c.fi || 0);
				wtr.f32 (c.fo || 0);
				wtr.str (c.name);
			}
			for (i = 0; i < xf.length; ++i) {
				wtr.u16 (xf[i][0]);
				wtr.u16 (xf[i][1]);
			}
			while (wtr.a.length & 3) wtr.u8 (0);

			parts.push (new Uint8Array (wtr.a));
			for (i = 0; i < audio.length; ++i) {
				b = audio[i].buffer;
				if (packs[i]) {
					/* 壓縮資料：8 位元組表頭（種類、長度）＋ 位元組 ＋ 補齊到 4 的倍數（後面的原始取樣要對齊） */
					var ph = new ArrayBuffer (8);
					new DataView ( ph ).setUint8 (0, packs[i].kind === 3 ? 3 : packs[i].kind === 2 ? 2 : 1);
					new DataView ( ph ).setUint32 (4, packs[i].bytes.byteLength, true);
					parts.push ( new Uint8Array ( ph ) );
					parts.push ( new Uint8Array ( packs[i].bytes ) );
					if (packs[i].bytes.byteLength & 3) parts.push ( new Uint8Array ( 4 - (packs[i].bytes.byteLength & 3) ) );
					continue ;
				}
				for (var ch = 0; ch < b.numberOfChannels; ++ch)
					parts.push (b.getChannelData ( ch ));
			}
			var meta = new ArrayBuffer (8);
			var mu = new Uint8Array ( meta );
			var md = new DataView ( meta );
			mu[0] = 66; mu[1] = 80; mu[2] = 77;
			md.setFloat32 (4, st.beat_bpm > 0 ? st.beat_bpm : 120, true);
			parts.push ( meta );
			meta = new ArrayBuffer (8);
			mu = new Uint8Array ( meta );
			var sig = (st.beat_sig || '4/4').split ('/');
			mu[0] = 83; mu[1] = 73; mu[2] = 71;
			mu[4] = sig[0] / 1 || 4;
			mu[5] = sig[1] / 1 || 4;
			parts.push ( meta );
			if (st.markers && st.markers.length) {
				var mb = enc.encode (JSON.stringify (st.markers));
				meta = new ArrayBuffer (8);
				mu = new Uint8Array ( meta );
				md = new DataView ( meta );
				mu[0] = 77; mu[1] = 82; mu[2] = 75;
				md.setUint32 (4, mb.length, true);
				parts.push ( meta );
				parts.push ( mb );
				if (mb.length & 3) parts.push (new Uint8Array (4 - (mb.length & 3)));
			}

			/* [新增] 片段波封：ENV 區塊（JSON）。{ "片段序號": {p:[[來源時間,增益],…], o:1（停用）} }；
			 * 放在檔尾，舊版讀檔會當成未知區塊略過，不影響其他資料 */
			var env_obj = {};
			var env_n = 0;
			for (i = 0; i < clips.length; ++i) {
				var ce = clips[i].env;
				if (!ce || !ce.length) continue;
				env_obj[i] = {p: ce.map (function ( p ) {
					return [Math.round (p.time * 10000) / 10000, Math.round (p.val * 10000) / 10000];
				})};
				if (clips[i].env_off) env_obj[i].o = 1;
				++env_n;
			}
			if (env_n) {
				var eb = enc.encode (JSON.stringify (env_obj));
				meta = new ArrayBuffer (8);
				mu = new Uint8Array ( meta );
				md = new DataView ( meta );
				mu[0] = 69; mu[1] = 78; mu[2] = 86;
				md.setUint32 (4, eb.length, true);
				parts.push ( meta );
				parts.push ( eb );
				if (eb.length & 3) parts.push (new Uint8Array (4 - (eb.length & 3)));
			}

			var blob = new Blob (parts, {type:'application/x-soundit-session'});
			return blob;
		}

		/* [新增] 這段音訊要怎麼放進專案：
		 *   - 找不到原檔的占位緩衝：一律只寫連結（內容是靜音，絕不能編進去）
		 *   - 精簡模式（opts.lean）：有原始檔的音訊只寫連結（大小、指紋、名稱、網址），不放音訊
		 *   - 其餘：原始檔位元組或之前編好的 FLAC；都沒有就回傳 null（存原始取樣） */
		function makePick ( opts ) {
			var lean = !!(opts && opts.lean);
			return function ( buffer, name ) {
				var m = audioSrc.getMissing ( buffer );
				if (m) return { kind: 3, bytes: linkEncode ( m.link ), ch: m.ch, rate: m.rate, len: m.len };
				var s = audioSrc.get ( buffer );
				if (!s) return null;
				if (lean && s.kind === 1)
					return { kind: 3, bytes: linkEncode ({ size: s.bytes.byteLength, h: hashBytes ( s.bytes ), n: name || '', url: s.url || '' }), ch: buffer.numberOfChannels, rate: buffer.sampleRate, len: buffer.length };
				return { kind: s.kind, bytes: s.bytes };
			};
		}

		/* 同步版：只用已登記的來源（原始檔或之前編好的 FLAC），其餘存原始取樣。給不能等待的地方用 */
		q.EncodeMultitrack = function ( st, opts ) {
			return encodeWith ( st, makePick ( opts ) );
		};

		/* [新增] 存檔前的分析（不編碼、不改任何東西）：每份不同的音訊會怎麼存。
		 * 回傳 { items: [{ name, mode: 'link' | 'file' | 'flac' | 'raw', bytes, est, missing }], link, inline, ... }
		 *   link ＝ 精簡模式下只存連結；file ＝ 內含原始檔；flac ＝ 內含 FLAC（已編好 bytes，否則 est 為上限）；raw ＝ 內含原始取樣 */
		q.Analyze = function ( st ) {
			var seen = [], items = [], clips = (st && st.clips) || [];
			for (var i = 0; i < clips.length; ++i) {
				var b = clips[i].buffer;
				if (!b || seen.indexOf ( b ) >= 0) continue;
				seen.push ( b );
				var it = { name: clips[i].name || 'Audio', buffer: b, mode: 'raw', bytes: 0, est: 0, missing: false, size: 0, url: '' };
				var m = audioSrc.getMissing ( b );
				if (m) {
					it.mode = 'link'; it.missing = true; it.size = m.link.size; it.url = m.link.url || ''; it.name = m.name || it.name;
				}
				else {
					var s = audioSrc.get ( b );
					if (s) {
						it.bytes = s.bytes.byteLength;
						it.mode = s.kind === 2 ? 'flac' : 'file';
						it.size = it.bytes;
						it.url = s.url || '';
					}
					else if (b.numberOfChannels >= 1 && b.numberOfChannels <= 2) { it.mode = 'flac'; it.est = b.length * b.numberOfChannels * 2; }
					else { it.mode = 'raw'; it.bytes = b.length * b.numberOfChannels * 4; }
				}
				items.push ( it );
			}
			var out = { items: items, link: 0, inline: 0, full_bytes: 0, full_est: 0, lean_bytes: 0, lean_est: 0, missing: 0 };
			items.forEach ( function ( it ) {
				if (it.missing) ++out.missing;
				var linkable = it.mode === 'file' || it.missing;
				/* 完整專案：缺檔的只能存連結（沒有內容可存） */
				if (!it.missing) { out.full_bytes += it.bytes; out.full_est += it.est; }
				if (linkable) ++out.link;
				else { ++out.inline; out.lean_bytes += it.bytes; out.lean_est += it.est; }
			});
			return out;
		};

		/* [新增] 非同步版：沒有來源的音訊先編成 FLAC 並登記（同一份音訊只編一次），再組出檔案。cb ( blob | null )
		 * opts.lean：有原始檔的音訊只存連結，所以也不需要為它們做任何事；只有「處理過、錄音、剪貼」的音訊才會編 FLAC */
		q.EncodeMultitrackAsync = function ( st, cb, opts ) {
			var todo = [], seen = [], i, clips = (st && st.clips) || [];
			for (i = 0; i < clips.length; ++i) {
				var b = clips[i].buffer;
				if (b && seen.indexOf ( b ) < 0) {
					seen.push ( b );
					if (!audioSrc.get ( b ) && !audioSrc.isMissing ( b )) todo.push ( b );
				}
			}
			var at = 0;
			(function next () {
				if (at >= todo.length) {
					var blob = null;
					try { blob = q.EncodeMultitrack ( st, opts ); } catch (e) { blob = null; }
					cb ( blob );
					return ;
				}
				var buf = todo[ at++ ];
				flacEncode ( buf ).then ( function ( bytes ) { audioSrc.set ( buf, { bytes: bytes, kind: 2 }); next (); },
					function () { next (); });		/* 編不了（超出 ±1、聲道數太多…）就存原始取樣 */
			})();
		};

		/* [修改] 改成非同步（要先編 FLAC）：cb ( 成功與否 ) 一定會被呼叫；回傳值只代表「有開始處理」。opts.lean：精簡專案 */
		q.ExportMultitrack = function ( name, st, cb, opts ) {
			if (!st) { cb && cb ( false ); return false; }
			q.EncodeMultitrackAsync ( st, function ( blob ) {
				if (!blob) { cb && cb ( false ); return ; }
				var url = (w.URL || w.webkitURL).createObjectURL ( blob );
				var a = d.createElement ('a');
				a.href = url;
				a.download = nameOf ( name );
				a.style.display = 'none';
				d.body.appendChild ( a );
				a.click ();
				setTimeout (function () {
					(w.URL || w.webkitURL).revokeObjectURL ( url );
					a.parentNode && a.parentNode.removeChild ( a );
				}, 0);
				cb && cb ( true );
			}, opts );
			return true;
		};

		/* [修改] 原本的 DecodeMultitrack 改成內部函式 parseSession：回傳 { st, audio, pending }，pending ＝ 以壓縮資料存放、需要非同步解碼的音訊 */
		function parseSession ( buf ) {
			if (!q.IsBuffer ( buf )) return null;
			try {

			var dv = new DataView ( buf );
			var o = 4;
			function u8 () { return dv.getUint8 ( o++ ); }
			function u16 () { var v = dv.getUint16 ( o, true ); o += 2; return v; }
			function f32 () { var v = dv.getFloat32 ( o, true ); o += 4; return v; }
			function str () {
				var l = u8 ();
				var s = dec.decode (new Uint8Array (buf, o, l));
				o += l;
				return s;
			}
			function none ( v ) { return v === 65535 ? null : v; }

			if (dv.getUint8 (0) !== 1) return null;
			u8 ();
			var nt = u16 ();
			var nc = u16 ();
			var na = u16 ();
			var nx = u16 ();
			var sel_t = none ( u16 () );
			var sel_c = none ( u16 () );
			var st = {
				track_uid: nt + 1,
				clip_uid: nc + 1,
				cursor: f32 (),
				marker: f32 (),
				px_per_sec: f32 (),
				row_h: f32 (),
				master_vol: f32 (),
				beat_bpm: 120,
				beat_sig: '4/4',
				markers: [],
				xfades: {},
				tracks: [],
				clips: []
			};

			for (var i = 0; i < nt; ++i) {
				var fl = u8 ();
				st.tracks.push ({
					id: 'mt' + (i + 1),
					mute: !!(fl & 1),
					solo: !!(fl & 2),
					rec: !!(fl & 4),
					vol: f32 (),
					pan: f32 (),
					h: f32 (),
					name: str ()
				});
			}

			var audio = [], rawc = 0;
			for (i = 0; i < na; ++i)
				audio.push ({
					ch: (rawc = u8 ()) & 127,
					packed: !!(rawc & 128),
					rate: u16 () + u16 () * 65536,
					len: u16 () + u16 () * 65536,
					name: str ()
				});

			var raw_clips = [];
			for (i = 0; i < nc; ++i)
				raw_clips.push ({
					track: u16 (),
					audio: u16 (),
					start: f32 (),
					inp: f32 (),
					out: f32 (),
					fi: f32 (),
					fo: f32 (),
					name: str ()
				});

			var raw_xf = [];
			for (i = 0; i < nx; ++i)
				raw_xf.push ([u16 (), u16 ()]);

			var env_chunk = null;		/* [新增] */
			var need = (o + 3) & ~3;
			for (i = 0; i < audio.length; ++i) {
				var ai = audio[i];
				if (!ai.ch || ai.ch > 32 || !ai.rate || !ai.len) return null;
				need += ai.packed ? 8 : ai.ch * ai.len * 4;
			}
			if (need > buf.byteLength) return null;

			o = (o + 3) & ~3;
			var pending = [];
			for (i = 0; i < audio.length; ++i) {
				ai = audio[i];
				if (ai.packed) {
					/* 壓縮資料：表頭 8 位元組（種類、長度）＋ 位元組；稍後非同步解碼 */
					if (o + 8 > buf.byteLength) return null;
					var pkind = dv.getUint8 (o);
					var plen = dv.getUint32 (o + 4, true);
					o += 8;
					if (!plen || o + plen > buf.byteLength) return null;
					ai.pack = { kind: pkind === 3 ? 3 : pkind === 2 ? 2 : 1, bytes: buf.slice (o, o + plen) };
					o += plen;
					o = (o + 3) & ~3;
					pending.push ( ai );
					continue ;
				}
				ai.buffer = ctx ().createBuffer (ai.ch, ai.len, ai.rate);
				for (var ch = 0; ch < ai.ch; ++ch) {
					ai.buffer.getChannelData (ch).set (new Float32Array (buf, o, ai.len));
					o += ai.len * 4;
				}
			}
			while (buf.byteLength >= o + 8) {
				var mu = new Uint8Array (buf, o, 4);
				if (mu[0] === 66 && mu[1] === 80 && mu[2] === 77 && mu[3] === 0)
					st.beat_bpm = dv.getFloat32 (o + 4, true) || 120;
				else if (mu[0] === 83 && mu[1] === 73 && mu[2] === 71 && mu[3] === 0)
					st.beat_sig = (dv.getUint8 (o + 4) || 4) + '/' + (dv.getUint8 (o + 5) || 4);
				else if (mu[0] === 69 && mu[1] === 78 && mu[2] === 86 && mu[3] === 0) {		/* [新增] ENV：片段波封 */
					var env_len = dv.getUint32 (o + 4, true);
					if (env_len > 16777216 || o + 8 + env_len > buf.byteLength) break;
					try {
						env_chunk = JSON.parse (dec.decode (new Uint8Array (buf, o + 8, env_len)));
					}
					catch (e) {
						env_chunk = null;
					}
					o += 8 + env_len;
					o = (o + 3) & ~3;
					continue;
				}
				else if (mu[0] === 77 && mu[1] === 82 && mu[2] === 75 && mu[3] === 0) {
					var ml = dv.getUint32 (o + 4, true);
					if (ml > 16777216 || o + 8 + ml > buf.byteLength) break;		/* [修改] 原本上限 64 KB，標記很多時整段標記會被丟掉 */
					try {
						var parsed_markers = JSON.parse (dec.decode (new Uint8Array (buf, o + 8, ml)));
						st.markers = parsed_markers && parsed_markers.length ? parsed_markers : [];
					}
					catch (e) {
						st.markers = [];
					}
					o += 8 + ml;
					o = (o + 3) & ~3;
					continue;
				}
				o += 8;
			}
			for (i = 0; i < raw_clips.length; ++i) {
				var rc = raw_clips[i];
				if (!st.tracks[rc.track] || !audio[rc.audio]) return null;
				st.clips.push ({
					id: 'mc' + (i + 1),
					track: st.tracks[rc.track].id,
					start: rc.start,
					in: rc.inp,
					out: rc.out,
					fi: rc.fi || 0,
					fo: rc.fo || 0,
					env: envFrom ( env_chunk, i ),		/* [新增] */
					env_off: !!(env_chunk && env_chunk[i] && env_chunk[i].o),
					name: rc.name || audio[rc.audio].name,
					buffer: audio[rc.audio].buffer,
					_ai: rc.audio		/* 非同步解碼完成後回填 buffer 用 */
				});
			}
			for (i = 0; i < raw_xf.length; ++i)
				st.xfades[pairKey ('mc' + (raw_xf[i][0] + 1), 'mc' + (raw_xf[i][1] + 1))] = 1;

			st.selected_track = sel_t === null || !st.tracks[sel_t] ?
				(st.tracks[0] && st.tracks[0].id) :
				st.tracks[sel_t].id;
			st.selected_clip = sel_c === null || !st.clips[sel_c] ? null : st.clips[sel_c].id;
			return { st: st, audio: audio, pending: pending };
			} catch (e) { return null; }
		}

		/* 同步版：只能讀「全部是原始取樣」的檔案（舊格式）；含壓縮音訊時回傳 null，請改用 DecodeMultitrackAsync */
		q.DecodeMultitrack = function ( buf ) {
			var r = parseSession ( buf );
			if (!r || r.pending.length) return null;
			for (var i = 0; i < r.st.clips.length; ++i) delete r.st.clips[i]._ai;
			return r.st;
		};

		/* [新增] 占位緩衝：和原音訊一樣長的靜音（單聲道、極低取樣率，約 12 KB／秒；瀏覽器不收 3000 Hz 就用 8000 Hz，約 32 KB／秒） */
		function makePlaceholder ( ai ) {
			var secs = ai.len / ai.rate, rates = [ 3000, 8000 ];
			for (var i = 0; i < rates.length; ++i) {
				try { return ctx ().createBuffer ( 1, Math.max (1, Math.ceil ( secs * rates[i] )), rates[i] ); } catch (e) {}
			}
			return ctx ().createBuffer ( 1, 1, 22050 );
		}

		/* [新增] 非同步版：壓縮音訊逐段解碼（原始檔／FLAC），解出的緩衝也登記來源，之後再存檔不必重編。
		 * 種類 3（連結）：先請 projectLink 模組自動找（記住的資料夾、原網址），找到就解碼；找不到就放占位緩衝並登記為「缺檔」，
		 * 專案照樣能開。ok ( st, missing )：missing ＝ 仍缺檔的音訊清單；fail () */
		q.DecodeMultitrackAsync = function ( buf, ok, fail ) {
			var r = parseSession ( buf );
			if (!r) { fail && fail (); return ; }
			var at = 0, missing = [];
			function holdPlace ( ai, link ) {
				ai.buffer = makePlaceholder ( ai );
				var rec = { link: link || { size: 0, h: '', n: ai.name, url: '' }, ch: ai.ch, rate: ai.rate, len: ai.len, name: ai.name };
				audioSrc.setMissing ( ai.buffer, rec );
				missing.push ( ai );
			}
			(function next () {
				if (at >= r.pending.length) {
					var st = r.st;
					for (var i = 0; i < st.clips.length; ++i) {
						var c = st.clips[i], b = r.audio[ c._ai ] && r.audio[ c._ai ].buffer;
						delete c._ai;
						if (!b) { fail && fail (); return ; }
						c.buffer = b;
						if (c.out > b.duration) c.out = b.duration;
					}
					ok ( st, missing );
					return ;
				}
				var ai = r.pending[ at++ ];
				if (ai.pack.kind === 3) {
					var link = linkDecode ( ai.pack.bytes );
					var PL = PKAE._deps.projectLink;
					var p = link && PL && PL.resolve ? PL.resolve ( link, ai ) : Promise.resolve ( null );
					Promise.resolve ( p ).then ( function ( got ) {
						if (!got || !got.bytes) { holdPlace ( ai, link ); next (); return ; }
						decodeBytes ( got.bytes, ai.rate ).then ( function ( b ) {
							ai.buffer = b;
							audioSrc.set ( b, { bytes: got.bytes, kind: 1, url: got.url || (link && link.url) || '' });
							next ();
						}, function () { holdPlace ( ai, link ); next (); });
					}, function () { holdPlace ( ai, link ); next (); });
					return ;
				}
				decodeBytes ( ai.pack.bytes, ai.rate ).then ( function ( b ) {
					ai.buffer = b;
					audioSrc.set ( b, { bytes: ai.pack.bytes, kind: ai.pack.kind });
					next ();
				}, function () { fail && fail (); });
			})();
		};
	}

	PKAE._deps.amss = AMSSFormat;
})( window, document, PKAudioEditor );


