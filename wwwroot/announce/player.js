let currentTrain = null;
let allSpots = [];
let currentStationData = null;
let currentCardIndex = -1;
let currentVolume = 5;
let addedSpotsList = [];

let currentQueue = [];
let currentQueueIndex = 0;
let isPlayingSequence = false;
let isPaused = false;
let activeAudio = null;
let totalDurationSec = 0;
let elapsedSec = 0;
let elapsedTimer = null;
let autoStartTimeout = null;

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

function openTrainDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('TrainAnnounceDB', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('trains')) db.createObjectStore('trains', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('spots')) db.createObjectStore('spots', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function initPlayerScreen() {
  try {
    const db = await openTrainDB();
    const tx = db.transaction(['trains', 'spots'], 'readonly');
    const trainsReq = tx.objectStore('trains').getAll();
    const spotsReq = tx.objectStore('spots').getAll();

    tx.oncomplete = () => {
      const trains = trainsReq.result || [];
      allSpots = spotsReq.result || [];
      const params = new URLSearchParams(location.search);
      const idParam = params.get('trainId');
      if (idParam) currentTrain = trains.find(t => String(t.id) === String(idParam));
      if (!currentTrain && trains.length > 0) currentTrain = trains[0];
      if (currentTrain) renderTrainScreen(currentTrain);
    };
  } catch (err) {
    console.error('DB読み込みエラー:', err);
  }
}

function renderTrainScreen(train) {
  const titleEl = document.querySelector('.train-title');
  if (titleEl) titleEl.textContent = train.name;
  const routeList = document.querySelector('.route-list');
  if (!routeList) return;

  routeList.innerHTML = '<div class="route-line"></div>';
  routeList.style.overflowY = 'auto';

  const methodText = document.getElementById('btnMethod')?.textContent.trim() || '自動';
  let lastStation = '';
  let broadcastCardCount = 0;

  (train.stations || []).forEach((st) => {
    if (st.timing === '通過駅') {
      const passRow = document.createElement('div');
      passRow.className = 'pass-station-row';
      passRow.textContent = st.stationName;
      routeList.appendChild(passRow);
      return;
    }

    if (st.timing !== '到着前' && st.stationName !== lastStation) {
      const stRow = document.createElement('div');
      stRow.className = 'station-row';
      stRow.dataset.stationName = st.stationName;
      stRow.innerHTML = `<span class="station-dot"></span><span>${st.stationName}</span>`;
      routeList.appendChild(stRow);
      lastStation = st.stationName;
    }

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

    if (st.timing === '到着前' && st.stationName !== lastStation) {
      const stRow = document.createElement('div');
      stRow.className = 'station-row';
      stRow.dataset.stationName = st.stationName;
      stRow.innerHTML = `<span class="station-dot"></span><span>${st.stationName}</span>`;
      routeList.appendChild(stRow);
      lastStation = st.stationName;
    }
  });


const routeLine = routeList.querySelector('.route-line');
if (routeLine) routeLine.style.height = routeList.scrollHeight + 'px';
updateBroadcastDividers();
}

function toggleMethod(btn) {
  const isManual = btn.textContent.trim() === '手動';
  const nextText = isManual ? '自動' : '手動';
  btn.textContent = nextText;
  btn.style.background = isManual ? '#d91e1e' : '#5B00FF';
  btn.style.borderColor = isManual ? '#ffffff' : '#ffffff';
  document.querySelectorAll('.row-manual-text').forEach(el => { el.textContent = nextText; });
}


function toggleLang(btn) {
  const isCurrentlyOn =
    btn.classList.contains('selected') ||
    btn.classList.contains('active') ||
    btn.classList.contains('on') ||
    btn.style.backgroundColor === 'rgb(217, 30, 30)';

  const nextOn = !isCurrentlyOn;
  btn.classList.toggle('selected', nextOn);
  btn.classList.toggle('active', nextOn);
  btn.classList.toggle('on', nextOn);

  btn.style.setProperty('background-color', nextOn ? '#d91e1e' : '#787880', 'important');
  btn.style.setProperty('border-color', '#ffffff', 'important');
  btn.style.setProperty('color', '#ffffff', 'important');
}

function getActiveLanguages() {
  const langs = [];
  document.querySelectorAll('.lang-group button').forEach(btn => {
    const isOn =
      btn.classList.contains('selected') ||
      btn.classList.contains('active') ||
      btn.classList.contains('on') ||
      btn.style.backgroundColor === 'rgb(217, 30, 30)';
    if (isOn) {
      const t = btn.textContent.trim();
      if (t === '日本語') langs.push('ja');
      if (t === '英語') langs.push('en');
      if (t === '中国語') langs.push('zh');
      if (t === '韓国語') langs.push('ko');
    }
  });
  return langs.length > 0 ? langs : ['ja'];
}


function selectDoor(btn) {
  btn.parentElement.querySelectorAll('.btn-door-opt').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
}

let isTransferEnabled = false;

function setTransfer(isOn) {
  isTransferEnabled = Boolean(isOn);


  const mainBtns = Array.from(document.querySelectorAll('.bottom-bar button, .transfer-group button'));
  const mainOff = mainBtns.find(b => b.textContent.trim() === '無し');
  const mainOn = mainBtns.find(b => b.textContent.trim() === '有り');
  if (mainOff && mainOn) {
    mainOff.style.setProperty('background-color', isTransferEnabled ? '#3f3f46' : '#f4f4f5', 'important');
    mainOff.style.setProperty('color', isTransferEnabled ? '#d4d4d8' : '#18181b', 'important');
    mainOn.style.setProperty('background-color', isTransferEnabled ? '#f4f4f5' : '#3f3f46', 'important');
    mainOn.style.setProperty('color', isTransferEnabled ? '#18181b' : '#d4d4d8', 'important');
  }


    const playEls = Array.from(document.querySelectorAll('#playOverlay *')).filter(el => el.children.length === 0);
    const pOff = playEls.find(el => el.textContent.trim() === '無し' && !el.closest('#playDoorRow'));
    const pOn = playEls.find(el => el.textContent.trim() === '有り');
    if (pOff && pOn) {
      pOff.className = isTransferEnabled ? 'btn-play-tr off' : 'btn-play-tr on';
      pOn.className = isTransferEnabled ? 'btn-play-tr on' : 'btn-play-tr off';
      pOff.setAttribute('onclick', 'syncTransfer(false)');
      pOn.setAttribute('onclick', 'syncTransfer(true)');
      pOff.onclick = () => syncTransfer(false);
      pOn.onclick = () => syncTransfer(true);
    }
  }



function resolveSpotLangData(spot, lang, priorityOrder) {
  if (!spot) return null;
  if (spot.ranks) {
    for (const r of priorityOrder) {
      const d = spot.ranks[r]?.[lang];
      if (d && d.audio) return { audio: d.audio, text: d.text || '' };
    }
    return null;
  }
  const legacy = spot[lang];
  return (legacy && legacy.audio) ? { audio: legacy.audio, text: legacy.text || '' } : null;
}

function getPriorityOrderForStation(stationRank) {
  if (stationRank === 'C') return ['C', 'S', 'B'];
  if (stationRank === 'B') return ['B', 'C', 'S'];
  return ['S', 'C', 'B'];
}
async function openPlayScreenForStation(cardEl, stationData) {
  stopPlaybackOnly();
  currentStationData = stationData;
  currentCardIndex = cardEl.dataset.cardIndex !== undefined ? Number(cardEl.dataset.cardIndex) : -1;

  document.querySelectorAll('.broadcast-row').forEach(r => r.classList.remove('tapped-cyan'));
  cardEl.classList.add('tapped-cyan');
  setTimeout(() => cardEl.classList.remove('tapped-cyan'), 150);

  document.getElementById('playHeaderTitle').textContent = `${stationData.stationName}${stationData.timing}`;
  document.getElementById('playVolumeText').textContent = `音量 : ${currentVolume}`;

  const selectedDoorBtn = cardEl.querySelector('.btn-door-opt.selected');
  const doorState = selectedDoorBtn ? selectedDoorBtn.textContent.trim() : '無し';
  document.querySelectorAll('#playDoorRow .play-door-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.textContent.trim() === doorState);
  });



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

  addedSpotsList = [];
  renderAddedSpotSlots();
  ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => document.getElementById(id)?.classList.remove('on'));

  await buildQueueAndDuration(stationData, doorState, activeLangs);
  document.getElementById('playOverlay')?.classList.add('open');

  setTimeout(() => {
    document.querySelectorAll('#playLangBadges .play-lang-badge.moving-active').forEach(badge => {
      badge.classList.remove('moving-active');
      badge.classList.add('settled-active');
    });
    if (document.getElementById('btnMethod')?.textContent.trim() === '自動') {
      autoStartTimeout = setTimeout(() => startOrResumeSequence(), 500);
    }
  }, 850);
}

async function buildQueueAndDuration(stationData, doorState, activeLangs) {
  currentQueue = [];
  const langLabelMap = { ja: '日：', en: '英：', zh: '中：', ko: '韓：' };
    const isTransferOn = isTransferEnabled;

  const priorityOrder = getPriorityOrderForStation(stationData.rank || 'S');



    activeLangs.forEach(lang => {
      (stationData.parts || []).forEach(part => {
        if (part.type === 'voice') {
          const audio = part[lang]?.audio || null;
          const text = part[lang]?.text || '';
          if (audio) currentQueue.push({ audio, displayText: text ? `${langLabelMap[lang]}${text}` : '' });
        } else if (part.type === 'transfer' && isTransferOn) {
          const audio = part[lang]?.audio || null;
          const text = part[lang]?.text || '';
          if (audio) currentQueue.push({ audio, displayText: text ? `${langLabelMap[lang]}${text}` : '' });
        } else if (part.type === 'exit' && doorState !== '無し') {
            const doorData = doorState === '左扉開' ? currentTrain?.exitAudio?.left : currentTrain?.exitAudio?.right;

          const audio = doorData?.[lang]?.audio || null;
          const text = doorData?.[lang]?.text || '';
          if (audio) {
            currentQueue.push({ audio, displayText: text ? `${langLabelMap[lang]}${text}` : '' });
          } else {

            const exactName = `${doorState}案内`;
            const fallbackSpot = allSpots.find(s =>
              (s.name === exactName || s.name.includes(doorState)) &&
              (s.targetTrainIds.includes('ALL') || s.targetTrainIds.includes(String(currentTrain?.id)))
            );
            if (fallbackSpot) {
              const resolved = resolveSpotLangData(fallbackSpot, lang, priorityOrder);
              if (resolved && resolved.audio) {
                currentQueue.push({ audio: resolved.audio, displayText: resolved.text ? `${langLabelMap[lang]}${resolved.text}` : '' });
              }
            }
          }
        }
      });
    });

    const spotLangs = getActiveSpotLanguages();
    if (addedSpotsList.length > 0 && spotLangs.length > 0) {
      addedSpotsList.forEach(spot => {
        spotLangs.forEach(lang => {
          const resolved = resolveSpotLangData(spot, lang, priorityOrder);
          if (resolved && resolved.audio) {
            currentQueue.push({ audio: resolved.audio, displayText: resolved.text ? `${langLabelMap[lang]}${resolved.text}` : '' });
          }
        });
      });
    }

  const box = document.getElementById('playScriptBox');
  if (box) box.textContent = '';

  let sumAudioSec = 0;
  for (const item of currentQueue) {
    if (item.audio) sumAudioSec += await getAudioDuration(item.audio);
  }
  totalDurationSec = Math.round(sumAudioSec);
  elapsedSec = 0;
  currentQueueIndex = 0;
  document.getElementById('timeCounter').textContent = `00:00 / ${formatSec(totalDurationSec)}`;
}

function getAudioDuration(dataUrl) {
  return new Promise(resolve => {
    const temp = new Audio();
    temp.preload = 'metadata';
    temp.onloadedmetadata = () => resolve(isFinite(temp.duration) ? temp.duration : 0);
    temp.onerror = () => resolve(0);
    temp.src = dataUrl;
  });
}

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function showSingleScript(idx) {
  const box = document.getElementById('playScriptBox');
  if (box) box.textContent = currentQueue[idx]?.displayText || '';
}

const PAUSE_BARS_HTML = '<span style="display:inline-flex; gap:6px; align-items:center; justify-content:center; height:28px;"><span style="width:6px; height:24px; background:#1d4ed8; border-radius:1px;"></span><span style="width:6px; height:24px; background:#1d4ed8; border-radius:1px;"></span></span>';

function setPlayButtonUI(playing) {
  const icon = document.getElementById('ppIcon');
  const label = document.getElementById('ppLabel');
  if (playing) {
    icon.innerHTML = PAUSE_BARS_HTML;
    icon.style.transform = 'none';
    label.textContent = '一時停止';
  } else {
    icon.textContent = '▶';
    icon.style.transform = 'none';
    label.textContent = '再生';
  }
}

let gaplessCtx = null;
let gaplessGainNode = null;
let gaplessSources = [];
let gaplessTextTimers = [];

function dataUrlToArrayBuffer(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function togglePlayPause() {
  if (currentQueue.length === 0) return;
  if (!isPlayingSequence) {
    startOrResumeSequence();
  } else if (!isPaused) {
    isPaused = true;
    if (gaplessGainNode && gaplessCtx) {
      gaplessGainNode.gain.setValueAtTime(0, gaplessCtx.currentTime);
    }
    if (gaplessCtx && gaplessCtx.state === 'running') {
      setTimeout(() => {
        if (isPaused && gaplessCtx) gaplessCtx.suspend();
      }, 20);
    }
    clearInterval(elapsedTimer);
    setPlayButtonUI(false);
  } else {
    isPaused = false;
    setPlayButtonUI(true);
    startElapsedTimer();
    if (gaplessCtx && gaplessCtx.state === 'suspended') {
      gaplessCtx.resume().then(() => {
        if (gaplessGainNode && gaplessCtx) {
          gaplessGainNode.gain.setValueAtTime(currentVolume / 10, gaplessCtx.currentTime);
        }
      });
    }
  }
}


let gaplessBaseSources = [];
let gaplessSpotSources = [];
let gaplessTimeline = [];
let gaplessScriptSyncTimer = null;
let gaplessBaseEndTime = 0;
let gaplessBasePartCount = 0;

function attachFinalOnEnded() {
  const allSources = [...gaplessBaseSources, ...gaplessSpotSources];
  allSources.forEach((src, idx) => {
    if (idx === allSources.length - 1) {
      src.onended = () => {
        if (!isPlayingSequence) return;
        document.getElementById('timeCounter').textContent = `${formatSec(totalDurationSec)} / ${formatSec(totalDurationSec)}`;
        setTimeout(() => stopAndClosePlayOverlay(true), 250);
      };
    } else {
      src.onended = null;
    }
  });
}

function startScriptSyncLoop() {
  clearInterval(gaplessScriptSyncTimer);
  gaplessScriptSyncTimer = setInterval(() => {
    if (!isPlayingSequence || isPaused || !gaplessCtx) return;
    const now = gaplessCtx.currentTime;
    const currentItem = gaplessTimeline.find(t => now >= t.startTime && now < t.endTime);
    if (currentItem) {
      showSingleScript(currentItem.index);
    }
  }, 100);
}

async function startOrResumeSequence() {
  if (currentQueue.length === 0) return;

  if (isPlayingSequence && isPaused && gaplessCtx) {
    isPaused = false;
    setPlayButtonUI(true);
    startElapsedTimer();
    startScriptSyncLoop();
    gaplessCtx.resume().then(() => {
      if (gaplessGainNode && gaplessCtx) {
        gaplessGainNode.gain.setValueAtTime(currentVolume / 10, gaplessCtx.currentTime);
      }
    });
    return;
  }

  stopPlaybackOnly();
  isPlayingSequence = true;
  isPaused = false;
  setPlayButtonUI(true);

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  gaplessCtx = new AudioCtx();
  if (gaplessCtx.state === 'suspended') await gaplessCtx.resume();

  gaplessGainNode = gaplessCtx.createGain();
  gaplessGainNode.gain.setValueAtTime(currentVolume / 10, gaplessCtx.currentTime);
  gaplessGainNode.connect(gaplessCtx.destination);

  const spotLangCount = getActiveSpotLanguages().length;
  const addedAudioCount = addedSpotsList.length * spotLangCount;
  gaplessBasePartCount = Math.max(0, currentQueue.length - addedAudioCount);

  const decodedItems = [];
  for (let i = 0; i < currentQueue.length; i++) {
    const item = currentQueue[i];
    if (!item.audio) continue;
    try {
      const arrayBuf = dataUrlToArrayBuffer(item.audio);
      const audioBuf = await gaplessCtx.decodeAudioData(arrayBuf);
      decodedItems.push({ index: i, buffer: audioBuf, isSpot: i >= gaplessBasePartCount });
    } catch (e) {}
  }

  if (!isPlayingSequence || decodedItems.length === 0) {
    stopAndClosePlayOverlay(true);
    return;
  }

  let scheduleTime = gaplessCtx.currentTime + 0.02;
  gaplessBaseEndTime = scheduleTime;
  gaplessTimeline = [];

  decodedItems.forEach((entry) => {
    const src = gaplessCtx.createBufferSource();
    src.buffer = entry.buffer;
    src.connect(gaplessGainNode);
    src.start(scheduleTime);

    const endTime = scheduleTime + entry.buffer.duration;
    gaplessTimeline.push({
      startTime: scheduleTime,
      endTime: endTime,
      index: entry.index,
      isSpot: entry.isSpot
    });

    if (entry.isSpot) {
      gaplessSpotSources.push(src);
    } else {
      gaplessBaseSources.push(src);
      gaplessBaseEndTime = endTime;
    }

    scheduleTime = endTime;
  });

  attachFinalOnEnded();
  startElapsedTimer();
  startScriptSyncLoop();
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

function stopPlaybackOnly() {
  clearTimeout(autoStartTimeout);
  clearInterval(elapsedTimer);
  clearInterval(gaplessScriptSyncTimer);
  gaplessTimeline = [];

  [...gaplessBaseSources, ...gaplessSpotSources, ...gaplessSources].forEach(src => {
    try { src.onended = null; src.stop(); src.disconnect(); } catch (e) {}
  });
  gaplessBaseSources = [];
  gaplessSpotSources = [];
  gaplessSources = [];

  if (gaplessCtx) {
    try { gaplessCtx.close(); } catch (e) {}
    gaplessCtx = null;
    gaplessGainNode = null;
  }

  isPlayingSequence = false;
  isPaused = false;
  if (activeAudio) { activeAudio.pause(); activeAudio = null; }
  setPlayButtonUI(false);
}

function stopAndClosePlayOverlay(isCompleted = false) {
  stopPlaybackOnly();
  document.getElementById('playOverlay')?.classList.remove('open');
  document.querySelectorAll('.broadcast-row').forEach(r => r.classList.remove('tapped-cyan'));
  if (isCompleted && currentCardIndex >= 0) advanceToNextBroadcastCard(currentCardIndex);
}
function advanceToNextBroadcastCard(finishedIdx) {
  const cards = Array.from(document.querySelectorAll('.route-list .broadcast-row'));
  const nextIdx = finishedIdx + 1;
  cards.forEach((card, idx) => {
    card.classList.remove('row-red-bright', 'row-orange-bright', 'row-pink-muted', 'row-done-grey');
    if (idx <= finishedIdx) card.classList.add('row-done-grey');
    else if (idx === nextIdx) card.classList.add('row-red-bright');
    else card.classList.add(card.dataset.defaultColor || 'row-pink-muted');
  });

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
      const maxScrollTop = Math.max(0, routeList.scrollHeight - routeList.clientHeight);
      const targetScrollTop = Math.min(targetTopEl.offsetTop + 2, maxScrollTop);
      setTimeout(() => smoothPushScroll(routeList, targetScrollTop, 650), 1550);

  }

updateBroadcastDividers();
}

function updateBroadcastDividers() {
const cards = Array.from(document.querySelectorAll('.route-list .broadcast-row'));


  const getColorClass = (el) => {
    if (el.classList.contains('row-red-bright')) return 'red';
    if (el.classList.contains('row-orange-bright')) return 'orange';
    if (el.classList.contains('row-done-grey')) return 'grey';
    return 'pink';
  };

  cards.forEach((card) => {
    const prev = card.previousElementSibling;

    if (prev && prev.classList.contains('broadcast-row') && getColorClass(prev) === getColorClass(card)) {
      card.style.borderTop = '1px solid #ffffff';
    } else {
      card.style.borderTop = 'none';
    }
  });
}

function smoothPushScroll(container, targetTop, duration) {
  const startTop = container.scrollTop;
  const distance = targetTop - startTop;
  if (Math.abs(distance) < 2) return;
  const startTime = performance.now();
  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    container.scrollTop = startTop + distance * ease;
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

async function selectPlayDoor(btn) {
  document.querySelectorAll('#playDoorRow .play-door-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');
  await rebuildWithAddedSpotsIfIdle();
}

async function syncTransfer(isOn) {
  isTransferEnabled = Boolean(isOn);


  const mainBtns = Array.from(document.querySelectorAll('.bottom-bar button, .transfer-group button'));
  const mainOff = mainBtns.find(b => b.textContent.trim() === '無し');
  const mainOn = mainBtns.find(b => b.textContent.trim() === '有り');
  if (mainOff && mainOn) {
    mainOff.style.setProperty('background-color', isTransferEnabled ? '#3f3f46' : '#f4f4f5', 'important');
    mainOff.style.setProperty('color', isTransferEnabled ? '#d4d4d8' : '#18181b', 'important');
    mainOn.style.setProperty('background-color', isTransferEnabled ? '#f4f4f5' : '#3f3f46', 'important');
    mainOn.style.setProperty('color', isTransferEnabled ? '#18181b' : '#d4d4d8', 'important');
  }


  const pOff = document.getElementById('playTrOff');
  const pOn = document.getElementById('playTrOn');
    if (pOff && pOn) {
      pOff.style.setProperty('background-color', isTransferEnabled ? 'transparent' : '#d91e1e', 'important');
      pOff.style.setProperty('color', isTransferEnabled ? '#52525b' : '#ffffff', 'important');
      pOn.style.setProperty('background-color', isTransferEnabled ? '#d91e1e' : 'transparent', 'important');
      pOn.style.setProperty('color', isTransferEnabled ? '#ffffff' : '#52525b', 'important');
    }


  await rebuildWithAddedSpotsIfIdle();
}

function toggleSpotLang(el) {
  el.classList.toggle('on');
  rebuildWithAddedSpotsIfIdle();
}

function getActiveSpotLanguages() {
  const active = [];
  ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('on')) active.push(el.dataset.lang);
  });
  return active;
}

function renderAddedSpotSlots() {
  const box = document.querySelector('.spot-slot-box');
  if (!box) return;
  box.style.maxHeight = '72px';
  box.style.overflowY = 'auto';
  box.style.webkitOverflowScrolling = 'touch';
  box.innerHTML = '';

  addedSpotsList.forEach((spot, idx) => {
    const row = document.createElement('div');
    row.className = 'spot-slot-row';
    row.style.cssText = 'height:34px; min-height:34px; background:#fff; border-bottom:1px solid #ebebeb; display:flex; align-items:center; justify-content:space-between; padding:0 10px; font-size:13px; font-weight:bold; color:#333; box-sizing:border-box;';
    row.innerHTML = `<span>${spot.name}</span><button type="button" onclick="removeAddedSpot(${idx})" style="background:#fee2e2; color:#dc2626; border:1px solid #fca5a5; border-radius:3px; padding:1px 6px; font-size:11px; cursor:pointer;">削除</button>`;
    box.appendChild(row);
  });

  // 常に追加できる行を末尾に表示（2行未満のときは空欄も維持）
  const extraRows = Math.max(1, 2 - addedSpotsList.length);
  for (let i = 0; i < extraRows; i++) {
    const addRow = document.createElement('div');
    addRow.className = 'spot-slot-row';
    addRow.style.cssText = 'height:34px; min-height:34px; background:#fff; border-bottom:1px solid #ebebeb; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:bold; color:#ec4899; cursor:pointer; box-sizing:border-box;';
    addRow.textContent = i === 0 ? '＋ スポット放送を追加' : '';
    addRow.onclick = () => openAddSpotModal();
    box.appendChild(addRow);
  }
}



function removeAddedSpot(index) {
  addedSpotsList.splice(index, 1);
  renderAddedSpotSlots();
  if (addedSpotsList.length === 0) {
    ['miniJa', 'miniEn', 'miniZh', 'miniKo'].forEach(id => document.getElementById(id)?.classList.remove('on'));
  }
  rebuildWithAddedSpotsIfIdle();
}

async function rebuildWithAddedSpotsIfIdle() {
    if (!currentStationData) return;
    const selectedDoorBtn = document.querySelector('#playDoorRow .play-door-btn.selected');
    const doorState = selectedDoorBtn ? selectedDoorBtn.textContent.trim() : '無し';
    const activeLangs = getActiveLanguages();
    
    if (!isPlayingSequence) {
        await buildQueueAndDuration(currentStationData, doorState, activeLangs);
        return;
    }
    const prevBaseCount = gaplessBasePartCount;
    await buildQueueAndDurationKeepTime(currentStationData, doorState, activeLangs);
    if (gaplessCtx) {
        gaplessTimeline = gaplessTimeline.filter(t => !t.isSpot);
        gaplessSpotSources.forEach(src => {
            try { src.onended = null; src.stop(); src.disconnect(); } catch (e) {}
        });
        gaplessSpotSources = [];
        
        const spotEntries = [];
        for (let i = prevBaseCount; i < currentQueue.length; i++) {
            const item = currentQueue[i];
            if (!item.audio) continue;
            try {
                const arrayBuf = dataUrlToArrayBuffer(item.audio);
                const audioBuf = await gaplessCtx.decodeAudioData(arrayBuf);
                spotEntries.push({ index: i, buffer: audioBuf });
            } catch (e) {}
        }
        
        let spotScheduleTime = Math.max(gaplessBaseEndTime, gaplessCtx.currentTime + 0.02);
        
        spotEntries.forEach((entry) => {
            const src = gaplessCtx.createBufferSource();
            src.buffer = entry.buffer;
            src.connect(gaplessGainNode);
            src.start(spotScheduleTime);
            gaplessSpotSources.push(src);
            
            const endTime = spotScheduleTime + entry.buffer.duration;
            gaplessTimeline.push({
                startTime: spotScheduleTime,
                endTime: endTime,
                index: entry.index,
                isSpot: true
            });
            
            spotScheduleTime = endTime;
        });
        
        attachFinalOnEnded();
    }
}
async function buildQueueAndDurationKeepTime(stationData, doorState, activeLangs) {
  const savedElapsed = elapsedSec;
  await buildQueueAndDuration(stationData, doorState, activeLangs);
  elapsedSec = Math.min(savedElapsed, totalDurationSec);
  document.getElementById('timeCounter').textContent = `${formatSec(elapsedSec)} / ${formatSec(totalDurationSec)}`;
}

function openVolumeModal() {
  const existing = document.getElementById('volModalOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'volModalOverlay';
  overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.75); display:flex; justify-content:center; align-items:center; z-index:999;';

  const box = document.createElement('div');
box.style.cssText = 'width:520px; height:440px; max-height:440px; background:#18181b; border:2px solid #ec4899; border-radius:12px; padding:18px; display:flex; flex-direction:column; box-sizing:border-box;';  box.innerHTML = `
    <div style="font-size:18px; font-weight:bold; margin-bottom:20px;">放送音量設定（0 〜 10）</div>
    <div style="display:flex; align-items:center; justify-content:center; gap:24px; margin-bottom:22px;">
      <button type="button" id="btnVolMinus" style="width:64px; height:64px; border-radius:8px; border:none; background:#3f3f46; color:#fff; font-size:32px; font-weight:bold; cursor:pointer;">−</button>
      <div id="volModalNum" style="font-size:40px; font-weight:bold; min-width:60px;">${currentVolume}</div>
      <button type="button" id="btnVolPlus" style="width:64px; height:64px; border-radius:8px; border:none; background:#2563eb; color:#fff; font-size:32px; font-weight:bold; cursor:pointer;">＋</button>
    </div>
    <button type="button" id="closeVolBtn" style="width:100%; height:44px; background:#4b5563; color:#fff; border:none; border-radius:6px; font-size:16px; font-weight:bold; cursor:pointer;">閉じる</button>
  `;

  overlay.appendChild(box);
  document.body.appendChild(overlay);

  const updateVolDisplay = () => {
    document.getElementById('volModalNum').textContent = String(currentVolume);
    if (activeAudio) activeAudio.volume = currentVolume / 10;
    if (spotActiveAudio) spotActiveAudio.volume = currentVolume / 10;
    document.querySelectorAll('.volume-text, #playVolumeText, #spotPlayVolumeText').forEach(el => {
      el.textContent = `音量 : ${currentVolume}`;
    });
  };

  box.querySelector('#btnVolMinus').onclick = () => {
    if (currentVolume > 0) { currentVolume--; updateVolDisplay(); }
  };
  box.querySelector('#btnVolPlus').onclick = () => {
    if (currentVolume < 10) { currentVolume++; updateVolDisplay(); }
  };
  box.querySelector('#closeVolBtn').onclick = () => overlay.remove();
}


function openSpotModal() {
  const existing = document.getElementById('spotModalOverlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'spotModalOverlay';
  overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.75); display:flex; justify-content:center; align-items:center; z-index:999;';
  const box = document.createElement('div');
  box.style.cssText = 'width:520px; height:620px; max-height:85vh; background:#18181b; border:2px solid #ec4899; border-radius:12px; padding:18px; display:flex; flex-direction:column; box-sizing:border-box;';
  const header = document.createElement('div');
  header.style.cssText = 'padding:12px 16px; background:#1c1d21; display:flex; justify-content:space-between; align-items:center; font-weight:bold;';
  header.innerHTML = '<span>スポット放送選択</span><button id="closeSpotBtn" style="background:#4b5563; color:#fff; border:none; padding:6px 14px; border-radius:4px; cursor:pointer;">閉じる</button>';
  const tabs = document.createElement('div');
  tabs.style.cssText = 'display:grid; grid-template-columns:repeat(4,1fr); gap:4px; padding:8px; background:#1e1e1e;';
  const categories = ['列車案内', '接続案内等', '到着・発車', '啓発放送等'];
  let activeCat = categories[0];
  const listArea = document.createElement('div');
  listArea.style.cssText = 'flex:1; overflow-y:auto; -webkit-overflow-scrolling:touch; display:flex; flex-direction:column; gap:10px; padding-right:4px; margin-top:12px;';

    function renderSpotButtons() {
      listArea.innerHTML = '';
      const filtered = allSpots
        .filter(s => s.category === activeCat && (s.targetTrainIds.includes('ALL') || s.targetTrainIds.includes(String(currentTrain?.id))))
        .sort((a, b) => (a.order ?? a.id ?? 0) - (b.order ?? b.id ?? 0));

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
          const isFirst = addedSpotsList.length === 0;
          addedSpotsList.push(spot);
          renderAddedSpotSlots();
          if (isFirst) {
            document.getElementById('miniJa')?.classList.add('on');
            document.getElementById('miniEn')?.classList.add('on');
          }
          await rebuildWithAddedSpotsIfIdle();
          overlay.remove();
        } else {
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

  box.appendChild(header); box.appendChild(tabs); box.appendChild(listArea);
  overlay.appendChild(box); document.body.appendChild(overlay);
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
      const resolved = resolveSpotLangData(spot, lang, ['C', 'S', 'B']);
      if (resolved && resolved.audio) {
        spotQueue.push({ audio: resolved.audio, displayText: resolved.text ? `${langLabelMap[lang]}${resolved.text}` : '' });
      }
    });

    let sumSec = 0;
    for (const item of spotQueue) sumSec += await getAudioDuration(item.audio);
    spotTotalSec = Math.round(sumSec);
    spotElapsedSec = 0;
    spotQueueIndex = 0;
    document.getElementById('spotTimeCounter').textContent = `00:00 / ${formatSec(spotTotalSec)}`;

    document.getElementById('spotPlayOverlay')?.classList.add('open');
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
    onceIcon.innerHTML = PAUSE_BARS_HTML;
    onceIcon.style.transform = 'none';
    onceLabel.textContent = '一時停止';
  } else {
    onceIcon.textContent = '▶';
    onceIcon.style.transform = 'none';
    onceLabel.textContent = '再生';
  }

  if (spotIsPlaying && !spotIsPaused && spotIsLooping) {
    loopIcon.innerHTML = PAUSE_BARS_HTML;
    loopIcon.style.transform = 'none';
    loopLabel.textContent = '一時停止';
  } else {
    loopIcon.textContent = '↻';
    loopIcon.style.transform = 'none';
    loopLabel.textContent = '再生';
  }
}
  function toggleSpotPlayback(isLoopMode) {
    if (spotQueue.length === 0) return;
    if (spotIsPlaying && !spotIsPaused && spotIsLooping === isLoopMode) {
      spotIsPaused = true;
      if (spotActiveAudio) spotActiveAudio.pause();
      clearInterval(spotElapsedTimer);
      updateSpotButtonsUI();
      return;
    }
    if (spotIsPaused && spotIsLooping === isLoopMode) {
      spotIsPaused = false;
      updateSpotButtonsUI();
      startSpotElapsedTimer();
      if (spotActiveAudio) spotActiveAudio.play().catch(() => {});
      else playSpotQueueStep();
      return;
    }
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
        spotQueueIndex = 0;
        spotElapsedSec = 0;
        playSpotQueueStep();
        return;
      }
      document.getElementById('spotTimeCounter').textContent = `${formatSec(spotTotalSec)} / ${formatSec(spotTotalSec)}`;
      setTimeout(() => closeSpotPlayOverlay(), 300);
      return;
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

  initPlayerScreen();

// Xcode版と同じ zoom 計算で縦型タブレット比率（3:4）に自動フィット
(function setupWebTabletView() {
  document.documentElement.style.cssText = 'margin:0; padding:0; width:100%; height:100%; background:#000; overflow:hidden;';
  document.body.style.cssText = 'margin:0; padding:0; width:100%; height:100%; background:#000; display:flex; align-items:center; justify-content:center; overflow:hidden;';

  const screenEl = document.querySelector('.screen') || document.body.firstElementChild;
  if (!screenEl) return;

  function applyXcodeZoom() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let z, logicalH;

    if (vh > vw) {
      z = vw / 600;
      logicalH = Math.round(vh / z);
    } else {
      z = vh / 800;
      logicalH = 800;
    }

    screenEl.style.setProperty('width', '600px', 'important');
    screenEl.style.setProperty('max-width', 'none', 'important');
    screenEl.style.setProperty('height', logicalH + 'px', 'important');
    screenEl.style.setProperty('max-height', 'none', 'important');
    screenEl.style.setProperty('margin', '0', 'important');
    screenEl.style.setProperty('border-radius', '0', 'important');
    screenEl.style.setProperty('box-shadow', 'none', 'important');
    screenEl.style.setProperty('zoom', String(z), 'important');
  }

  applyXcodeZoom();
  window.addEventListener('resize', applyXcodeZoom);

  const tryFullscreen = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().then(() => {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('portrait').catch(() => {});
        }
        setTimeout(applyXcodeZoom, 150);
      }).catch(() => {});
    }
    document.removeEventListener('pointerdown', tryFullscreen);
  };
  document.addEventListener('pointerdown', tryFullscreen, { once: true });
})();
