let currentTrain = null;
let allSpots = [];
let currentVolume = 5;
let activeAudio = null;
let isPlayingSequence = false;
let isPaused = false;
let currentStationData = null;
let currentQueue = [];
let currentQueueIndex = 0;
let totalDurationSec = 0;
let elapsedTimer = null;
let elapsedSec = 0;
let gapTimeout = null;
let autoStartTimeout = null;
let addedSpotsList = [];
let currentCardIndex = -1;

async function initPlayerScreen() {
  try {
    const res = await fetch(`./public_data.json?t=${Date.now()}`);
    if (!res.ok) throw new Error('public_data.json の読み込みに失敗しました');
    const data = await res.json();

    const trains = data.trains || [];
    allSpots = data.spots || [];

    const params = new URLSearchParams(location.search);
    const idParam = params.get('trainId');
    if (idParam) {
      currentTrain = trains.find(t => String(t.id) === String(idParam));
    }
    if (!currentTrain && trains.length > 0) {
      currentTrain = trains[0];
    }
    if (currentTrain) {
      renderTrainScreen(currentTrain);
    }
  } catch (err) {
    console.error('公開データ読み込みエラー:', err);
  }
}



function renderTrainScreen(train) {
  const titleEl = document.querySelector('.train-title');
  if (titleEl) titleEl.textContent = train.name;

  const routeList = document.querySelector('.route-list');
  if (!routeList) return;

  routeList.innerHTML = '<div class="route-line"></div>';
  routeList.style.overflowY = 'auto';

  const methodText = document.getElementById('btnMethod')?.textContent || '手動';
  let lastStation = '';
  let broadcastCardCount = 0;

  (train.stations || []).forEach((st) => {
    // 1. 「通過駅」
    if (st.timing === '通過駅') {
      const passRow = document.createElement('div');
      passRow.className = 'pass-station-row';
      passRow.textContent = st.stationName;
      routeList.appendChild(passRow);
      return;
    }

    // 2. 「到着前」以外はカードより先に駅見出しバー（青）を追加
    if (st.timing !== '到着前' && st.stationName !== lastStation) {
      const stRow = document.createElement('div');
      stRow.className = 'station-row';
      stRow.dataset.stationName = st.stationName;
      stRow.innerHTML = `<span class="station-dot"></span><span>${st.stationName}</span>`;
      routeList.appendChild(stRow);
      lastStation = st.stationName;
    }

    // 3. 放送カードを生成
    const card = document.createElement('div');
    const cardIdx = broadcastCardCount;
    const defaultColor = st.timing === '到着前' ? 'row-orange-bright' : 'row-pink-muted';
    const initialColor = cardIdx === 0 ? 'row-red-bright' : defaultColor;

    card.className = `broadcast-row ${initialColor}`;
    card.dataset.cardIndex = String(cardIdx);
    card.dataset.stationName = st.stationName;
    card.dataset.timing = st.timing;
    card.dataset.defaultColor = defaultColor;

    card.innerHTML = `
      <span class="broadcast-title">${st.stationName}${st.timing}</span>
      <div class="row-right-area">
        <div class="door-toggle-group">
          <button type="button" class="btn-door-opt" onclick="event.stopPropagation(); selectDoor(this)">左扉開</button>
          <button type="button" class="btn-door-opt" onclick="event.stopPropagation(); selectDoor(this)">右扉開</button>
          <button type="button" class="btn-door-opt selected" onclick="event.stopPropagation(); selectDoor(this)">無し</button>
        </div>
        <span class="row-manual-text">${methodText}</span>
      </div>
    `;

    card.addEventListener('click', () => openPlayScreenForStation(card, st));
    routeList.appendChild(card);
    broadcastCardCount++;

    // 4. 「到着前」の場合はカードの下に駅見出しバー（青）を追加
    if (st.timing === '到着前' && st.stationName !== lastStation) {
      const stRow = document.createElement('div');
      stRow.className = 'station-row';
      stRow.dataset.stationName = st.stationName;
      stRow.innerHTML = `<span class="station-dot"></span><span>${st.stationName}</span>`;
      routeList.appendChild(stRow);
      lastStation = st.stationName;
    }
  });

  // 青い縦線がスクロール余白の一番下まで途切れないように伸ばす
  const routeLine = routeList.querySelector('.route-line');
  if (routeLine) {
    routeLine.style.height = routeList.scrollHeight + 'px';
  }
}

function attachDemoCardEvents() {
  document.querySelectorAll('.broadcast-row').forEach(card => {
    card.addEventListener('click', () => {
      const title = card.querySelector('.broadcast-title')?.textContent || 'サンプル放送';
      const dummyStation = {
        stationName: title,
        timing: '',
        parts: [{
          type: 'voice',
          ja: { text: 'ご案内いたします。この電車は、普通 嵯峨嵐山行きです。', audio: null },
          en: { text: '', audio: null },
          zh: { text: '', audio: null },
          ko: { text: '', audio: null }
        }]
      };
      openPlayScreenForStation(card, dummyStation);
    });
  });
}

function getActiveLanguages() {
  const btns = document.querySelectorAll('.lang-group .btn-lang');
  const map = ['ja', 'en', 'zh', 'ko'];
  const active = [];
  btns.forEach((btn, i) => {
    if (btn.classList.contains('active') && map[i]) active.push(map[i]);
  });
  return active;
}

// 音声の長さを事前計測する関数
function getAudioDuration(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) { resolve(0); return; }
    const temp = new Audio(dataUrl);
    temp.onloadedmetadata = () => resolve(isFinite(temp.duration) ? temp.duration : 0);
    temp.onerror = () => resolve(0);
  });
}

function formatSec(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
async function openPlayScreenForStation(cardEl, stationData) {
  stopPlaybackOnly();
  currentStationData = stationData;
  currentCardIndex = cardEl.dataset.cardIndex !== undefined ? Number(cardEl.dataset.cardIndex) : -1;

openPlayScreenForStation
  // 2. ヘッダータイトルと扉状態の引き継ぎ
  const titleText = `${stationData.stationName}${stationData.timing}`;
  document.getElementById('playHeaderTitle').textContent = titleText;

  const selectedDoorBtn = cardEl.querySelector('.btn-door-opt.selected');
  const doorState = selectedDoorBtn ? selectedDoorBtn.textContent.trim() : '無し';
  document.querySelectorAll('#playDoorRow .play-door-btn').forEach(b => {
    b.classList.toggle('selected', b.textContent.trim() === doorState);
  });

  // 3. 放送言語バッジの初期状態（選択されていない言語は非表示にする）
  const activeLangs = getActiveLanguages();
  document.querySelectorAll('#playLangBadges .play-lang-badge').forEach(badge => {
    const l = badge.dataset.lang;
    badge.classList.remove('moving-active', 'settled-active');
    if (activeLangs.includes(l)) {
      badge.style.display = 'flex';
      badge.classList.add('moving-active');
    } else {
      badge.style.display = 'none';
    }
  });


  // 追加するスポット放送は最初はすべてOFF（なし）＋スロットを空にする
  addedSpotsList = [];
  renderAddedSpotSlots();
  ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => {
    const mini = document.getElementById(id);
    if (mini) mini.classList.remove('on');
  });

  // 4. 再生キュー・文面・総時間（(音声の個数 - 1)秒の間隔込み）を計算
  await buildQueueAndDuration(stationData, doorState, activeLangs);

  // 5. ボタンを最初は「▶ 再生」にセット
  setPlayButtonUI(false);

  // 6. 下から上へアクセレーション付きでスライドイン
  const overlay = document.getElementById('playOverlay');
  overlay.classList.add('open');

  // スライド完了（0.42秒後）に言語バッジを0.1秒で淡いオレンジ＋灰字へ変更
  setTimeout(() => {
    document.querySelectorAll('#playLangBadges .play-lang-badge.moving-active').forEach(badge => {
      badge.classList.remove('moving-active');
      badge.classList.add('settled-active');
    });

    // 自動モードの場合は、上り切ってから0.5秒後に一時停止マークに切り替えて再生開始
    const isAuto = document.getElementById('btnMethod')?.textContent.trim() === '自動';
    if (isAuto) {
      autoStartTimeout = setTimeout(() => {
        startOrResumeSequence();
      }, 500);
    }
  }, 420);
}

async function buildQueueAndDuration(stationData, doorState, activeLangs) {
  currentQueue = [];
  const langLabelMap = { ja: '日：', en: '英：', zh: '中：', ko: '韓：' };
  const isTransferOn = document.getElementById('playTrOn')?.classList.contains('on');

  // 扉状態（右扉開 / 左扉開）に対応するスポット放送（「右扉開案内」「左扉開案内」）を取得
  let targetExitSpot = null;
  if (doorState === '右扉開' || doorState === '左扉開') {
    const exactName = `${doorState}案内`; // 「右扉開案内」または「左扉開案内」
    targetExitSpot = allSpots.find(s =>
      (s.name === exactName || s.name.includes(doorState)) &&
      (s.targetTrainIds.includes('ALL') || s.targetTrainIds.includes(String(currentTrain?.id)))
    );
  }

  // 1. 基本放送・乗換案内・出口案内を言語ごとに組み立てる（音声があるもののみ）
  activeLangs.forEach(lang => {
    (stationData.parts || []).forEach(part => {
      if (part.type === 'voice') {
        const audio = part[lang]?.audio || null;
        const text = part[lang]?.text || '';
        if (audio) {
          currentQueue.push({
            audio: audio,
            displayText: text ? `${langLabelMap[lang]}${text}` : ''
          });
        }
      } else if (part.type === 'transfer' && isTransferOn) {
        const audio = part[lang]?.audio || null;
        const text = part[lang]?.text || '';
        if (audio) {
          currentQueue.push({
            audio: audio,
            displayText: text ? `${langLabelMap[lang]}${text}` : ''
          });
        }
      } else if (part.type === 'exit' && targetExitSpot) {
        const audio = targetExitSpot[lang]?.audio || null;
        const text = targetExitSpot[lang]?.text || '';
        if (audio) {
          currentQueue.push({
            audio: audio,
            displayText: text ? `${langLabelMap[lang]}${text}` : ''
          });
        }
      }
    });
  });

  // 2. 追加されたスポット放送（最大2件）を選択中のスポット言語で追加（音声があるもののみ）
  const spotLangs = getActiveSpotLanguages();
  if (addedSpotsList.length > 0 && spotLangs.length > 0) {
    spotLangs.forEach(lang => {
      addedSpotsList.forEach(spot => {
        const audio = spot[lang]?.audio || null;
        const text = spot[lang]?.text || '';
        if (audio) {
          currentQueue.push({
            audio: audio,
            displayText: text ? `${langLabelMap[lang]}${text}` : ''
          });
        }
      });
    });
  }

  // 初期状態は放送文面を空白にする
  const box = document.getElementById('playScriptBox');
  if (box) box.textContent = '';

  // 総時間の計算：音声ファイルの長さをそのまま合計
  let sumAudioSec = 0;
  for (const item of currentQueue) {
    if (item.audio) {
      sumAudioSec += await getAudioDuration(item.audio);
    }
  }
  totalDurationSec = Math.round(sumAudioSec);
  elapsedSec = 0;
  currentQueueIndex = 0;
  document.getElementById('timeCounter').textContent = `00:00 / ${formatSec(totalDurationSec)}`;
}

function playQueueStep() {
  if (!isPlayingSequence || isPaused) return;

  if (currentQueueIndex >= currentQueue.length) {
    document.getElementById('timeCounter').textContent = `${formatSec(totalDurationSec)} / ${formatSec(totalDurationSec)}`;
    setTimeout(() => {
      stopAndClosePlayOverlay(true);
    }, 300);
    return;
  }

  const item = currentQueue[currentQueueIndex];
  if (!item.audio) {
    currentQueueIndex++;
    playQueueStep();
    return;
  }

  // 音声があるパーツだけ文面を表示して再生
  showSingleScript(currentQueueIndex);

  const audio = new Audio(item.audio);
  audio.volume = currentVolume / 10;
  activeAudio = audio;

  audio.onended = () => {
    activeAudio = null;
    currentQueueIndex++;
    playQueueStep();
  };

  audio.onerror = () => {
    activeAudio = null;
    currentQueueIndex++;
    playQueueStep();
  };

  audio.play().catch(() => {});
}

async function selectPlayDoor(btn) {
  document.querySelectorAll('#playDoorRow .play-door-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
  await rebuildWithAddedSpotsIfIdle();
}

// 指定した番号の1パーツ分の文面だけを画面に表示する関数
function showSingleScript(index) {
  const box = document.getElementById('playScriptBox');
  if (!box) return;

  if (currentQueue.length === 0) {
    box.textContent = '（放送文面が未登録です）';
    return;
  }

  const target = currentQueue[index] || currentQueue[0];
  box.textContent = target.displayText || '';
}

function playQueueStep() {
  if (!isPlayingSequence || isPaused) return;

  if (currentQueueIndex >= currentQueue.length) {
    document.getElementById('timeCounter').textContent = `${formatSec(totalDurationSec)} / ${formatSec(totalDurationSec)}`;
    setTimeout(() => {
      stopAndClosePlayOverlay(true);
    }, 300);
    return;
  }

  const item = currentQueue[currentQueueIndex];
  // 今のパーツの文面に切り替える
  showSingleScript(currentQueueIndex);

  if (!item.audio) {
    // 音声ファイルが未登録のパーツは1秒表示してから次へ
    currentQueueIndex++;
    if (currentQueueIndex < currentQueue.length && isPlayingSequence && !isPaused) {
      gapTimeout = setTimeout(() => {
        playQueueStep();
      }, 1000);
    } else {
      playQueueStep();
    }
    return;
  }

  if (!item.audio) {
    // 音声ファイルが未登録のパーツはすぐ次へ進む
    currentQueueIndex++;
    playQueueStep();
    return;
  }

  const audio = new Audio(item.audio);
  audio.volume = currentVolume / 10;
  activeAudio = audio;

  audio.onended = () => {
    activeAudio = null;
    currentQueueIndex++;
    // 1秒待たずに即座に次の音声＆文面へ切り替える
    playQueueStep();
  };

  audio.play().catch(() => {});
}

function stopPlaybackOnly() {
  isPlayingSequence = false;
  isPaused = false;
  clearTimeout(autoStartTimeout);
  clearTimeout(gapTimeout);
  clearInterval(elapsedTimer);
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  setPlayButtonUI(false);
}
function setPlayButtonUI(playing) {
  const icon = document.getElementById('ppIcon');
  const label = document.getElementById('ppLabel');
  if (playing) {
    icon.textContent = '⏸';
    icon.style.transform = 'scaleY(1.4)';
    label.textContent = '一時停止';
  } else {
    icon.textContent = '▶';
    icon.style.transform = 'scaleY(1)';
    label.textContent = '再生';
  }
}

function togglePlayPause() {
  if (isPlayingSequence && !isPaused) {
    isPaused = true;
    if (activeAudio) activeAudio.pause();
    clearTimeout(gapTimeout);
    clearInterval(elapsedTimer);
    setPlayButtonUI(false);
  } else {
    startOrResumeSequence();
  }
}

function startOrResumeSequence() {
  if (currentQueue.length === 0) return;

  if (isPaused) {
    isPaused = false;
    setPlayButtonUI(true);
    startElapsedTimer();
    if (activeAudio) {
      activeAudio.play().catch(() => {});
    } else {
      playQueueStep();
    }
    return;
  }

  isPlayingSequence = true;
  isPaused = false;
  currentQueueIndex = 0;
  elapsedSec = 0;
  setPlayButtonUI(true);
  startElapsedTimer();
  playQueueStep();
}

function startElapsedTimer() {
  clearInterval(elapsedTimer);
  elapsedTimer = setInterval(() => {
    if (!isPlayingSequence || isPaused) return;
    elapsedSec++;
    if (elapsedSec > totalDurationSec) elapsedSec = totalDurationSec;
    document.getElementById('timeCounter').textContent = `${formatSec(elapsedSec)} / ${formatSec(totalDurationSec)}`;
  }, 1000);
}
function stopAndClosePlayOverlay(isCompleted = false) {
  stopPlaybackOnly();
  const overlay = document.getElementById('playOverlay');
  overlay.classList.remove('open');
  document.querySelectorAll('.broadcast-row').forEach(r => r.classList.remove('tapped-cyan'));

  if (isCompleted && currentCardIndex >= 0) {
    advanceToNextBroadcastCard(currentCardIndex);
  }
}

function advanceToNextBroadcastCard(finishedIdx) {
  const cards = Array.from(document.querySelectorAll('.route-list .broadcast-row'));
  const nextIdx = finishedIdx + 1;

  cards.forEach((card, idx) => {
    card.classList.remove('row-red-bright', 'row-orange-bright', 'row-pink-muted', 'row-done-grey');
    if (idx <= finishedIdx) {
      // 終わったカードとその前のカードを灰色にする
      card.classList.add('row-done-grey');
    } else if (idx === nextIdx) {
      // 次の放送場面を赤色にする
      card.classList.add('row-red-bright');
    } else {
      // それ以降は本来の未再生色
      card.classList.add(card.dataset.defaultColor || 'row-pink-muted');
    }
  });

  // 「自動」モードのときは、再生画面が下に消え切って（0.85秒）から0.7秒後（計1.55秒後）にスライドする
  const isAuto = document.getElementById('btnMethod')?.textContent.trim() === '自動';
  const nextCard = cards[nextIdx];
  if (isAuto && nextCard) {
    const routeList = document.querySelector('.route-list');
    if (!routeList) return;

    let targetTopEl = nextCard;
    if (nextCard.dataset.timing !== '到着前') {
      const stHeader = routeList.querySelector(`.station-row[data-station-name="${nextCard.dataset.stationName}"]`);
      if (stHeader) targetTopEl = stHeader;
    }

    // 最後のカードが下部バーの直前に来る位置を上限とし、それ以上はスクロールしない
    const maxScrollTop = Math.max(0, routeList.scrollHeight - routeList.clientHeight);
    const targetScrollTop = Math.min(targetTopEl.offsetTop, maxScrollTop);

    setTimeout(() => {
      smoothPushScroll(routeList, targetScrollTop, 650);
    }, 1550); // 下に消える時間(850ms) ＋ 待機(700ms) = 1550ms
  }
}

// ぐっと押し上げて最後ゆっくり止まるイーズアウト・スクロール
function smoothPushScroll(container, targetTop, duration) {
  const startTop = container.scrollTop;
  const distance = targetTop - startTop;
  if (Math.abs(distance) < 2) return; // すでに同じ位置なら移動しない

  const startTime = performance.now();
  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // 最初はぐっと進み、最後ゆっくり減速するイーズアウト曲線
    const ease = 1 - Math.pow(1 - progress, 3);
    container.scrollTop = startTop + distance * ease;
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }
  requestAnimationFrame(step);
}

async function selectPlayDoor(btn) {
  document.querySelectorAll('#playDoorRow .play-door-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');

  // 再生画面で扉を変えた場合、再生停止中ならキューと時間を再計算
  if (!isPlayingSequence && currentStationData) {
    const doorState = btn.textContent.trim();
    const activeLangs = getActiveLanguages();
    await buildQueueAndDuration(currentStationData, doorState, activeLangs);
  }
}

async function syncTransfer(isOn) {
  setTransfer(isOn);
  const pOff = document.getElementById('playTrOff');
  const pOn = document.getElementById('playTrOn');
  if (pOff && pOn) {
    pOff.className = isOn ? 'btn-play-tr off' : 'btn-play-tr on';
    pOn.className = isOn ? 'btn-play-tr on' : 'btn-play-tr off';
  }
  await rebuildWithAddedSpotsIfIdle();
}

function setupBottomControls() {
  const btnTopLeft = document.querySelector('.btn-top-left');
  if (btnTopLeft) btnTopLeft.onclick = () => { location.href = 'select.html'; };

  const btnEnd = document.querySelector('.btn-end');
  if (btnEnd) btnEnd.onclick = () => { location.href = 'select.html'; };

  const btnSpot = document.querySelector('.btn-spot');
  if (btnSpot) btnSpot.onclick = () => openSpotModal();

  const btnSettings = document.querySelector('.btn-settings');
  if (btnSettings) btnSettings.onclick = () => openVolumeModal();
}

function toggleLang(btn) {
  btn.classList.toggle('active');
  btn.classList.toggle('inactive');
}

function toggleMethod(btn) {
  const isManual = btn.textContent === '手動';
  const nextText = isManual ? '自動' : '手動';
  btn.textContent = nextText;
  btn.style.backgroundColor = isManual ? '#d91e1e' : '#5c11c4';
  btn.style.borderColor = isManual ? '#ff9999' : '#d4b8ff';
  document.querySelectorAll('.row-manual-text').forEach(el => { el.textContent = nextText; });
}

function selectDoor(btn) {
  const group = btn.parentElement;
  group.querySelectorAll('.btn-door-opt').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
}

function setTransfer(isOn) {
  const offBtn = document.getElementById('trOff');
  const onBtn = document.getElementById('trOn');
  if (offBtn && onBtn) {
    onBtn.className = isOn ? 'btn-transfer on' : 'btn-transfer off';
    offBtn.className = isOn ? 'btn-transfer off' : 'btn-transfer on';
  }
}

function toggleSpotLang(el) {
  el.classList.toggle('on');
  rebuildWithAddedSpotsIfIdle();
}

function getActiveSpotLanguages() {
  const active = [];
  ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('on')) {
      active.push(el.dataset.lang);
    }
  });
  return active;
}

function renderAddedSpotSlots() {
  const rows = document.querySelectorAll('.spot-slot-box .spot-slot-row');
  rows.forEach((row, idx) => {
    const spot = addedSpotsList[idx];
    if (spot) {
      row.style.cssText = 'height:34px; background:#fff; border-bottom:1px solid #ebebeb; display:flex; align-items:center; justify-content:space-between; padding:0 10px; font-size:13px; font-weight:bold; color:#333;';
      row.innerHTML = `
        <span>${spot.name}</span>
        <button type="button" onclick="removeAddedSpot(${idx})" style="background:#fee2e2; color:#dc2626; border:1px solid #fca5a5; border-radius:3px; padding:1px 6px; font-size:11px; cursor:pointer;">削除</button>
      `;
    } else {
      row.style.cssText = 'height:34px; background:#fff; border-bottom:1px solid #ebebeb;';
      row.innerHTML = '';
    }
  });
}

function removeAddedSpot(index) {
  addedSpotsList.splice(index, 1);
  renderAddedSpotSlots();
  if (addedSpotsList.length === 0) {
    ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('on');
    });
  }
  rebuildWithAddedSpotsIfIdle();
}

async function rebuildWithAddedSpotsIfIdle() {
  if (!isPlayingSequence && currentStationData) {
    const selectedDoorBtn = document.querySelector('#playDoorRow .play-door-btn.selected');
    const doorState = selectedDoorBtn ? selectedDoorBtn.textContent.trim() : '無し';
    await buildQueueAndDuration(currentStationData, doorState, getActiveLanguages());
  }
}

let currentSpotData = null;
let spotQueue = [];
let spotQueueIndex = 0;
let spotIsPlaying = false;
let spotIsPaused = false;
let spotIsLooping = false;
let spotActiveAudio = null;
let spotTotalSec = 0;
let spotElapsedSec = 0;
let spotElapsedTimer = null;

function openSpotModal() {
  const existing = document.getElementById('spotModalOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'spotModalOverlay';
  overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.75); display:flex; justify-content:center; align-items:center; z-index:999;';

  const box = document.createElement('div');
  box.style.cssText = 'width:540px; max-height:680px; background:#26272b; border:2px solid #ff269e; border-radius:8px; display:flex; flex-direction:column; overflow:hidden; color:#fff;';

  const header = document.createElement('div');
  header.style.cssText = 'padding:12px 16px; background:#1c1d21; display:flex; justify-content:space-between; align-items:center; font-weight:bold;';
  header.innerHTML = '<span>スポット放送選択</span><button id="closeSpotBtn" style="background:#4b5563; color:#fff; border:none; padding:6px 14px; border-radius:4px; cursor:pointer;">閉じる</button>';

  const tabs = document.createElement('div');
  tabs.style.cssText = 'display:grid; grid-template-columns:repeat(4,1fr); gap:4px; padding:8px; background:#1e1e1e;';
  const categories = ['列車案内', '接続案内等', '到着・発車', '啓発放送等'];
  let activeCat = categories[0];

  const listArea = document.createElement('div');
  listArea.style.cssText = 'padding:12px; display:flex; flex-direction:column; gap:8px; overflow-y:auto; min-height:240px;';

  const isPlayOverlayOpen = document.getElementById('playOverlay')?.classList.contains('open');

  function renderSpotButtons() {
    listArea.innerHTML = '';
    const filtered = allSpots.filter(s =>
      s.category === activeCat &&
      (s.targetTrainIds.includes('ALL') || s.targetTrainIds.includes(String(currentTrain?.id)))
    );

    if (filtered.length === 0) {
      listArea.innerHTML = '<div style="color:#9ca3af; text-align:center; padding:40px 0;">このカテゴリーにスポット放送がありません</div>';
      return;
    }

    filtered.forEach(spot => {
      const btn = document.createElement('button');
      btn.textContent = spot.name;
      btn.style.cssText = 'height:46px; background:#be185d; border:1px solid #f9a8d4; border-radius:5px; color:#fff; font-size:15px; font-weight:bold; cursor:pointer; text-align:left; padding:0 14px;';
      btn.onclick = async () => {
        if (isPlayOverlayOpen) {
          if (addedSpotsList.length >= 2) {
            alert('追加できるスポット放送は2件までです。');
            return;
          }
          const isFirstAddition = addedSpotsList.length === 0;
          addedSpotsList.push(spot);
          renderAddedSpotSlots();

          if (isFirstAddition) {
            document.getElementById('miniJa')?.classList.add('on');
            document.getElementById('miniEn')?.classList.add('on');
          }
          await rebuildWithAddedSpotsIfIdle();
          overlay.remove();
        } else {
          // メイン画面から開いた場合は、スポット放送専用再生画面を開く
          overlay.remove();
          openSpotPlayScreen(spot);
        }
      };
      listArea.appendChild(btn);
    });
  }

  categories.forEach(cat => {
    const tBtn = document.createElement('button');
    tBtn.textContent = cat;
    tBtn.style.cssText = 'height:34px; border:none; border-radius:4px; font-size:12px; font-weight:bold; cursor:pointer; color:#fff;';
    tBtn.style.background = cat === activeCat ? '#ff269e' : '#3f3f46';
    tBtn.onclick = () => {
      activeCat = cat;
      Array.from(tabs.children).forEach(c => c.style.background = '#3f3f46');
      tBtn.style.background = '#ff269e';
      renderSpotButtons();
    };
    tabs.appendChild(tBtn);
  });

  box.appendChild(header);
  box.appendChild(tabs);
  box.appendChild(listArea);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  document.getElementById('closeSpotBtn').onclick = () => overlay.remove();
  renderSpotButtons();
}

async function openSpotPlayScreen(spot) {
  stopSpotPlaybackOnly();
  currentSpotData = spot;

  document.getElementById('spotPlayHeaderTitle').textContent = spot.name;
  document.getElementById('spotPlayVolumeText').textContent = `音量 : ${currentVolume}`;
  document.getElementById('spotPlayScriptBox').textContent = '';

  const activeLangs = getActiveLanguages();
  const langLabelMap = { ja: '日：', en: '英：', zh: '中：', ko: '韓：' };

  document.querySelectorAll('#spotPlayLangBadges .play-lang-badge').forEach(badge => {
    const l = badge.dataset.lang;
    badge.classList.remove('moving-active', 'settled-active');
    if (activeLangs.includes(l)) {
      badge.style.display = 'flex';
      badge.classList.add('moving-active');
    } else {
      badge.style.display = 'none';
    }
  });

  spotQueue = [];
  activeLangs.forEach(lang => {
    const audio = spot[lang]?.audio || null;
    const text = spot[lang]?.text || '';
    if (audio) {
      spotQueue.push({
        audio: audio,
        displayText: text ? `${langLabelMap[lang]}${text}` : ''
      });
    }
  });

  let sumSec = 0;
  for (const item of spotQueue) {
    sumSec += await getAudioDuration(item.audio);
  }
  spotTotalSec = Math.round(sumSec);
  spotElapsedSec = 0;
  spotQueueIndex = 0;
  document.getElementById('spotTimeCounter').textContent = `00:00 / ${formatSec(spotTotalSec)}`;

  const overlay = document.getElementById('spotPlayOverlay');
  overlay.classList.add('open');

  setTimeout(() => {
    document.querySelectorAll('#spotPlayLangBadges .play-lang-badge.moving-active').forEach(badge => {
      badge.classList.remove('moving-active');
      badge.classList.add('settled-active');
    });
  }, 850);
}

function updateSpotButtonsUI() {
  const onceIcon = document.getElementById('spotOnceIcon');
  const onceLabel = document.getElementById('spotOnceLabel');
  const loopIcon = document.getElementById('spotLoopIcon');
  const loopLabel = document.getElementById('spotLoopLabel');

  if (spotIsPlaying && !spotIsPaused && !spotIsLooping) {
    onceIcon.textContent = '⏸';
    onceIcon.style.transform = 'scaleY(1.4)';
    onceLabel.textContent = '一時停止';
  } else {
    onceIcon.textContent = '▶';
    onceIcon.style.transform = 'scaleY(1)';
    onceLabel.textContent = '再生';
  }

  if (spotIsPlaying && !spotIsPaused && spotIsLooping) {
    loopIcon.textContent = '⏸';
    loopIcon.style.transform = 'scaleY(1.4)';
    loopLabel.textContent = '一時停止';
  } else {
    loopIcon.textContent = '↻';
    loopIcon.style.transform = 'scaleY(1)';
    loopLabel.textContent = '再生';
  }
}

function toggleSpotPlayback(isLoopMode) {
  if (spotQueue.length === 0) return;

  // 同じモードが再生中なら一時停止
  if (spotIsPlaying && !spotIsPaused && spotIsLooping === isLoopMode) {
    spotIsPaused = true;
    if (spotActiveAudio) spotActiveAudio.pause();
    clearInterval(spotElapsedTimer);
    updateSpotButtonsUI();
    return;
  }

  // 一時停止中から同じモードを再開
  if (spotIsPaused && spotIsLooping === isLoopMode) {
    spotIsPaused = false;
    updateSpotButtonsUI();
    startSpotElapsedTimer();
    if (spotActiveAudio) spotActiveAudio.play().catch(() => {});
    else playSpotQueueStep();
    return;
  }

  // 新規再生（または一回⇔繰り返しの切り替え）
  stopSpotPlaybackOnly();
  spotIsPlaying = true;
  spotIsPaused = false;
  spotIsLooping = isLoopMode;
  spotQueueIndex = 0;
  spotElapsedSec = 0;
  updateSpotButtonsUI();
  startSpotElapsedTimer();
  playSpotQueueStep();
}

function playSpotQueueStep() {
  if (!spotIsPlaying || spotIsPaused) return;

  if (spotQueueIndex >= spotQueue.length) {
    if (spotIsLooping) {
      // 繰り返し放送なら最初からループ再生
      spotQueueIndex = 0;
      spotElapsedSec = 0;
      playSpotQueueStep();
      return;
    } else {
      // 一回放送なら完了して下へ閉じる
      document.getElementById('spotTimeCounter').textContent = `${formatSec(spotTotalSec)} / ${formatSec(spotTotalSec)}`;
      setTimeout(() => {
        closeSpotPlayOverlay();
      }, 300);
      return;
    }
  }

  const item = spotQueue[spotQueueIndex];
  const box = document.getElementById('spotPlayScriptBox');
  if (box) box.textContent = item.displayText || '';

  const audio = new Audio(item.audio);
  audio.volume = currentVolume / 10;
  spotActiveAudio = audio;

  audio.onended = () => {
    spotActiveAudio = null;
    spotQueueIndex++;
    playSpotQueueStep();
  };

  audio.onerror = () => {
    spotActiveAudio = null;
    spotQueueIndex++;
    playSpotQueueStep();
  };

  audio.play().catch(() => {});
}

function startSpotElapsedTimer() {
  clearInterval(spotElapsedTimer);
  spotElapsedTimer = setInterval(() => {
    if (!spotIsPlaying || spotIsPaused) return;
    spotElapsedSec++;
    if (spotElapsedSec > spotTotalSec) spotElapsedSec = spotTotalSec;
    document.getElementById('spotTimeCounter').textContent = `${formatSec(spotElapsedSec)} / ${formatSec(spotTotalSec)}`;
  }, 1000);
}

function stopSpotPlaybackOnly() {
  spotIsPlaying = false;
  spotIsPaused = false;
  clearInterval(spotElapsedTimer);
  if (spotActiveAudio) {
    spotActiveAudio.pause();
    spotActiveAudio = null;
  }
  updateSpotButtonsUI();
}

function closeSpotPlayOverlay() {
  stopSpotPlaybackOnly();
  document.getElementById('spotPlayOverlay')?.classList.remove('open');
}

function openVolumeModal() {
  const existing = document.getElementById('volModalOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'volModalOverlay';
  overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.75); display:flex; justify-content:center; align-items:center; z-index:999;';

  overlay.innerHTML = `
    <div style="width:360px; background:#26272b; border:2px solid #9ca3af; border-radius:8px; padding:20px; color:#fff; text-align:center;">
      <div style="font-size:16px; font-weight:bold; margin-bottom:16px;">放送音量設定</div>
      <div style="display:flex; justify-content:center; align-items:center; gap:20px; margin-bottom:20px;">
        <button id="volDown" style="width:54px; height:44px; font-size:22px; font-weight:bold; background:#4b5563; color:#fff; border:none; border-radius:6px; cursor:pointer;">－</button>
        <span id="volValText" style="font-size:24px; font-weight:bold; width:50px;">${currentVolume}</span>
        <button id="volUp" style="width:54px; height:44px; font-size:22px; font-weight:bold; background:#4b5563; color:#fff; border:none; border-radius:6px; cursor:pointer;">＋</button>
      </div>
      <button id="volClose" style="width:100%; height:40px; background:#2563eb; color:#fff; border:none; border-radius:6px; font-size:14px; font-weight:bold; cursor:pointer;">決定</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const updateVol = () => {
    document.getElementById('volValText').textContent = currentVolume;
    const disp = document.querySelector('.volume-display');
    if (disp) disp.textContent = `音量 : ${currentVolume}`;
    const playDisp = document.getElementById('playVolumeText');
    if (playDisp) playDisp.textContent = `音量 : ${currentVolume}`;
  };

  document.getElementById('volDown').onclick = () => { if (currentVolume > 0) { currentVolume--; updateVol(); } };
  document.getElementById('volUp').onclick = () => { if (currentVolume < 10) { currentVolume++; updateVol(); } };
  document.getElementById('volClose').onclick = () => overlay.remove();
}

initPlayerScreen();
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
