/* --------------------------------------------------------------------------
 * 📄 原始檔案: state.js 
 * -------------------------------------------------------------------------- */
(function ( PKAE ) {
	'use strict';

	/* [新增] 復原堆疊的記憶體上限（位元組）。依裝置記憶體估：預設 1GB，小記憶體裝置縮減 */
	function defaultMaxBytes () {
		var mem = 0;
		try { mem = navigator.deviceMemory || 0; } catch (e) {}
		var mb = mem && mem <= 2 ? 256 : mem && mem <= 4 ? 512 : 1024;
		return mb * 1048576;
	}

	function PKState ( _depth, app, _max_bytes ) {
		if (!_depth) _depth = 1;
		/* [新增] _max_bytes 未指定時用 defaultMaxBytes () */
		if (!_max_bytes) _max_bytes = defaultMaxBytes ();

		var q = this;

		var _id = 1;
		var _fireEvent = app.fireEvent;
		var _listenFor = app.listenFor;

		var undo_state_list = [];
		var redo_state_list = [];

		function currentStateFor ( state ) {
			var current = {
				data: app.engine.wavesurfer.backend.buffer
			};
			if (state.type === 'mult' && app.multitrack)
				current.mt = app.multitrack.getState ();
			if (state.type === 'mrk' && app.mrk)
				current.markers = app.mrk.ser (state.ctx);
			return current;
		}

		function updateStateData ( state, current ) {
			state.data = current.data;
			if (current.mt) state.mt = current.mt;
			if (current.markers) state.markers = current.markers;
		}

		/* [新增] 估算一個緩衝的位元組數（Float32） */
		function bufBytes ( b ) {
			return b && b.length && b.numberOfChannels ? b.length * b.numberOfChannels * 4 : 0;
		}

		/* [新增] 統計復原＋重做堆疊佔用的位元組數；同一個緩衝被多筆狀態共用時只算一次 */
		q.getStateBytes = function () {
			var seen = new Set (), total = 0;
			function add ( b ) {
				if (!b || seen.has ( b )) return ;
				seen.add ( b );
				total += bufBytes ( b );
			}
			function scan ( list ) {
				for (var i = 0; i < list.length; ++i) {
					var s = list[i];
					add ( s.data );
					if (s.mt && s.mt.clips)
						for (var k = 0; k < s.mt.clips.length; ++k) add ( s.mt.clips[k].buffer );
				}
			}
			scan ( undo_state_list );
			scan ( redo_state_list );
			return total;
		};

		/* [新增] 超過上限就丟最舊的復原狀態，但至少保留最近 1 步，確保剛做的編輯一定能復原 */
		function trimToBudget () {
			var dropped = 0;
			while (undo_state_list.length > 1 && q.getStateBytes () > _max_bytes) {
				undo_state_list.shift ();
				++dropped;
			}
			return dropped;
		}

		q.getLastUndoState = function () {
			return (undo_state_list [ undo_state_list.length - 1]);
		};

		q.pushUndoState = function ( state ) {
			if (!state) return (false);

			if (!state.id) state.id = ++_id;
			if (undo_state_list.length >= _depth) undo_state_list.shift ();

			if (undo_state_list.length > 0)
			{
				if (undo_state_list[undo_state_list.length - 1].id !== state.id - 1)
					undo_state_list = [];
			}
			if (redo_state_list.length > 0)
			{
				if (redo_state_list[0].id !== state.id + 1)
					redo_state_list = [];
			}

			undo_state_list.push ( state );

			/* [新增] 記憶體超限時裁掉最舊的步驟，並通知介面（可顯示佔用量） */
			var dropped = trimToBudget ();
			_fireEvent ( 'StateMemory', q.getStateBytes (), _max_bytes, dropped );

			_fireEvent ( 'StatePush', undo_state_list.length );
			_fireEvent ( 'DidStateChange', undo_state_list, redo_state_list);

			return (true);
		};

		q.popUndoState = function () {
			var last_state =undo_state_list.pop ();

			if (last_state) {
				if (redo_state_list.length > 0)
				{
					if (redo_state_list[0].id !== last_state.id + 1)
						redo_state_list = [];
				}

				var current = currentStateFor ( last_state );

				_fireEvent ( 'StateDidPop', last_state, 1 );

				updateStateData ( last_state, current );
				redo_state_list.unshift (last_state);

				_fireEvent ( 'DidStateChange', undo_state_list, redo_state_list);
			}

			return (last_state);
		};

		q.shiftRedoState = function () {
			var last_state = redo_state_list.shift ();

			if (last_state) {
				if (undo_state_list.length > 0)
				{
					if (undo_state_list[undo_state_list.length - 1].id !== last_state.id - 1)
						undo_state_list = [];
				}

				var current = currentStateFor ( last_state );

				_fireEvent ( 'StateDidPop', last_state, 0 );

				updateStateData ( last_state, current );
				undo_state_list.push (last_state);

				_fireEvent ( 'DidStateChange', undo_state_list, redo_state_list);
			}

			return (last_state);
		};

		/* [新增] 缺檔的占位緩衝補上真音訊後，復原／重做紀錄裡的舊緩衝一併換掉（不然復原會翻出靜音的占位） */
		q.replaceBuffer = function ( oldb, newb ) {
			function fix ( list ) {
				for (var i = 0; i < list.length; ++i) {
					var s = list[i];
					if (s.data === oldb) s.data = newb;
					if (s.mt && s.mt.clips)
						for (var k = 0; k < s.mt.clips.length; ++k)
							if (s.mt.clips[k].buffer === oldb) s.mt.clips[k].buffer = newb;
				}
			}
			fix ( undo_state_list );
			fix ( redo_state_list );
		};

		q.clearAllState = function () {
			undo_state_list = [];
			redo_state_list = [];

			_fireEvent ( 'StateClearAll' );
			_fireEvent ( 'DidStateChange', [], []);
		};

		_listenFor ('StateRequestPush', function ( _state ) {
			q.pushUndoState ( _state );
		});
		_listenFor ('StateRequestUndo', function () {
			q.popUndoState ();
		});
		_listenFor ('StateRequestRedo', function () {
			q.shiftRedoState ();
		});
		_listenFor ('StateRequestClearAll', function () {
			q.clearAllState ();
		});
		_listenFor ('StateRequestLastState', function () {
			_fireEvent ('StateDidLastState', q.getLastUndoState ());
		});

	};

	PKAE._deps.state = PKState;

})( PKAudioEditor );
