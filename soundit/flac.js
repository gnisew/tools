importScripts('libflac.js');
/* [新增] 串流模式要用的轉換（16-bit、抖動）；載入失敗不影響舊路徑 */
try { importScripts('pcm-convert.js'); } catch (e) {}

var flacEncoder;
var FLAC_INITIALIZED = false;
var sample_rate = 44100;
var compression = 5;
var channels = 1;
var total_samples = 0;
var buffers = [];
var bufIndex = 0;
var first_buffer = true;
var samples_left = null;
var samples_right = null;

function initFLAC() {
    if (FLAC_INITIALIZED) return true;

    flacEncoder = Flac.create_libflac_encoder(sample_rate, channels, 16, compression, total_samples, true, 0);
    if (flacEncoder != 0) {
        var status = Flac.init_encoder_stream(flacEncoder, function(buffer, bytes) {
            buffers.push(new Uint8Array(buffer));
            bufIndex += buffer.byteLength;
        });

        FLAC_INITIALIZED = true;
        return status == 0;
    }

    return false;
}

function interleave(inputL, inputR) {
    var length = inputL.length + inputR.length;
    var result = new Int32Array(length);

    var index = 0,
        inputIndex = 0;

    while (index < length) {
        result[index++] = inputL[inputIndex];
        result[index++] = inputR[inputIndex];
        ++inputIndex;
    }
    return result;
}

/* [修改] 原本 onmessage 尾端的收尾，抽成函式，舊路徑與串流模式共用 */
function finalizeFlac() {
    Flac.FLAC__stream_encoder_finish(flacEncoder);

    var outputData = new Uint8Array(bufIndex);
    var offset = 0;
    for (var i = 0; i < buffers.length; i++) {
        outputData.set(buffers[i], offset);
        offset += buffers[i].length;
    }

    var blob = new Blob([outputData], {type: 'audio/flac'});
    postMessage(blob);

    Flac.FLAC__stream_encoder_delete(flacEncoder);
    FLAC_INITIALIZED = false;
    buffers = [];
    bufIndex = 0;
}

/* ---------------------------------------------------------------------------
 * [新增] 串流模式（標頭帶 stream:1）
 * 主執行緒送 Float32 小塊 { l, r, m }（m＝要與 l 平均的另一聲道），最後送 { end:1 }。
 * 這裡逐塊轉成 16-bit（含抖動）並餵給 libFLAC，不再有全長的 Int16／Int32 陣列。
 * 每塊處理完回 { ack:1 }（主執行緒據此限制在途塊數）。
 * --------------------------------------------------------------------------- */
var stream_mode = false;
var stream_conv = null;
var stream_done = 0;
var stream_last_pct = -1;

function flacChunk(c) {
    var l = c.l, r = c.r, m = c.m, n = l.length, i, a;

    if (FLAC_INITIALIZED) {
        var conv = stream_conv;
        if (channels > 1 && r) {
            var out = new Int32Array(n * 2);
            for (i = 0; i < n; ++i) {
                a = m ? (l[i] + m[i]) * 0.5 : l[i];
                out[2 * i] = conv(a);
                out[2 * i + 1] = conv(r[i]);
            }
            Flac.FLAC__stream_encoder_process_interleaved(flacEncoder, out, n);
        } else {
            var mono = new Int32Array(n);
            for (i = 0; i < n; ++i) mono[i] = conv(m ? (l[i] + m[i]) * 0.5 : l[i]);
            Flac.FLAC__stream_encoder_process(flacEncoder, [mono], n);
        }
    }

    stream_done += n;
    var pct = total_samples ? Math.min(99, ((stream_done / total_samples) * 100) >> 0) : 0;
    if (pct !== stream_last_pct) { stream_last_pct = pct; postMessage({percentage: pct}); }
    postMessage({ack: 1});
}

onmessage = function(ev) {
    if (!ev.data) return;

    /* [新增] 串流模式：資料塊與結束訊號 */
    if (stream_mode && !ev.data.sample_rate) {
        if (ev.data.end) { if (FLAC_INITIALIZED) finalizeFlac(); }
        else flacChunk(ev.data);
        return;
    }

    if (ev.data.sample_rate) {
        sample_rate = ev.data.sample_rate / 1;
        compression = ev.data.flac_compression;
        channels = ev.data.channels / 1;
        total_samples = ev.data.samples / 1 || 0;

        initFLAC();
        if (ev.data.stream && self.PKPCM) {
            stream_mode = true;
            stream_conv = self.PKPCM.create(16, ev.data.dither | 0).convert;
        }
        return;
    }

    if (first_buffer) {
        samples_left = new Int16Array(ev.data, 0);
        first_buffer = false;

        if (channels > 1) return;
    }

    if (ev.data && channels > 1) {
        samples_right = new Int16Array(ev.data, 0);
    }

    if (!FLAC_INITIALIZED) {
        postMessage({percentage: 0});
        return;
    }

    postMessage({percentage: 50});

    var interleaved = null;
    var samples = null;

    if (channels > 1) {

        interleaved = interleave(samples_left, samples_right);
        samples = interleaved;
    } else {

        samples = samples_left;
    }

    if (channels > 1) {
        Flac.FLAC__stream_encoder_process_interleaved(flacEncoder, samples, samples_left.length);
    } else {
        var tmp_samples = new Int32Array(samples_left.length);
        var tmp_index = 0;
        while (tmp_index < samples_left.length) {
            tmp_samples[tmp_index] = samples_left[tmp_index];
            ++tmp_index;
        }
        Flac.FLAC__stream_encoder_process(flacEncoder, [tmp_samples], samples_left.length);
    }

    finalizeFlac();
}
