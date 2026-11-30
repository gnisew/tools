(function ( w, d ) {

	/* [新增] 螢幕閱讀器朗讀：提示氣泡只存在不到一秒、又是動態插入，直接加 role 常常不會被唸。
	 * 改用一個固定存在、視覺上隱藏的 aria-live 區塊，每次提示把文字寫進去。 */
	var live = null, live_t = 0;
	function announce ( txt ) {
		try {
			if (!txt) return ;
			if (!live || !live.parentNode) {
				live = d.createElement ('div');
				live.setAttribute ('role', 'status');
				live.setAttribute ('aria-live', 'polite');
				live.setAttribute ('aria-atomic', 'true');
				live.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';
				d.body.appendChild ( live );
			}
			live.textContent = '';	/* 先清空，連續相同訊息才會重新朗讀 */
			clearTimeout ( live_t );
			live_t = setTimeout (function () { live && (live.textContent = txt); }, 60);
		}
		catch (e) {}
	}

	function OneUp ( _text, _time, _clss ) {
		var el = d.createElement ('div');
		var cl = 'pk_oneup pk_noselect';

		el.style.cssText = 'margin-top:20px;opacity:0';
		if (_clss) cl = cl + ' ' + _clss;

		el.className = cl;
		el.innerHTML = _text || '';
		el.setAttribute ('aria-hidden', 'true');	/* [新增] 視覺氣泡不重複朗讀，交給上面的 live 區塊 */
		announce ( (el.textContent || '').replace (/\s+/g, ' ').trim () );

		d.body.appendChild ( el );
		setTimeout (function() {
			el.style.cssText = 'margin-top:0px;opacity:1';

			setTimeout (function() {
				el.style.cssText = 'margin-top:-20px;opacity:0';

				setTimeout (function() {
					el.parentNode.removeChild ( el );
					el = null;
				}, 330);
			}, _time || 720);
		}, 25);
	}

	w.OneUp = OneUp;
})( window, document );
