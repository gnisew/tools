/* --------------------------------------------------------------------------
 * envelope.js — 共用「波封（音量包絡線）」模組
 *
 * 資料格式：pts = [{time: 秒, val: 線性增益}, ...]
 *   - 單軌：time 為相對選取範圍起點的秒數
 *   - 多軌：time 為相對 clip 起點的秒數（階段 5）
 *
 * FX 值格式（與 fx-auto.js 的 GetValue 相容）：
 *   [{val:1.2}]                       單一增益（滑桿）
 *   [[{time:0,val:1},{time:2,val:0}]] 曲線增益
 *
 * 公開：PKAudioEditor._deps.envelope
 * -------------------------------------------------------------------------- */
(function ( w, PKAE ) {
	'use strict';

	var HORIZON  = 20;		/* 預聽時，一次往前排程的秒數 */
	var MAX_GAIN = 8;
	var DB_FLOOR = -60;		/* 低於此 dB 視為靜音 */

	/* ---------- 單位換算 ---------- */
	function dbToGain ( db ) {
		return db <= DB_FLOOR ? 0 : Math.pow (10, db / 20);
	}
	function gainToDb ( gain ) {
		return gain <= 0 ? -Infinity : Math.max (DB_FLOOR, 20 * Math.log (gain) / Math.LN10);
	}

	/* ---------- 資料整理 ---------- */

	/* 整理點：數值檢查、排序、第一點之前保持第一點的增益；沒有點則回傳 null */
	function normalize ( src ) {
		var pts = [], i, tm, gv;
		if (!src || !src.length) return null;

		for (i = 0; i < src.length; ++i) {
			tm = src[i].time / 1;
			gv = src[i].val / 1;
			if (!isFinite (tm)) tm = 0;
			if (!isFinite (gv)) gv = 1;
			pts.push ({time: Math.max (0, tm), val: Math.max (0, Math.min (MAX_GAIN, gv))});
		}

		pts.sort (function (a, b) { return a.time - b.time; });
		if (pts[0].time > 0) pts.unshift ({time: 0, val: pts[0].val});
		return pts;
	}

	/* 從 FX 值取出曲線（需 2 點以上），否則回傳 null */
	function fromFxValue ( val ) {
		var k;
		for (k = 0; val && k < val.length; ++k)
			if (val[k] && val[k].length > 1) return normalize (val[k]);
		return null;
	}

	/* 從 FX 值取出單一增益 */
	function flatValue ( val ) {
		var f = 1, k, curr, v;
		for (k = 0; val && k < val.length; ++k) {
			curr = val[k];
			v = (curr && curr.length ? curr[0].val : (curr && curr.val)) / 1;
			if (isFinite (v)) f = v;
		}
		return f;
	}

	/* 全部都是 1.0（不需要套用） */
	function isUnity ( val ) {
		var pts = fromFxValue (val);
		if (!pts) return Math.abs (flatValue (val) - 1) < 1e-4;
		for (var i = 0; i < pts.length; ++i)
			if (Math.abs (pts[i].val - 1) > 1e-4) return false;
		return true;
	}

	/* ---------- 取值 ---------- */
	function at ( pts, t ) {
		var i, a, b, d;
		for (i = 1; i < pts.length; ++i) {
			if (t <= pts[i].time) {
				a = pts[i - 1]; b = pts[i]; d = b.time - a.time;
				return d > 0 ? a.val + (b.val - a.val) * (t - a.time) / d : b.val;
			}
		}
		return pts[pts.length - 1].val;
	}

	/* ---------- 離線：直接乘進取樣（階段 4、多軌可用） ----------
	 * chans：Float32Array 陣列；startTime：第一個取樣對應的波封時間（秒） */
	function applyToChannels ( chans, pts, sampleRate, startTime ) {
		var n = chans.length, len = n ? chans[0].length : 0;
		var t0 = startTime || 0, seg = 1, k, c, t, a, b, d, g, g0, g1, t1;
		var last = pts.length - 1;

		for (k = 0; k < len; ) {
			t = t0 + k / sampleRate;

			while (seg < last && t > pts[seg].time) ++seg;
			a = pts[Math.max (0, seg - 1)]; b = pts[seg];
			d = b.time - a.time;

			/* 這一段能一次處理的取樣數（到下一個控制點為止） */
			var upto = (t > b.time || d <= 0) ? len : Math.min (len, Math.ceil ((b.time - t0) * sampleRate) + 1);
			if (upto <= k) upto = k + 1;

			for (; k < upto; ++k) {
				t = t0 + k / sampleRate;
				g = (t >= b.time) ? b.val : (d > 0 ? a.val + (b.val - a.val) * (t - a.time) / d : b.val);
				for (c = 0; c < n; ++c) chans[c][k] *= g;
			}
		}
	}

	/* ---------- AudioParam 排程 ---------- */

	/* 排程「一輪」：t0 = 位置 0 的絕對時間，pos = 從哪個位置開始，period = 一輪長度（0 = 不截斷） */
	function schedule ( param, pts, t0, pos, period ) {
		var i, tm;
		param.setValueAtTime (at (pts, pos), t0 + pos);
		for (i = 1; i < pts.length; ++i) {
			tm = pts[i].time;
			if (tm <= pos) continue;
			if (period && tm > period) {
				param.linearRampToValueAtTime (at (pts, period), t0 + period);
				break;
			}
			param.linearRampToValueAtTime (pts[i].val, t0 + tm);
		}
	}

	/* 預聽是 loop 播放：把每一輪都排進去，並用計時器補排 */
	function fill ( node, ctx, until ) {
		var st = node._pkEnv, now = ctx.currentTime, n = 0, lt, pos;
		if (!st || !st.pts || !(st.period > 0)) return ;

		while (n++ < 4000 && st.t0 + st.next * st.period < until) {
			lt  = st.t0 + st.next * st.period;
			pos = Math.max (0, Math.min (now - lt, st.period - 1e-6));
			schedule (node.gain, st.pts, lt, pos, st.period);
			++st.next;
		}
	}

	function startLoop ( node, ctx, source, pts, period, t0 ) {
		var st = node._pkEnv;

		if (!st) {
			st = node._pkEnv = {pts: null, period: 0, t0: 0, next: 0, timer: 0};
			st.timer = setInterval (function () {
				if (ctx.state === 'closed') { clearInterval (st.timer); st.timer = 0; return ; }
				fill (node, ctx, ctx.currentTime + HORIZON);
			}, 4000);

			if (source && source.addEventListener)
				source.addEventListener ('ended', function () {
					clearInterval (st.timer);
					st.timer = 0;
					st.pts = null;
				});
		}

		st.pts = pts;
		st.period = period;
		st.t0 = t0;
		st.next = Math.max (0, Math.floor ((ctx.currentTime - t0) / period));
		fill (node, ctx, ctx.currentTime + HORIZON);
	}

	/* ---------- 對 GainNode 套用 FX 值 ----------
	 * attach ：建立節點時呼叫（預聽 preview=true 會 loop 排程；離線渲染只排一次）
	 * update ：預聽中更新（拖曳控制點、滑桿） */
	function attach ( node, ctx, source, val, duration, preview, seek ) {
		var pts = fromFxValue (val), now = ctx.currentTime, period;

		if (!pts) {
			node.gain.setValueAtTime (flatValue (val), now);
			return ;
		}

		seek = Math.max (0, seek / 1 || 0);
		period = source && source.buffer ? source.buffer.duration : duration / 1;

		if (preview && period > 0)
			startLoop (node, ctx, source, pts, period, now - seek);
		else
			schedule (node.gain, pts, now, 0, 0);
	}

	function update ( node, ctx, val, source ) {
		var now = ctx.currentTime, pts = fromFxValue (val), st = node._pkEnv, sk, t0;

		node.gain.cancelScheduledValues (now);

		if (!pts) {
			if (st) st.pts = null;		/* 切回單一增益：停止 loop 排程 */
			node.gain.setTargetAtTime (flatValue (val), now, 0.01);
			return ;
		}

		if (st && st.period > 0) {
			startLoop (node, ctx, null, pts, st.period, st.t0);
		}
		else if (source && source.buffer) {
			sk = source._pkSeek / 1 || 0;
			t0 = source._pkStart !== undefined ? source._pkStart - sk : now - sk;
			startLoop (node, ctx, source, pts, source.buffer.duration, t0);
		}
		else {
			schedule (node.gain, pts, now, 0, 0);
		}
	}

	/* ---------- [新增] 一般播放用的「非破壞性波封」控制器 ----------
	 * 資料：pts 是整個檔案的絕對時間（秒）。原始音訊不動，只在播放鏈的 envNode（GainNode）上排程音量。
	 * 需要 wavesurfer backend 提供：envNode、ac、getCurrentTime()、isPaused()、getDuration()、
	 *   playbackRate、source.loop、loopStart / loopEnd、scheduledPause；並在 play / playLoop / 變速後呼叫 backend.envHook。
	 *
	 *   getBackend ：回傳 wavesurfer.backend
	 *   blocked    ：回傳 true 時一律當作原始音量（例如多軌模式）
	 *
	 * 方法：set(pts) enable(bool) isEnabled() isActive() resync() bake(buffer) */
	var PLAN = 12;		/* 一次往前排程的秒數 */
	var TICK = 4000;	/* 播放中每隔幾毫秒補排一次 */

	function createPlayer ( getBackend, blocked ) {
		var pts = null, enabled = true, timer = 0, q = {}, hooked = null;

		function be () {
			var b = getBackend && getBackend ();
			return b && b.envNode && b.ac ? b : null;
		}
		function active () {
			return !!(enabled && pts && pts.length && !(blocked && blocked ()));
		}
		function stopTimer () { if (timer) { clearInterval (timer); timer = 0; } }

		function plan ( b, g, now ) {
			var rate = b.playbackRate > 0 ? b.playbackRate : 1;
			var p = b.getCurrentTime (), t = now, horizon = now + PLAN;
			var loop = !!(b.source && b.source.loop), ls = b.loopStart, le = b.loopEnd;
			var dur = b.getDuration (), limit = dur, guard = 0, segEnd, i, tt, tEnd;

			if (loop && !(le - ls > 0.001)) loop = false;
			if (!loop && b.scheduledPause > 0 && isFinite (b.scheduledPause)) limit = Math.min (dur, b.scheduledPause);

			g.setValueAtTime (at (pts, p), now);

			while (guard++ < 600) {
				segEnd = loop ? le : limit;

				for (i = 0; i < pts.length; ++i) {
					if (pts[i].time <= p || pts[i].time >= segEnd) continue;
					tt = t + (pts[i].time - p) / rate;
					if (tt > horizon) break;
					g.linearRampToValueAtTime (pts[i].val, tt);
				}

				tEnd = t + (segEnd - p) / rate;
				if (tEnd > horizon) {		/* 超出排程範圍：只排到 horizon，之後由計時器補排 */
					g.linearRampToValueAtTime (at (pts, p + (horizon - t) * rate), horizon);
					break;
				}
				g.linearRampToValueAtTime (at (pts, segEnd), tEnd);
				if (!loop) break;

				t = tEnd; p = ls;			/* 回到循環起點 */
				g.setValueAtTime (at (pts, ls), t);
			}
		}

		function tick () {
			var b = be ();
			if (!b || b.isPaused () || !active ()) { stopTimer (); return ; }
			resync ();
		}

		function resync () {
			var b = be (), g, now;
			if (!b) return ;

			g = b.envNode.gain; now = b.ac.currentTime;
			g.cancelScheduledValues (now);

			if (!active ()) {			/* 關閉或沒有點：回到原始音量（用短暫漸變避免「啪」聲） */
				stopTimer ();
				g.setTargetAtTime (1, now, 0.015);
				return ;
			}
			if (b.isPaused ()) {
				stopTimer ();
				g.setValueAtTime (at (pts, b.getCurrentTime ()), now);
				return ;
			}

			plan ( b, g, now );
			if (!timer) timer = setInterval ( tick, TICK );
		}

		function hook () {
			var b = be ();
			if (b && hooked !== b) { hooked = b; b.envHook = resync; }
		}

		q.set = function ( arr ) {
			pts = normalize ( arr );
			hook ();
			resync ();
		};
		q.enable = function ( v ) { enabled = !!v; hook (); resync (); };
		q.isEnabled = function () { return enabled; };
		q.isActive = active;
		q.resync = resync;
		q.hook = hook;
		q.points = function () { return pts; };

		/* 離線：回傳「套用波封後」的 AudioBuffer 副本（不改原始 buffer）；沒有需要套用則回傳 null */
		q.bake = function ( buffer ) {
			var b = be (), out, chans = [], c;
			if (!active () || !buffer || !b) return null;
			if (isUnity ([pts])) return null;

			out = b.ac.createBuffer ( buffer.numberOfChannels, buffer.length, buffer.sampleRate );
			for (c = 0; c < buffer.numberOfChannels; ++c) {
				out.getChannelData (c).set ( buffer.getChannelData (c) );
				chans.push ( out.getChannelData (c) );
			}
			applyToChannels ( chans, pts, buffer.sampleRate, 0 );
			return out;
		};

		hook ();
		return q;
	}

	PKAE._deps.envelope = {
		dbToGain: dbToGain,
		gainToDb: gainToDb,
		normalize: normalize,
		fromFxValue: fromFxValue,
		flatValue: flatValue,
		isUnity: isUnity,
		at: at,
		applyToChannels: applyToChannels,
		schedule: schedule,
		attach: attach,
		update: update,
		createPlayer: createPlayer	/* [新增] */
	};

})( window, PKAudioEditor );


