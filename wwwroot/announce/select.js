
async function loadPublicTrainCards() {
  document.querySelectorAll('button').forEach(btn => {
    const t = btn.textContent.trim();
    if (t.includes('管理') || t.includes('書出') || t.includes('読込')) {
      btn.style.display = 'none';
    }
  });

  const headerTitle = document.querySelector('h1, .header-title, header div');
  if (headerTitle && !headerTitle.textContent.includes('Web公開版')) {
    headerTitle.textContent = headerTitle.textContent.trim() + '（Web公開版）';
  }

  const listEl = document.getElementById('trainCardList');
  listEl.innerHTML = '<div style="color:#ccc; text-align:center; padding:30px;">データを読み込み中...</div>';

  try {
    const res = await fetch(`./public_data.json?t=${Date.now()}`);
    if (!res.ok) throw new Error('public_data.json が見つかりません');
    const data = await res.json();
    const trains = data.trains || [];

    listEl.innerHTML = '';
    if (trains.length === 0) {
      listEl.innerHTML = '<div style="color:#ccc; text-align:center; padding:30px;">公開中の列車データがありません</div>';
      return;
    }

    trains.sort((a, b) => {
      const lineA = a.line === 'OTHER' ? 'ZZZZ' : (a.line || '');
      const lineB = b.line === 'OTHER' ? 'ZZZZ' : (b.line || '');
      const lineCmp = lineA.localeCompare(lineB, 'en');
      if (lineCmp !== 0) return lineCmp;
      return (a.name || '').localeCompare(b.name || '', 'ja', { numeric: true });
    });

    trains.forEach((tr) => {
      const card = document.createElement('a');
      card.href = `index.html?trainId=${tr.id}`;
      card.className = 'train-card';

      const lineClass = tr.line === 'OTHER' ? 'c-OTHER' : `c-${tr.line}`;
      const lineText = tr.line === 'OTHER' ? '他' : tr.line;
      const noteHtml = tr.note ? `<div class="train-card-note">（${tr.note}）</div>` : '';

      card.innerHTML = `
        <div class="line-symbol ${lineClass}">${lineText}</div>
        <div class="train-card-info">
          <div class="train-card-main">${tr.name}</div>
          ${noteHtml}
        </div>
      `;
      listEl.appendChild(card);
    });
  } catch (err) {
    listEl.innerHTML = `<div style="color:#fca5a5; text-align:center; padding:30px;">まだデータを作成中です。しばらくお待ちください。</div>`;
  }
}

loadPublicTrainCards();
(function setupWebTabletView() {
  document.documentElement.style.cssText = 'margin:0; padding:0; width:100%; height:100%; background:#000; overflow:hidden; -webkit-text-size-adjust:none; text-size-adjust:none;';
  document.body.style.cssText = 'margin:0; padding:0; width:100%; height:100%; background:#000; display:flex; align-items:center; justify-content:center; overflow:hidden; -webkit-text-size-adjust:none; text-size-adjust:none;';

  const screenEl = document.querySelector('.screen') || document.body.firstElementChild;
  if (!screenEl) return;

  function applyTabletScale() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const logicalW = 600;
    const logicalH = vh > vw ? Math.round(600 * (vh / vw)) : 800;
    const scale = Math.min(vw / logicalW, vh / logicalH);

    screenEl.style.setProperty('width', logicalW + 'px', 'important');
    screenEl.style.setProperty('max-width', 'none', 'important');
    screenEl.style.setProperty('height', logicalH + 'px', 'important');
    screenEl.style.setProperty('max-height', 'none', 'important');
    screenEl.style.setProperty('margin', '0', 'important');
    screenEl.style.setProperty('flex-shrink', '0', 'important');
    screenEl.style.setProperty('transform-origin', 'center center', 'important');
    screenEl.style.setProperty('transform', `scale(${scale})`, 'important');
  }

  applyTabletScale();
  window.addEventListener('resize', applyTabletScale);

  const tryFullscreen = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().then(() => {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('portrait').catch(() => {});
        }
        setTimeout(applyTabletScale, 150);
      }).catch(() => {});
    }
    document.removeEventListener('pointerdown', tryFullscreen);
  };
  document.addEventListener('pointerdown', tryFullscreen, { once: true });
})();
