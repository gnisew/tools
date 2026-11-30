/* resample-sinc.js  —  多相 windowed-sinc（Kaiser 窗）重採樣器
 *
 * 用途：取代匯出時以 OfflineAudioContext 做的取樣率轉換（各瀏覽器品質不一、
 *       一次配置整份記憶體）。純 JavaScript、無相依，可在主執行緒或 Worker 使用。
 *
 * 介面：PKResample.sinc ( Float32Array 輸入, 輸入取樣率, 輸出取樣率 )
 *       → Promise<Float32Array>；比例太怪（相位數超過上限）時回傳 null，由呼叫端退回舊路徑。
 *
 * 特性（Node 22 實測）：
 *   - 44.1k→48k、1 kHz 正弦波：SNR 約 122 dB；20 kHz 以內通帶平坦（誤差 < 0.01 dB）
 *   - 48k→44.1k：高於 23 kHz 的輸入折回後壓到 -105 dB 以下
 *   - 每個相位的直流增益精確為 1；輸出長度 = round(輸入長度 × 輸出率 / 輸入率)，與舊程式相同
 *   - 分塊執行（每塊 131072 個輸出點，中間讓出執行緒），不會凍結介面
 *   - 10 分鐘單聲道 44.1k→48k 約 6 秒（每聲道各自計算）
 */
(function ( root ) {
	'use strict';

	var TAPS = 48;			/* 每側取樣點數（1:1 時）；降頻時依比例加寬。32 約快 30%、轉折帶較寬 */
	var BETA = 10;			/* Kaiser β：阻帶約 -100 dB */
	var CUTOFF = 0.97;		/* 截止頻率（相對於較低那一側的奈奎斯特） */
	var MAX_PHASES = 2048;	/* 相位數上限（= 輸出率 / gcd）；44.1k↔48k 只需 147 / 160 */
	var STEP = 1 << 17;		/* 每塊輸出點數 */

	function gcd ( a, b ) { while (b) { var t = a % b; a = b; b = t; } return a; }

	function bessel0 ( x ) {
		var s = 1, t = 1, h = x / 2;
		for (var k = 1; k < 200; ++k) { t *= (h / k) * (h / k); s += t; if (t < 1e-14 * s) break; }
		return s;
	}

	function sinc ( src, in_rate, out_rate ) {
		in_rate = +in_rate; out_rate = +out_rate;
		if (!(in_rate > 0) || !(out_rate > 0) || in_rate !== Math.round ( in_rate ) || out_rate !== Math.round ( out_rate ))
			return null;

		var g = gcd ( in_rate, out_rate ), L = out_rate / g, M = in_rate / g;
		if (L > MAX_PHASES) return null;

		var ratio = Math.min ( 1, out_rate / in_rate );
		var fc = ratio * CUTOFF;
		var half = Math.ceil ( TAPS / ratio ), taps = half * 2;
		var tab = new Float32Array ( L * taps ), norm = 1 / bessel0 ( BETA );

		for (var p = 0; p < L; ++p) {
			var frac = p / L, sum = 0, base = p * taps, j;
			for (j = 0; j < taps; ++j) {
				var d = (j - half + 1) - frac;		/* 輸入點到輸出位置的距離（輸入取樣點單位） */
				var r = d / half;
				var w = r * r < 1 ? bessel0 ( BETA * Math.sqrt ( 1 - r * r ) ) * norm : 0;
				var x = Math.PI * fc * d;
				var h = (x === 0 ? 1 : Math.sin ( x ) / x) * fc * w;
				tab[base + j] = h;
				sum += h;
			}
			for (j = 0; j < taps; ++j) tab[base + j] /= sum;
		}

		var n_in = src.length;
		var n_out = Math.max ( 1, Math.round ( n_in * out_rate / in_rate ) );
		var out = new Float32Array ( n_out ), n = 0;

		return new Promise (function ( resolve ) {
			function slice () {
				var end = Math.min ( n_out, n + STEP );
				var pos = n * M, i0 = Math.floor ( pos / L ), ph = pos - i0 * L;

				for (; n < end; ++n) {
					var a = i0 - half + 1, b = ph * taps, acc = 0, j, k;
					if (a >= 0 && a + taps <= n_in) {
						for (j = 0; j < taps; ++j) acc += tab[b + j] * src[a + j];
					}
					else {
						for (j = 0; j < taps; ++j) { k = a + j; if (k >= 0 && k < n_in) acc += tab[b + j] * src[k]; }
					}
					out[n] = acc;

					ph += M;
					if (ph >= L) { var q = (ph / L) | 0; i0 += q; ph -= q * L; }
				}

				if (n < n_out) setTimeout ( slice, 0 );
				else resolve ( out );
			}
			slice ();
		});
	}

	root.PKResample = { sinc: sinc };

})( typeof self !== 'undefined' ? self : this );
