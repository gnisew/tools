/* pcm-convert.js — 浮點取樣 → 16／24-bit 整數轉換（含 TPDF 抖動）
 * 供 wav.js、flac.js、lame.js 三個編碼 Worker 以 importScripts 載入。
 *
 * 這份邏輯原本在 actions.js 的 DownloadFile 內（主執行緒）。搬到這裡的原則：
 *   - 公式、亂數（xorshift32、固定種子 0x9E3779B9）、「精確 0 維持 0」全部逐字沿用，
 *     所以同一個檔案、同樣設定，輸出位元組與舊路徑完全相同。
 *   - 亂數狀態屬於每一個 create() 出來的轉換器，一次匯出一個。立體聲時呼叫順序必須是
 *     「左、右、左、右…」，與舊路徑相同，結果才會一致。
 *
 * 介面：PKPCM.create ( bits, dither )
 *   bits   16 | 24 | 32
 *   dither 0＝不抖動；16＝16-bit TPDF；24＝24-bit TPDF（要與 bits 一致才會生效）
 *   → { convert: function ( x ) → 整數 | null（32-bit 浮點不需轉換） }
 */
(function ( root ) {
	'use strict';

	function create ( bits, dither ) {
		/* xorshift32 亂數（固定種子）：比 Math.random 快，且同一個檔案每次匯出的結果完全相同 */
		var dither_seed = 0x9E3779B9;
		function rnd () {
			dither_seed ^= dither_seed << 13;
			dither_seed ^= dither_seed >>> 17;
			dither_seed ^= dither_seed << 5;
			return (dither_seed >>> 0) / 4294967296;
		}
		function convert16 ( n ) {
			var v = n < 0 ? n * 32768 : n * 32767;
			return Math.max (-32768, Math.min (32767, Math.round (v)));
		}
		function convert16dith ( n ) {
			if (n === 0) return 0;
			var v = (n < 0 ? n * 32768 : n * 32767) + (rnd () - rnd ());
			return Math.max (-32768, Math.min (32767, Math.round (v)));
		}
		function convert24 ( n ) {
			var v = n < 0 ? n * 8388608 : n * 8388607;
			return Math.max (-8388608, Math.min (8388607, Math.round (v)));
		}
		function convert24dith ( n ) {
			if (n === 0) return 0;
			var v = (n < 0 ? n * 8388608 : n * 8388607) + (rnd () - rnd ());
			return Math.max (-8388608, Math.min (8388607, Math.round (v)));
		}
		return {
			convert: bits === 32 ? null :
			         bits === 24 ? (dither === 24 ? convert24dith : convert24) :
			         (dither === 16 ? convert16dith : convert16)
		};
	}

	root.PKPCM = { create: create };
})( typeof self !== 'undefined' ? self : this );
