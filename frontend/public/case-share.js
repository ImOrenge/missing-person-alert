// Shared by the React map and the server-rendered case page.
(() => {
  const lifetime = 60000;
  let dismiss;
  window.openCaseShare = ({id, url, onAttempt, onResult, onClose}) => {
    dismiss?.();
    const dialog = document.createElement('dialog');
    dialog.className = 'ma-share';
    dialog.setAttribute('aria-labelledby', 'ma-share-heading');
    dialog.innerHTML = `
      <style>
        dialog.ma-share{margin:auto;width:min(94vw,460px);max-height:94vh;max-height:94dvh;overflow:auto;border:0;border-radius:16px;padding:20px;background:white;color:#172d44;text-align:left;box-sizing:border-box;line-height:1.55;font:inherit}
        .ma-share::backdrop{background:#071c32aa}
        .ma-share [hidden]{display:none!important}
        .ma-share header,.ma-share nav,.ma-share .actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;position:static;background:white;color:inherit;padding:0;margin:0;border:0}
        .ma-share header{justify-content:space-between}
        .ma-share h2{font-size:20px;font-weight:700;margin:0}
        .ma-share button{min-height:46px;padding:9px 14px;background:white;color:#143458;border:1px solid #9eafc0;border-radius:9px;font:inherit;font-weight:650;cursor:pointer}
        .ma-share button:disabled{opacity:.55;cursor:default}
        .ma-share .actions button{flex:1}
        .ma-share button.primary{flex:1 0 100%;color:white;background:#143c64}
        .ma-share img{width:100%;display:block;height:min(24vh,220px);object-fit:contain;background:#f1f5f9;border-radius:10px;margin-top:10px}
        .ma-share button.preview{display:block;width:100%;padding:0;border:0;font-size:14px}
        .ma-share .preview[aria-expanded=true] img{height:auto}
        .ma-share p{margin:12px 0;font-size:15px;line-height:1.55}
        .ma-share .message{white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;padding:14px;background:#f1f5f9;border-radius:10px}
        .ma-share nav{margin-top:16px;border-top:1px solid #dde5ee;padding-top:12px}
        .ma-share a{color:#144c81;text-decoration:underline;padding:6px 0;font-size:14px}
        @media(max-width:480px){dialog.ma-share{padding:16px}.ma-share nav{margin-top:10px;padding-top:6px}.ma-share p{margin:10px 0}}
      </style>
      <header><h2 id="ma-share-heading">실종자 정보 공유</h2><button data-close aria-label="공유 창 닫기" autofocus>닫기</button></header>
      <p role="status"></p>
      <button class="preview" hidden aria-expanded="false">
        <img alt="사진, 안내문, 사건 링크와 QR 코드가 포함된 공유 이미지">
        <span>공유 이미지 크게 보기</span>
      </button>
      <section hidden>
        <p class="message" tabindex="0"></p>
        <div class="actions">
          <button class="primary" hidden></button>
          <button data-save hidden>사진 저장</button>
          <button data-copy>문구·링크 복사</button>
        </div>
        <p data-help></p>
      </section>
      <p role="alert"></p>
      <button data-retry hidden>다시 확인</button>
      <nav aria-label="사건 관리"><a>QR 전단지 만들기</a><a>관심 사건 설정</a><a href="/shares">공유 기록</a></nav>`;
    const find = selector => dialog.querySelector(selector);
    const status = find('[role=status]'), notice = find('[role=alert]'), img = find('img');
    const section = find('section'), message = find('.message'), share = find('.primary');
    const preview = find('.preview');
    function expand(value) {
      preview.setAttribute('aria-expanded', String(value));
      preview.querySelector('span').textContent = value ? '공유 이미지 줄이기' : '공유 이미지 크게 보기';
    }
    preview.onclick = () => expand(preview.getAttribute('aria-expanded') !== 'true');
    const copy = find('[data-copy]'), save = find('[data-save]'), retry = find('[data-retry]');
    const key = encodeURIComponent(id);
    find('nav a').href = '/flyer?personId=' + key;
    find('nav a:nth-child(2)').href = '/alerts?personId=' + key;
    let controller, timer, expires = 0, objectUrl, payload, disposed = false, busy = false;
    function clear() {
      controller?.abort();
      clearTimeout(timer);
      expires = 0;
      payload = undefined;
      section.hidden = preview.hidden = retry.hidden = save.hidden = share.hidden = true;
      expand(false);
      message.textContent = notice.textContent = '';
      img.removeAttribute('src');
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    function close() {
      if (disposed) return;
      disposed = true;
      clear();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', close);
      dialog.close();
      dialog.remove();
      dismiss = undefined;
      onClose?.();
    }
    function visibility() {
      if (document.hidden) clear();
      else prepare();
    }
    async function check(signal) {
      const response = await fetch('/api/v2/shares/status', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ids:[id]}),
        credentials:'omit', cache:'no-store', signal
      });
      if (!response.ok) throw Error();
      const {items, shareMessage} = await response.json();
      const item = items?.find(row => row.id === id);
      if (!item) throw Error();
      if (item.state === 'active' && !shareMessage?.trim()) throw Error();
      return {...item, text:shareMessage};
    }
    function supported(data) {
      try {
        return window.isSecureContext && typeof navigator.share === 'function' &&
          (typeof navigator.canShare === 'function' ? navigator.canShare(data) : !data.files);
      } catch { return false; }
    }
    function lock(value) {
      busy = value;
      share.disabled = copy.disabled = save.disabled = retry.disabled = value;
    }
    async function prepare() {
      clear();
      if (disposed || document.hidden) return;
      controller = new AbortController();
      const {signal} = controller;
      status.textContent = '공개 상태와 사진을 확인하고 있습니다.';
      notice.textContent = '';
      const timeout = setTimeout(() => { if (!signal.aborted) {
        clear();
        status.textContent = '확인 시간이 초과되었습니다.';
        retry.hidden = false;
      } }, 20000);
      try {
        let item = await check(signal), file, failed = false;
        if (signal.aborted) return;
        if (item.state === 'active' && item.sharePhotoAllowed) {
          try {
            const response = await fetch('/api/v2/shares/photo/' + key, {signal, cache:'no-store', credentials:'omit'});
            if (!response.ok) throw Error();
            const blob = await response.blob();
            if (signal.aborted) return;
            if (blob.type !== 'image/jpeg' || !blob.size || blob.size > 6 * 1024 * 1024) throw Error();
            objectUrl = URL.createObjectURL(blob);
            img.src = objectUrl;
            await img.decode();
            if (signal.aborted) return;
            file = new File([blob], 'missingalert.jpg', {type:'image/jpeg'});
          } catch {
            if (signal.aborted) return;
            failed = true;
            img.removeAttribute('src');
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = null;
            item = await check(signal);
          }
        }
        if (signal.aborted) return;
        if (item.state !== 'active') {
          status.textContent = item.state === 'closed' ? '공개가 종료되었습니다. 저장한 사진과 게시물을 삭제해 주세요.' : '공개 상태를 확인할 수 없습니다.';
          retry.hidden = item.state === 'closed';
          return;
        }
        const base = {title:'공개 수색 정보', text:item.text, url};
        const withFile = file && {...base, files:[file]};
        payload = withFile && supported(withFile) ? withFile : supported(base) ? base : null;
        status.textContent = file ? '사진에 안내문과 링크, QR 코드가 함께 들어갑니다.' :
          failed ? '사진을 불러오지 못했습니다. 다시 확인하거나 문구와 링크만 공유할 수 있습니다.' :
          '외부에 공유할 수 있는 사진이 없습니다.';
        retry.hidden = !failed;
        message.textContent = item.text + '\n\n' + url;
        section.hidden = false;
        preview.hidden = save.hidden = !file;
        share.hidden = !payload;
        share.textContent = payload?.files ? '사진과 함께 공유' : '문구와 링크만 공유';
        find('[data-help]').textContent = payload?.files ?
          '앱에서 본문이 빠져도 사진 속 QR 코드로 사건을 확인할 수 있습니다. 공유한 사진은 자동으로 회수되지 않습니다.' :
          file ? '이 환경에서는 사진을 직접 첨부해 주세요. 사진을 저장하고 문구와 링크를 복사할 수 있습니다.' :
          payload ? '' : '문구와 링크를 복사해 원하는 앱에 붙여넣으세요.';
        expires = Date.now() + lifetime;
        timer = setTimeout(() => {
          clear();
          status.textContent = '공유하려면 최신 공개 상태를 다시 확인해 주세요.';
          retry.hidden = false;
        }, lifetime);
      } catch {
        if (signal.aborted) return;
        clear();
        status.textContent = '공개 상태를 확인할 수 없습니다.';
        retry.hidden = false;
      } finally { clearTimeout(timeout); }
    }
    function ready() {
      if (busy || disposed) return false;
      if (Date.now() >= expires) { prepare(); return false; }
      notice.textContent = '';
      return true;
    }
    share.onclick = async () => {
      if (!ready() || !payload) return;
      const data = payload;
      lock(true);
      try {
        onAttempt?.('native');
        await navigator.share(data);
        onResult?.('native', !!data.files);
        notice.textContent = '기기 공유창을 열었습니다. 게시 여부는 선택한 앱에서 확인해 주세요.';
      } catch (error) {
        if (error?.name !== 'AbortError') notice.textContent = '공유창을 열지 못했습니다. 다시 시도하거나 사진 저장과 문구 복사를 이용해 주세요.';
      } finally { lock(false); }
    };
    copy.onclick = async () => {
      if (!ready()) return;
      lock(true);
      try {
        onAttempt?.('link');
        await navigator.clipboard.writeText(message.textContent);
        onResult?.('copy', false);
        notice.textContent = '문구와 링크를 복사했습니다.';
      } catch {
        if (!section.hidden) {
          message.focus();
          const range = document.createRange();
          range.selectNodeContents(message);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          notice.textContent = '선택된 문구와 링크를 직접 복사해 주세요.';
        }
      } finally { lock(false); }
    };
    save.onclick = () => {
      if (!ready() || !objectUrl) return;
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'missingalert.jpg';
      link.click();
      onResult?.('photo', true);
      notice.textContent = '사진 저장을 요청했습니다. 저장한 파일을 확인해 주세요.';
    };
    dismiss = close;
    retry.onclick = prepare;
    find('[data-close]').onclick = close;
    dialog.oncancel = close;
    dialog.onclose = close;
    dialog.onclick = event => {
      const r = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) close();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', close);
    document.body.append(dialog);
    dialog.showModal();
    prepare();
    return close;
  };
})();
