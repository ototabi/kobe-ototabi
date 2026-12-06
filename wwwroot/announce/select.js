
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
    listEl.innerHTML = `<div style="color:#fca5a5; text-align:center; padding:30px;">公開データの読み込み待機中です（public_data.json を配置してください）</div>`;
  }
}

loadPublicTrainCards();
// 縦型タブレット画面フィット＆全画面サポート
(function setupWebTabletView() {
  document.documentElement.style.backgroundColor = '#000';
  document.body.style.margin = '0';
  document.body.style.backgroundColor = '#000';
  document.body.style.display = 'flex';
  document.body.style.justifyContent = 'center';
  document.body.style.minHeight = '100dvh';

  const screenEl = document.querySelector('.screen') || Array.from(document.querySelectorAll('body > div')).find(d => d.offsetWidth >= 580 && d.offsetWidth <= 620);
  if (screenEl) {
    screenEl.style.width = '600px';
    screenEl.style.minHeight = '100dvh';
    screenEl.style.maxHeight = '100dvh';
  }

  // 最初の画面タップ時に全画面＋縦向きロックを試行（対応ブラウザ用）
  const tryFullscreen = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().then(() => {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('portrait').catch(() => {});
        }
      }).catch(() => {});
    }
    document.removeEventListener('pointerdown', tryFullscreen);
  };
  document.addEventListener('pointerdown', tryFullscreen, { once: true });
})();
