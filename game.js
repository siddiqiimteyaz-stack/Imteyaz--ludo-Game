// =========================================================
// 🎲 IMTEYAZ LUDO — हंसी वाला लूडो (Enhanced Engine v2)
// =========================================================

const COLORS = ["red", "green", "yellow", "blue"];
const CLOCKWISE_ORDER = ["blue", "red", "green", "yellow"];

const COLOR_NAMES = {
  red: "लाल",
  green: "हरा",
  yellow: "पीला",
  blue: "नीला"
};

const AI_BOT_NAMES = {
  red: "AI राजू",
  green: "AI हरीश",
  yellow: "AI योगेश",
  blue: "AI बंटी"
};

// =========================================================
// 1. Path Data (52 Shared Cells in 15x15 grid)
// =========================================================
const SHARED_PATH = [
  [6,1],[6,2],[6,3],[6,4],[6,5],
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
  [0,7],
  [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],
  [14,6],[13,6],[12,6],[11,6],[10,6],[9,6],
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],
  [6,0],
];

const START_INDEX = { red: 0, green: 13, yellow: 26, blue: 39 };
const SAFE_INDEXES = [0, 8, 13, 21, 26, 34, 39, 47];

const HOME_STRETCH = {
  red:    [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  green:  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  yellow: [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
  blue:   [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
};

function buildLocalPath(color) {
  const path = [];
  for (let i = 0; i <= 50; i++) {
    path.push(SHARED_PATH[(START_INDEX[color] + i) % 52]);
  }
  HOME_STRETCH[color].forEach(cell => path.push(cell));
  return path; // 0..50 shared, 51..56 home stretch (56 = home)
}

const LOCAL_PATH = {};
COLORS.forEach(c => { LOCAL_PATH[c] = buildLocalPath(c); });

const YARD_QUADRANT = {
  red:    { rowStart: 0, colStart: 0 },
  green:  { rowStart: 0, colStart: 9 },
  yellow: { rowStart: 9, colStart: 9 },
  blue:   { rowStart: 9, colStart: 0 },
};

// =========================================================
// 2. Persistent Preferences & Career Stats
// =========================================================
let soundOn = localStorage.getItem("ludo_sound_on") !== "false";
let bgmOn = localStorage.getItem("ludo_bgm_on") === "true";
let autoMoveOn = localStorage.getItem("ludo_automove_on") !== "false";
let hapticsOn = localStorage.getItem("ludo_haptics_on") !== "false";
let masterVolume = parseFloat(localStorage.getItem("ludo_volume") || "1");
if (Number.isNaN(masterVolume)) masterVolume = 1;

let careerStats = { matches: 0, wins: 0, captures: 0 };
try {
  const savedStats = JSON.parse(localStorage.getItem("ludo_career_stats") || "null");
  if (savedStats && typeof savedStats.matches === "number") careerStats = savedStats;
} catch (e) {}

function saveCareerStats() {
  try {
    localStorage.setItem("ludo_career_stats", JSON.stringify(careerStats));
    renderCareerStats();
  } catch (e) {}
}

function renderCareerStats() {
  const m = document.getElementById("statMatches");
  const w = document.getElementById("statWins");
  const c = document.getElementById("statCaptures");
  if (m) m.textContent = careerStats.matches;
  if (w) w.textContent = careerStats.wins;
  if (c) c.textContent = careerStats.captures;
}

function triggerHaptic(pattern) {
  if (!hapticsOn || !navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch (e) {}
}

// =========================================================
// 3. Loud Studio-Grade Web Audio Engine (Compressor + Gain)
// =========================================================
let audioCtx = null;
let masterGainNode = null;
let noiseBuffer = null;
let bgmInterval = null;

function getAudioCtx() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();

    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;

    masterGainNode = audioCtx.createGain();
    masterGainNode.gain.value = masterVolume * 1.45;

    masterGainNode.connect(compressor);
    compressor.connect(audioCtx.destination);

    // Pre-build 0.5s white noise buffer for realistic dice rattle & thuds
    const len = Math.floor(audioCtx.sampleRate * 0.5);
    noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  if (masterGainNode) {
    masterGainNode.gain.value = masterVolume * 1.45;
  }
  return audioCtx;
}

// Unlock audio immediately on user's first touch anywhere
["pointerdown", "touchstart", "keydown"].forEach(evt => {
  window.addEventListener(evt, () => {
    if (soundOn) getAudioCtx();
  }, { once: true, passive: true });
});

function playTone(freq, startOffset, duration, type, volume, slideToFreq) {
  if (!soundOn) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx || !masterGainNode) return;
    const now = ctx.currentTime + (startOffset || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideToFreq), now + duration);
    }

    const peak = Math.min(1.0, volume || 0.45);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(masterGainNode);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  } catch (e) {}
}

function playNoiseBurst(startOffset, duration, filterFreq, q, volume) {
  if (!soundOn) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx || !masterGainNode || !noiseBuffer) return;
    const now = ctx.currentTime + (startOffset || 0);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq || 1200, now);
    filter.Q.value = q || 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.4, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGainNode);
    src.start(now);
    src.stop(now + duration + 0.02);
  } catch (e) {}
}

function playDiceSound() {
  // Punchy wooden cup shake + table bounce thud
  for (let i = 0; i < 6; i++) {
    const t = i * 0.065;
    playNoiseBurst(t, 0.045, 900 + Math.random() * 1400, 3.0, 0.45);
    playTone(220 + Math.random() * 240, t, 0.045, "triangle", 0.35);
  }
  // Landing thud
  playTone(135, 0.40, 0.11, "sine", 0.65, 65);
}

function playDiceResultSound(val) {
  if (val === 6) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(f, i * 0.055, 0.16, "triangle", 0.55);
    });
  } else {
    playTone(480 + val * 35, 0, 0.08, "triangle", 0.4);
  }
}

function playStepSound(stepNum) {
  // Crisp marimba/woodblock hop sound
  const scale = [440, 493.88, 554.37, 659.25, 739.99, 880];
  const f = scale[(stepNum - 1) % scale.length];
  playTone(f, 0, 0.085, "triangle", 0.55, f * 1.15);
  playTone(f * 2, 0, 0.04, "sine", 0.25);
}

function playExitSound() {
  [440, 554.37, 659.25, 880].forEach((f, i) => {
    playTone(f, i * 0.055, 0.14, "triangle", 0.55);
  });
}

function playSafeSound() {
  playTone(783.99, 0, 0.14, "sine", 0.45);
  playTone(1046.5, 0.07, 0.22, "triangle", 0.5);
}

function playHomeSound() {
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    playTone(f, i * 0.075, 0.28, "triangle", 0.65);
  });
}

function playCaptureSound() {
  // Huge comic punch + descending whistle
  playNoiseBurst(0, 0.16, 650, 1.2, 0.85);
  playTone(190, 0, 0.18, "sawtooth", 0.75, 55);
  playTone(960, 0.05, 0.28, "triangle", 0.65, 220);
}

function playTurnChime() {
  playTone(659.25, 0, 0.10, "sine", 0.35);
  playTone(880, 0.07, 0.14, "sine", 0.4);
}

function playReactionSound(mood) {
  if (mood === "khushi" || mood === "jeet") {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, i * 0.055, 0.12, "triangle", 0.48));
  } else if (mood === "gussa") {
    playTone(230, 0, 0.14, "sawtooth", 0.5, 160);
    playTone(175, 0.11, 0.22, "sawtooth", 0.5, 110);
  } else if (mood === "udaas") {
    [440, 392, 349.23, 293.66].forEach((f, i) => playTone(f, i * 0.08, 0.16, "sine", 0.45));
  } else {
    playTone(440, 0, 0.09, "triangle", 0.45);
    playTone(587.33, 0.08, 0.14, "triangle", 0.45);
  }
}

function startBgm() {
  if (bgmInterval) return;
  const melody = [261.63, 329.63, 392.00, 440.00, 392.00, 329.63, 293.66, 392.00];
  let step = 0;
  bgmInterval = setInterval(() => {
    if (!bgmOn || !soundOn) return;
    const f = melody[step % melody.length];
    playTone(f, 0, 0.22, "sine", 0.16);
    if (step % 2 === 0) {
      playTone(130.81, 0, 0.16, "triangle", 0.12);
    }
    step++;
  }, 380);
}

function stopBgm() {
  if (bgmInterval) {
    clearInterval(bgmInterval);
    bgmInterval = null;
  }
}

// =========================================================
// 4. Game State
// =========================================================
let gameMode = "ai";        // "ai" or "pass4"
let aiDifficulty = "normal";
let humanColor = "blue";    // Default Player 1 at Bottom-Left thumb zone
let players = [];
let playerDisplayNames = {};
let currentPlayerIndex = 0;
let diceValue = 0;
let piecePositions = {};    // -1 (yard) or 0..56 (56 = home)
let awaitingMove = false;
let isAnimatingMove = false;
let isRollingDice = false;
let consecutiveSixes = 0;
let movingPieceKey = null;
let finishedColors = new Set();
let finishOrder = [];
let playerMoods = { red: "khushi", green: "khushi", yellow: "khushi", blue: "khushi" };
let gameRunId = 0;          // Cancels orphaned timers cleanly

function buildPlayerSet(count, startColor) {
  const idx = CLOCKWISE_ORDER.indexOf(startColor);
  const rotated = [...CLOCKWISE_ORDER.slice(idx), ...CLOCKWISE_ORDER.slice(0, idx)];
  if (count === 2) {
    // Always opposite corners (e.g. Blue vs Green, Red vs Yellow)
    return [rotated[0], rotated[2]];
  }
  if (count === 3) {
    return [rotated[0], rotated[1], rotated[2]];
  }
  return rotated;
}

// =========================================================
// 5. Game Initialization
// =========================================================
function initGame(mode, count) {
  gameRunId++;
  const runId = gameRunId;

  gameMode = mode;
  players = buildPlayerSet(count, humanColor);
  currentPlayerIndex = 0;
  diceValue = 0;
  awaitingMove = false;
  isAnimatingMove = false;
  isRollingDice = false;
  consecutiveSixes = 0;
  movingPieceKey = null;
  finishedColors = new Set();
  finishOrder = [];

  playerDisplayNames = {};
  players.forEach((c, i) => {
    if (gameMode === "ai") {
      playerDisplayNames[c] = (c === humanColor) ? `${COLOR_NAMES[c]} (आप)` : AI_BOT_NAMES[c];
    } else {
      playerDisplayNames[c] = `खिलाड़ी ${i + 1} (${COLOR_NAMES[c]})`;
    }
  });

  piecePositions = {};
  COLORS.forEach(c => {
    piecePositions[c] = [-1, -1, -1, -1];
    playerMoods[c] = "khushi";
  });

  careerStats.matches += 1;
  saveCareerStats();

  document.body.classList.add("in-game");
  document.getElementById("homeNavBtn").style.display = "inline-flex";
  document.getElementById("modeScreen").style.display = "none";
  document.getElementById("playerCountScreen").style.display = "none";
  document.getElementById("finalScreen").style.display = "none";

  const banner = document.getElementById("championBanner");
  banner.style.display = "none";
  banner.textContent = "";

  document.getElementById("gameScreen").style.display = "";
  const logList = document.getElementById("activityLogList");
  if (logList) logList.innerHTML = "";

  setupPlayerCards();
  buildBoardDom();
  renderBoard();
  initAllDiceFaces();
  updateStatus();
  renderDiceFace(1, players[currentPlayerIndex]);

  const first = players[currentPlayerIndex];
  const msg = `${playerDisplayNames[first]} की बारी — चमकते पासे पर टैप करें!`;
  setMessage(msg);
  addActivityLog(`🎲 नया मैच शुरू (${count} खिलाड़ी)`);

  if (bgmOn && soundOn) startBgm();
  if (gameMode === "ai" && first === humanColor) {
    setTimeout(() => { if (runId === gameRunId) playTurnChime(); }, 150);
  }
}

function setupPlayerCards() {
  COLORS.forEach(c => {
    const card = document.getElementById("playerCard-" + c);
    const nameEl = document.getElementById("playerName-" + c);
    if (!card) return;

    if (players.includes(c)) {
      card.classList.remove("inactive-slot");
      nameEl.textContent = playerDisplayNames[c] || COLOR_NAMES[c];
    } else {
      card.classList.add("inactive-slot");
    }
  });
}

function updatePlayerStats() {
  players.forEach(c => {
    const poses = piecePositions[c];
    const pipsEl = document.getElementById("pips-" + c);
    if (pipsEl) {
      const pips = pipsEl.querySelectorAll(".pip");
      poses.forEach((p, idx) => {
        if (!pips[idx]) return;
        pips[idx].classList.remove("on-track", "at-home");
        if (p === 56) pips[idx].classList.add("at-home");
        else if (p >= 0) pips[idx].classList.add("on-track");
      });
    }

    const avatarEl = document.getElementById("avatarSprite-" + c);
    if (avatarEl) {
      const mood = playerMoods[c] || "khushi";
      avatarEl.className = `spriteInner sprite-${c}-${mood} is-moving`;
    }
  });
}

function addActivityLog(text) {
  const list = document.getElementById("activityLogList");
  if (!list) return;
  const li = document.createElement("li");
  li.textContent = text;
  list.prepend(li);
  while (list.children.length > 20) {
    list.removeChild(list.lastChild);
  }
}

// =========================================================
// 6. Board DOM Construction (Authentic 15x15 Ludo)
// =========================================================
function buildBoardDom() {
  const board = document.getElementById("board");
  board.innerHTML = "";
  const fx = document.getElementById("boardEffectsLayer");
  if (fx) fx.innerHTML = "";

  const skipCells = new Set();

  COLORS.forEach(color => {
    const { rowStart, colStart } = YARD_QUADRANT[color];
    for (let r = rowStart + 1; r <= rowStart + 4; r++) {
      for (let c = colStart + 1; c <= colStart + 4; c++) {
        skipCells.add(r + "_" + c);
      }
    }
  });

  for (let r = 6; r <= 8; r++) {
    for (let c = 6; c <= 8; c++) {
      skipCells.add(r + "_" + c);
    }
  }

  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      if (skipCells.has(r + "_" + c)) continue;
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.row = r;
      cell.dataset.col = c;
      cell.style.gridRow = (r + 1) + "";
      cell.style.gridColumn = (c + 1) + "";
      board.appendChild(cell);
    }
  }

  COLORS.forEach(color => {
    const { rowStart, colStart } = YARD_QUADRANT[color];
    for (let r = rowStart; r < rowStart + 6; r++) {
      for (let c = colStart; c < colStart + 6; c++) {
        const dom = getCellDom(r, c);
        if (dom) dom.classList.add("yard-" + color);
      }
    }
  });

  SHARED_PATH.forEach(pos => {
    const dom = getCellDom(pos[0], pos[1]);
    if (dom) dom.classList.add("path");
  });

  COLORS.forEach(color => {
    const startPos = SHARED_PATH[START_INDEX[color]];
    const dom = getCellDom(startPos[0], startPos[1]);
    if (dom) dom.classList.add("start-" + color);
  });

  SAFE_INDEXES.forEach(idx => {
    const pos = SHARED_PATH[idx];
    const dom = getCellDom(pos[0], pos[1]);
    if (dom && !dom.className.includes("start-")) {
      dom.classList.add("safe-neutral");
    }
  });

  COLORS.forEach(color => {
    HOME_STRETCH[color].forEach((pos, idx) => {
      const dom = getCellDom(pos[0], pos[1]);
      if (dom) {
        dom.classList.add("home-" + color);
        if (idx === 0) dom.classList.add("arrow-" + color);
      }
    });
  });

  COLORS.forEach(color => {
    const { rowStart, colStart } = YARD_QUADRANT[color];
    const yardBox = document.createElement("div");
    yardBox.className = "cell yardBoxCell yard-" + color;
    yardBox.id = "yardBox-" + color;
    yardBox.style.gridRow = (rowStart + 2) + " / span 4";
    yardBox.style.gridColumn = (colStart + 2) + " / span 4";

    for (let i = 0; i < 4; i++) {
      const dock = document.createElement("div");
      dock.className = "yard-dock";
      dock.id = `dock-${color}-${i}`;
      dock.onclick = () => onYardDockClick(color, i);
      yardBox.appendChild(dock);
    }

    board.appendChild(yardBox);
  });

  const centerHub = document.createElement("div");
  centerHub.className = "center-hub";
  centerHub.id = "centerHub";

  ["red", "green", "yellow", "blue"].forEach(color => {
    const triangle = document.createElement("div");
    triangle.className = "center-triangle " + color;
    centerHub.appendChild(triangle);

    const pod = document.createElement("div");
    pod.className = "home-tokens-pod " + color;
    pod.id = "homePod-" + color;
    centerHub.appendChild(pod);
  });

  const crown = document.createElement("div");
  crown.className = "center-crown";
  crown.textContent = "🏆";
  centerHub.appendChild(crown);

  board.appendChild(centerHub);
}

function getCellDom(r, c) {
  return document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`);
}

// =========================================================
// 7. Board Rendering, Stacking & Automatic Target Beacons
// =========================================================
function renderBoard() {
  document.querySelectorAll(".board .piece:not(.overlayPiece), .target-beacon").forEach(p => p.remove());
  document.querySelectorAll(".yard-dock").forEach(d => d.classList.remove("can-unlock"));
  document.querySelectorAll(".cell:not(.yardBoxCell)").forEach(el => {
    el.onclick = null;
  });

  const current = players[currentPlayerIndex];
  const isHumanTurn = awaitingMove && !(gameMode === "ai" && current !== humanColor);
  const movable = isHumanTurn ? getMovablePieces(current, diceValue) : [];

  const trackGroups = new Map();

  players.forEach(color => {
    for (let i = 0; i < 4; i++) {
      const pos = piecePositions[color][i];
      const key = `${color}_${i}`;
      if (movingPieceKey === key) continue;

      if (pos === -1) {
        const dock = document.getElementById(`dock-${color}-${i}`);
        if (dock) {
          const piece = createPieceElement(color, i, "khushi", true);
          if (color === current && movable.includes(i)) {
            dock.classList.add("can-unlock");
            piece.classList.add("movable");
            piece.onclick = (e) => {
              e.stopPropagation();
              onPieceClick(color, i);
            };
          }
          dock.appendChild(piece);
        }
      } else if (pos === 56) {
        const pod = document.getElementById("homePod-" + color);
        if (pod) {
          const piece = createPieceElement(color, i, "jeet", false);
          piece.classList.add("in-center");
          pod.appendChild(piece);
        }
      } else {
        const [r, c] = LOCAL_PATH[color][pos];
        const dom = getCellDom(r, c);
        if (dom) {
          if (!trackGroups.has(dom)) trackGroups.set(dom, []);
          trackGroups.get(dom).push({ color, pieceIndex: i });
        }
      }
    }
  });

  trackGroups.forEach((list, dom) => {
    const count = list.length;
    list.forEach((item, idx) => {
      const { color, pieceIndex } = item;
      const piece = createPieceElement(color, pieceIndex, "daudna", false);

      const isMovable = color === current && movable.includes(pieceIndex);
      if (isMovable) {
        piece.classList.add("movable");
        piece.onclick = (e) => {
          e.stopPropagation();
          onPieceClick(color, pieceIndex);
        };
      }

      if (count > 1) {
        piece.classList.add("stacked");
        const stackClassIdx = Math.min(idx, 3);
        const stackBucket = Math.min(count, 4);
        piece.classList.add(`stack-${stackBucket}-${stackClassIdx}`);
      }

      dom.appendChild(piece);
    });

    dom.onclick = () => {
      const match = list.find(it => it.color === current && movable.includes(it.pieceIndex));
      if (match) onPieceClick(match.color, match.pieceIndex);
    };
  });

  // Render clear Destination Target Beacons for human player's movable tokens!
  if (isHumanTurn && movable.length > 0) {
    renderTargetBeacons(current, movable);
  }

  updatePlayerStats();
}

function renderTargetBeacons(color, movable) {
  const placedCells = new Set();

  movable.forEach(pieceIndex => {
    const oldPos = piecePositions[color][pieceIndex];
    const newPos = oldPos === -1 ? 0 : oldPos + diceValue;

    if (newPos === 56) {
      if (placedCells.has("HOME")) return;
      placedCells.add("HOME");
      const hub = document.getElementById("centerHub");
      if (hub) {
        const beacon = document.createElement("div");
        beacon.className = "target-beacon home-target";
        beacon.innerHTML = `<span class="beacon-icon">🏆</span><span class="beacon-label">घर!</span>`;
        beacon.onclick = (e) => {
          e.stopPropagation();
          onPieceClick(color, pieceIndex);
        };
        hub.appendChild(beacon);
      }
      return;
    }

    const [r, c] = LOCAL_PATH[color][newPos];
    const cellKey = `${r}_${c}`;
    if (placedCells.has(cellKey)) return;
    placedCells.add(cellKey);

    const targetDom = getCellDom(r, c);
    if (!targetDom) return;

    const sharedIdx = newPos <= 50 ? SHARED_PATH.findIndex(p => p[0] === r && p[1] === c) : -1;
    const isSafe = sharedIdx !== -1 && SAFE_INDEXES.includes(sharedIdx);
    const willCapture = !isSafe && newPos <= 50 && checkOpponentAtCell(color, r, c);

    const beacon = document.createElement("div");
    if (willCapture) {
      beacon.className = "target-beacon capture-target";
      beacon.innerHTML = `<span class="beacon-icon">💥</span><span class="beacon-label">काटो!</span>`;
    } else if (isSafe) {
      beacon.className = "target-beacon safe-target";
      beacon.innerHTML = `<span class="beacon-icon">★</span><span class="beacon-label">सेफ</span>`;
    } else {
      beacon.className = "target-beacon normal-target";
      beacon.innerHTML = `<span class="beacon-icon">🎯</span>`;
    }

    beacon.onclick = (e) => {
      e.stopPropagation();
      onPieceClick(color, pieceIndex);
    };
    targetDom.appendChild(beacon);
  });
}

function checkOpponentAtCell(myColor, r, c) {
  return players.some(other => {
    if (other === myColor) return false;
    return piecePositions[other].some(p => {
      if (p < 0 || p > 50) return false;
      const [orr, occ] = LOCAL_PATH[other][p];
      return orr === r && occ === c;
    });
  });
}

function createPieceElement(color, pieceIndex, defaultMood, inDock) {
  const piece = document.createElement("div");
  piece.className = `piece ${color}` + (inDock ? " in-dock" : "");
  piece.dataset.color = color;
  piece.dataset.pieceIndex = pieceIndex;

  const inner = document.createElement("div");
  const spriteClass = (defaultMood === "khushi" || defaultMood === "jeet")
    ? `sprite-${color}-${defaultMood}`
    : `sprite-${color}-daudna-front`;

  inner.className = `spriteInner ${spriteClass}`;
  piece.appendChild(inner);
  return piece;
}

function onYardDockClick(color, pieceIndex) {
  if (!awaitingMove || isAnimatingMove) return;
  if (color !== players[currentPlayerIndex]) return;
  const movable = getMovablePieces(color, diceValue);
  if (!movable.includes(pieceIndex)) return;
  if (gameMode === "ai" && color !== humanColor) return;

  movePiece(color, pieceIndex);
}

function onPieceClick(color, pieceIndex) {
  if (!awaitingMove || isAnimatingMove) return;
  if (color !== players[currentPlayerIndex]) return;
  const movable = getMovablePieces(color, diceValue);
  if (!movable.includes(pieceIndex)) return;
  if (gameMode === "ai" && color !== humanColor) return;

  movePiece(color, pieceIndex);
}

// =========================================================
// 8. Dice Rolling & Turn Logic
// =========================================================
const DICE_PATTERNS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function initAllDiceFaces() {
  COLORS.forEach(c => renderDiceFace(1, c));
}

function renderDiceFace(value, targetColor) {
  const current = targetColor || players[currentPlayerIndex];
  const face = document.getElementById("diceFace-" + current);
  if (!face) return;
  face.classList.toggle("dice-six", value === 6);
  face.innerHTML = "";
  for (let i = 0; i < 9; i++) {
    const dot = document.createElement("div");
    dot.className = "dot";
    if (!DICE_PATTERNS[value].includes(i)) dot.style.visibility = "hidden";
    face.appendChild(dot);
  }
}

// Click anywhere on active player card or dice station to roll!
COLORS.forEach(c => {
  const card = document.getElementById("playerCard-" + c);
  if (card) {
    card.addEventListener("click", () => handleDiceClick(c));
  }
});

function handleDiceClick(clickedColor) {
  if (awaitingMove || isAnimatingMove || isRollingDice) return;
  if (document.getElementById("gameScreen").style.display === "none") return;

  const current = players[currentPlayerIndex];
  if (gameMode === "ai" && current !== humanColor) return;
  if (gameMode === "pass4" && clickedColor !== current) {
    setMessage(`${COLOR_NAMES[current]} की बारी है! ${COLOR_NAMES[current]} के पासे पर टैप करें`);
    return;
  }

  executeDiceRoll(current);
}

function executeDiceRoll(current) {
  if (isRollingDice || awaitingMove || isAnimatingMove) return;
  const runId = gameRunId;
  isRollingDice = true;

  const cardEl = document.getElementById("playerCard-" + current);
  if (cardEl) cardEl.classList.remove("awaiting-roll");

  const diceFaceEl = document.getElementById("diceFace-" + current);
  if (diceFaceEl) {
    diceFaceEl.classList.remove("rolling");
    void diceFaceEl.offsetWidth;
    diceFaceEl.classList.add("rolling");
  }

  triggerHaptic(18);
  playDiceSound();
  setMessage(`${COLOR_NAMES[current]} का पासा घूम रहा है...`);

  let ticks = 0;
  const rollInterval = setInterval(() => {
    if (runId !== gameRunId) {
      clearInterval(rollInterval);
      return;
    }
    renderDiceFace(Math.floor(Math.random() * 6) + 1, current);
    ticks++;
    if (ticks >= 6) {
      clearInterval(rollInterval);
      diceValue = Math.floor(Math.random() * 6) + 1;
      renderDiceFace(diceValue, current);
      if (diceFaceEl) diceFaceEl.classList.remove("rolling");
      isRollingDice = false;
      playDiceResultSound(diceValue);
      afterDiceRolled(current, runId);
    }
  }, 68);
}

function afterDiceRolled(current, runId) {
  if (runId !== gameRunId) return;

  const streakBadge = document.getElementById("sixStreakBadge");
  if (diceValue === 6) {
    consecutiveSixes++;
    if (consecutiveSixes === 2) {
      streakBadge.textContent = "2 छक्के!";
      streakBadge.style.display = "block";
    }
  } else {
    consecutiveSixes = 0;
    streakBadge.style.display = "none";
  }

  if (consecutiveSixes >= 3) {
    consecutiveSixes = 0;
    streakBadge.style.display = "none";
    showComicReaction(current, "gussa", "3 छक्के रद्द!", "लगातार 3 छक्के आने पर बारी रद्द हो गई 😡", 1800);
    setMessage(`🚫 ${COLOR_NAMES[current]}: लगातार 3 छक्के! बारी रद्द`);
    addActivityLog(`🚫 ${COLOR_NAMES[current]} के लगातार 3 छक्के रद्द हुए`);
    setTimeout(() => {
      if (runId === gameRunId) handleTurnEnd(false);
    }, 1300);
    return;
  }

  const movable = getMovablePieces(current, diceValue);

  if (movable.length === 0) {
    showComicReaction(current, "ladkhadana", "फंस गए!", `${diceValue} आया, कोई चाल नहीं है 😅`, 1300);
    setMessage(`${COLOR_NAMES[current]}: ${diceValue} आया (कोई चाल नहीं)`);
    addActivityLog(`🎲 ${COLOR_NAMES[current]} ने ${diceValue} फेंका — कोई चाल नहीं`);
    setTimeout(() => {
      if (runId === gameRunId) handleTurnEnd(diceValue === 6);
    }, 850);
    return;
  }

  awaitingMove = true;
  renderBoard();

  if (diceValue === 6) {
    triggerHaptic([25, 20, 25]);
    showComicReaction(current, "khushi", "छक्का आया! 🥳", "वाह! एक और बारी पक्की!", 1200);
  }

  if (gameMode === "ai" && current !== humanColor) {
    setMessage(`${playerDisplayNames[current]}: ${diceValue} आया — चल रहा है...`);
    addActivityLog(`🎲 ${COLOR_NAMES[current]} ने ${diceValue} फेंका`);
    setTimeout(() => {
      if (runId !== gameRunId) return;
      const chosen = pickAiMove(current, diceValue, movable);
      movePiece(current, chosen);
    }, 520);
  } else {
    addActivityLog(`🎲 ${COLOR_NAMES[current]} ने ${diceValue} फेंका`);
    if (movable.length === 1 && autoMoveOn) {
      setMessage(`${COLOR_NAMES[current]}: ${diceValue} आया — ऑटो-चाल!`);
      setTimeout(() => {
        if (runId === gameRunId && awaitingMove && !isAnimatingMove) {
          movePiece(current, movable[0]);
        }
      }, 360);
    } else if (movable.length === 1) {
      setMessage(`${COLOR_NAMES[current]}: ${diceValue} आया! चमकती गोटी या 🎯 पर टैप करें`);
    } else {
      setMessage(`${COLOR_NAMES[current]}: ${diceValue} आया! अपनी पसंद की गोटी चुनें`);
    }
  }
}

function getMovablePieces(color, dice) {
  const result = [];
  for (let i = 0; i < 4; i++) {
    const pos = piecePositions[color][i];
    if (pos === -1) {
      if (dice === 6) result.push(i);
    } else if (pos >= 0 && pos < 56) {
      if (pos + dice <= 56) result.push(i);
    }
  }
  return result;
}

// =========================================================
// 9. Smooth Step-by-Step Movement & Board Effects
// =========================================================
const STEP_DELAY = 185;
const CELL_PCT = 100 / 15;

function computeDirection(fromCell, toCell) {
  if (toCell[1] > fromCell[1]) return "right";
  if (toCell[1] < fromCell[1]) return "left";
  if (toCell[0] < fromCell[0]) return "back";
  if (toCell[0] > fromCell[0]) return "front";
  return "front";
}

function createMovingOverlay(color) {
  const el = document.createElement("div");
  el.className = "piece overlayPiece " + color;
  const inner = document.createElement("div");
  inner.className = "spriteInner";
  el.appendChild(inner);
  document.getElementById("board").appendChild(el);
  return el;
}

function placeOverlayAtCell(el, cell, animate) {
  if (!animate) el.style.transition = "none";
  el.style.left = (cell[1] * CELL_PCT + 0.13) + "%";
  el.style.top = (cell[0] * CELL_PCT + 0.13) + "%";
  if (!animate) {
    void el.offsetWidth;
    el.style.transition = "";
  }
}

function setOverlaySprite(el, color, mood, direction, moving) {
  const inner = el.querySelector(".spriteInner");
  inner.className = `spriteInner sprite-${color}-${mood}-${direction}` + (moving ? " is-moving" : "");
}

function spawnTrailDot(cell) {
  const dom = getCellDom(cell[0], cell[1]);
  if (!dom) return;
  const dot = document.createElement("div");
  dot.className = "path-trail-dot";
  dom.appendChild(dot);
  setTimeout(() => dot.remove(), 550);
}

function showBoardCallout(row, col, text, isCapture = false) {
  const layer = document.getElementById("boardEffectsLayer");
  if (!layer) return;
  const badge = document.createElement("div");
  badge.className = "board-callout" + (isCapture ? " capture" : "");
  badge.style.left = ((col + 0.5) * CELL_PCT) + "%";
  badge.style.top = ((row + 0.25) * CELL_PCT) + "%";
  badge.textContent = text;
  layer.appendChild(badge);
  setTimeout(() => badge.remove(), 1200);
}

function showCaptureShockwave(row, col) {
  const layer = document.getElementById("boardEffectsLayer");
  if (!layer) return;
  const ring = document.createElement("div");
  ring.className = "capture-shockwave";
  ring.style.left = (col * CELL_PCT) + "%";
  ring.style.top = (row * CELL_PCT) + "%";
  layer.appendChild(ring);
  setTimeout(() => ring.remove(), 600);
}

function flyVictimToYard(victimColor, fromRow, fromCol) {
  const board = document.getElementById("board");
  if (!board) return;
  const { rowStart, colStart } = YARD_QUADRANT[victimColor];
  const targetRow = rowStart + 2.5;
  const targetCol = colStart + 2.5;

  const flyer = createMovingOverlay(victimColor);
  const inner = flyer.querySelector(".spriteInner");
  inner.className = `spriteInner sprite-${victimColor}-udaas is-moving`;
  flyer.style.transition = "left 0.45s cubic-bezier(0.22, 1, 0.36, 1), top 0.45s cubic-bezier(0.22, 1, 0.36, 1), transform 0.45s ease";
  placeOverlayAtCell(flyer, [fromRow, fromCol], false);

  requestAnimationFrame(() => {
    placeOverlayAtCell(flyer, [targetRow, targetCol], true);
    flyer.style.transform = "scale(0.65)";
  });

  setTimeout(() => flyer.remove(), 480);
}

function movePiece(color, pieceIndex) {
  if (isAnimatingMove) return;
  const runId = gameRunId;
  const oldPos = piecePositions[color][pieceIndex];
  const newPos = oldPos === -1 ? 0 : oldPos + diceValue;

  awaitingMove = false;
  isAnimatingMove = true;
  movingPieceKey = `${color}_${pieceIndex}`;
  renderBoard();

  const overlay = createMovingOverlay(color);

  if (oldPos === -1) {
    const startCell = LOCAL_PATH[color][0];
    placeOverlayAtCell(overlay, startCell, false);
    setOverlaySprite(overlay, color, "khushi", "front", true);
    playExitSound();
    triggerHaptic(22);
    showBoardCallout(startCell[0], startCell[1], "🚀 बाहर!");
    showComicReaction(color, "khushi", "गोटी बाहर! 🚀", "मैदान में आ गए!", 1100);
    addActivityLog(`🚀 ${COLOR_NAMES[color]} की गोटी बाहर निकली`);

    setTimeout(() => {
      if (runId !== gameRunId) { overlay.remove(); return; }
      finishMovement(color, pieceIndex, oldPos, newPos, overlay);
    }, 420);
    return;
  }

  const posList = [];
  for (let p = oldPos; p <= Math.min(newPos, 55); p++) {
    posList.push(p);
  }

  placeOverlayAtCell(overlay, LOCAL_PATH[color][oldPos], false);

  let idx = 1;
  function stepNext() {
    if (runId !== gameRunId) {
      overlay.remove();
      return;
    }
    if (idx < posList.length) {
      const fromCell = LOCAL_PATH[color][posList[idx - 1]];
      const toCell = LOCAL_PATH[color][posList[idx]];
      const dir = computeDirection(fromCell, toCell);
      spawnTrailDot(fromCell);
      setOverlaySprite(overlay, color, "daudna", dir, true);
      placeOverlayAtCell(overlay, toCell, true);
      playStepSound(idx);
      idx++;
      setTimeout(stepNext, STEP_DELAY);
    } else if (newPos === 56) {
      setOverlaySprite(overlay, color, "jeet", "front", true);
      placeOverlayAtCell(overlay, [7, 7], true);
      playHomeSound();
      triggerHaptic([35, 25, 80]);
      showBoardCallout(7, 7, "🏆 +1 घर!");
      showComicReaction(color, "jeet", "घर पहुँच गए! 🏆", "शानदार! गोटी मंज़िल पर!", 1600);
      addActivityLog(`🏆 ${COLOR_NAMES[color]} की एक गोटी घर पहुँची!`);
      triggerConfetti(45);
      setTimeout(() => {
        if (runId !== gameRunId) { overlay.remove(); return; }
        finishMovement(color, pieceIndex, oldPos, newPos, overlay);
      }, 520);
    } else {
      finishMovement(color, pieceIndex, oldPos, newPos, overlay);
    }
  }

  setTimeout(stepNext, 25);
}

function finishMovement(color, pieceIndex, oldPos, newPos, overlay) {
  piecePositions[color][pieceIndex] = newPos;
  overlay.remove();
  movingPieceKey = null;

  let captured = false;
  let victimColor = null;

  if (newPos >= 0 && newPos <= 50) {
    const [r, c] = LOCAL_PATH[color][newPos];
    const sharedIdx = SHARED_PATH.findIndex(p => p[0] === r && p[1] === c);
    const isSafe = SAFE_INDEXES.includes(sharedIdx);

    if (!isSafe) {
      players.forEach(other => {
        if (other === color) return;
        for (let i = 0; i < 4; i++) {
          const otherPos = piecePositions[other][i];
          if (otherPos >= 0 && otherPos <= 50) {
            const [orr, occ] = LOCAL_PATH[other][otherPos];
            if (orr === r && occ === c) {
              piecePositions[other][i] = -1;
              captured = true;
              victimColor = other;
              flyVictimToYard(other, r, c);
            }
          }
        }
      });
    } else if (oldPos !== -1) {
      playSafeSound();
      showBoardCallout(r, c, "★ सुरक्षित!");
    }
  }

  isAnimatingMove = false;
  renderBoard();

  if (captured && victimColor) {
    const [r, c] = LOCAL_PATH[color][newPos];
    playCaptureSound();
    triggerHaptic([45, 30, 75]);
    showCaptureShockwave(r, c);
    showBoardCallout(r, c, "💥 कट गई!", true);

    if (color === humanColor) {
      careerStats.captures += 1;
      saveCareerStats();
    }

    playerMoods[color] = "jeet";
    playerMoods[victimColor] = "udaas";
    showComicReaction(color, "jeet", "गोटी कट गई! 💥", `${COLOR_NAMES[color]} ने ${COLOR_NAMES[victimColor]} को यार्ड भेजा!`, 1900);
    setMessage(`💥 ${COLOR_NAMES[color]} ने ${COLOR_NAMES[victimColor]} की गोटी काटी! अतिरिक्त चाल!`);
    addActivityLog(`💥 ${COLOR_NAMES[color]} ने ${COLOR_NAMES[victimColor]} की गोटी काट दी!`);
  }

  checkWinner(color);

  const hasExtraTurn = (diceValue === 6 || captured);
  handleTurnEnd(hasExtraTurn);
}

// =========================================================
// 10. Turn Transition & Yard Spotlight
// =========================================================
function handleTurnEnd(extraTurn) {
  const runId = gameRunId;
  const current = players[currentPlayerIndex];
  const currentFinished = finishedColors.has(current);

  if (extraTurn && !currentFinished) {
    setMessage(`🎉 ${COLOR_NAMES[current]} को मिली एक और बारी! पासा फेंकें`);
    updateStatus();

    if (gameMode === "ai" && current !== humanColor) {
      setTimeout(() => { if (runId === gameRunId) executeDiceRoll(current); }, 580);
    } else {
      playTurnChime();
    }
    return;
  }

  consecutiveSixes = 0;
  document.getElementById("sixStreakBadge").style.display = "none";

  let safetyGuard = 0;
  do {
    currentPlayerIndex = (currentPlayerIndex + 1) % players.length;
    safetyGuard++;
  } while (finishedColors.has(players[currentPlayerIndex]) && safetyGuard <= players.length);

  if (finishedColors.size >= players.length - 1) return;

  updateStatus();

  const nextPlayer = players[currentPlayerIndex];
  setMessage(`${playerDisplayNames[nextPlayer]} की बारी — पासा फेंकें`);

  if (gameMode === "ai" && nextPlayer !== humanColor) {
    setTimeout(() => { if (runId === gameRunId) executeDiceRoll(nextPlayer); }, 580);
  } else {
    playTurnChime();
  }
}

function updateStatus() {
  const current = players[currentPlayerIndex];

  const tag = document.getElementById("turnPlayerTag");
  if (tag) {
    tag.className = "turn-player-tag " + current;
    tag.textContent = COLOR_NAMES[current];
  }

  COLORS.forEach(c => {
    const card = document.getElementById("playerCard-" + c);
    const yard = document.getElementById("yardBox-" + c);
    const isCurrent = c === current;

    if (card) {
      card.classList.toggle("active-turn", isCurrent);
      card.classList.toggle("awaiting-roll", isCurrent && !awaitingMove && !isAnimatingMove && !isRollingDice);
    }
    if (yard) {
      yard.classList.toggle("active-yard-turn", isCurrent);
    }
  });
}

function setMessage(msg) {
  const el = document.getElementById("messageText");
  if (el) el.textContent = msg;
}

// =========================================================
// 11. Comic Reactions & Social Taunts
// =========================================================
let comicTimeout = null;
function showComicReaction(color, mood, title, subtitle, duration = 1600) {
  playerMoods[color] = mood;
  updatePlayerStats();

  const bubble = document.getElementById("bubble-" + color);
  if (bubble) {
    bubble.textContent = subtitle;
    bubble.style.display = "block";
    setTimeout(() => { bubble.style.display = "none"; }, duration);
  }

  const banner = document.getElementById("comicMoodBanner");
  const inner = document.getElementById("comicMoodInner");
  const titleEl = document.getElementById("comicMoodTitle");
  const subEl = document.getElementById("comicMoodSubtitle");

  if (!banner || !inner) return;

  inner.className = `spriteInner sprite-${color}-${mood} is-moving`;
  titleEl.textContent = title;
  subEl.textContent = subtitle;

  banner.classList.add("show");
  clearTimeout(comicTimeout);
  comicTimeout = setTimeout(() => {
    banner.classList.remove("show");
  }, duration);
}

document.querySelectorAll(".reaction-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const target = (gameMode === "ai") ? humanColor : players[currentPlayerIndex];
    const mood = chip.dataset.mood;
    const text = chip.dataset.text;
    playReactionSound(mood);
    triggerHaptic(15);
    showComicReaction(target, mood, `${COLOR_NAMES[target]} कहता है:`, text, 1900);
  });
});

// =========================================================
// 12. Winner Detection & Victory Podium
// =========================================================
function checkWinner(color) {
  if (finishedColors.has(color)) return;
  if (!piecePositions[color].every(p => p === 56)) return;

  finishedColors.add(color);
  finishOrder.push(color);
  playerMoods[color] = "jeet";
  triggerConfetti(70);

  if (finishOrder.length === 1) {
    if (color === humanColor) {
      careerStats.wins += 1;
      saveCareerStats();
    }
    const banner = document.getElementById("championBanner");
    banner.textContent = `🏆 ${playerDisplayNames[color]} बना चैंपियन!`;
    banner.style.display = "block";
    showComicReaction(color, "jeet", "विजेता! 🥇", `बधाई हो! ${COLOR_NAMES[color]} ने बाज़ी मार ली!`, 2400);
    addActivityLog(`🥇 ${playerDisplayNames[color]} ने पहला स्थान जीता!`);
  } else {
    showComicReaction(color, "jeet", "स्थान प्राप्त!", `${COLOR_NAMES[color]} ने #${finishOrder.length} स्थान हासिल किया!`, 2000);
    addActivityLog(`🏅 ${playerDisplayNames[color]} ने स्थान #${finishOrder.length} हासिल किया`);
  }

  if (finishOrder.length >= players.length - 1) {
    const runId = gameRunId;
    setTimeout(() => {
      if (runId === gameRunId) endGame();
    }, 1100);
  }
}

function endGame() {
  stopBgm();
  document.body.classList.remove("in-game");

  const remaining = players.filter(c => !finishedColors.has(c));
  const fullOrder = [...finishOrder, ...remaining];
  const medals = ["🥇 पहला स्थान", "🥈 दूसरा स्थान", "🥉 तीसरा स्थान", "4️⃣ चौथा स्थान"];

  for (let i = 1; i <= 3; i++) {
    const charBox = document.getElementById(`podiumChar-${i}`);
    if (charBox) {
      const pColor = fullOrder[i - 1];
      if (pColor) {
        charBox.style.display = "block";
        const inner = charBox.querySelector(".spriteInner");
        inner.className = `spriteInner sprite-${pColor}-jeet is-moving`;
      } else {
        charBox.style.display = "none";
      }
    }
  }

  const list = document.getElementById("rankingList");
  list.innerHTML = "";

  fullOrder.forEach((color, i) => {
    const row = document.createElement("div");
    row.className = "rankingRow";
    const homeCount = piecePositions[color].filter(p => p === 56).length;
    row.innerHTML = `
      <div class="ranking-left">
        <span>${medals[i] || (i + 1) + "."}</span>
        <span style="color:${color === 'yellow' ? '#ffd54f' : color === 'blue' ? '#60a5fa' : color === 'green' ? '#69f0ae' : '#ff6f60'}; font-weight:800;">
          ${playerDisplayNames[color] || COLOR_NAMES[color]}
        </span>
      </div>
      <div class="tabular-nums">🏠 ${homeCount}/4</div>
    `;
    list.appendChild(row);
  });

  document.getElementById("gameScreen").style.display = "none";
  document.getElementById("finalScreen").style.display = "block";
  playHomeSound();
  triggerConfetti(90);
}

// =========================================================
// 13. Smart AI Logic
// =========================================================
function pickAiMove(color, dice, movable) {
  if (aiDifficulty === "easy") {
    return movable[Math.floor(Math.random() * movable.length)];
  }

  let bestIndex = movable[0];
  let bestScore = -9999;

  movable.forEach(idx => {
    const oldPos = piecePositions[color][idx];
    const newPos = oldPos === -1 ? 0 : oldPos + dice;
    let score = 0;

    if (newPos === 56) score += 120;

    if (newPos <= 50) {
      const [r, c] = LOCAL_PATH[color][newPos];
      const sharedIdx = SHARED_PATH.findIndex(p => p[0] === r && p[1] === c);
      const isSafe = SAFE_INDEXES.includes(sharedIdx);

      if (!isSafe && checkOpponentAtCell(color, r, c)) {
        score += 95;
      }
      if (isSafe) score += 35;
    }

    if (oldPos === -1 && dice === 6) score += 45;

    if (aiDifficulty === "hard" && oldPos >= 0 && oldPos <= 50) {
      const [cr, cc] = LOCAL_PATH[color][oldPos];
      const curShared = SHARED_PATH.findIndex(p => p[0] === cr && p[1] === cc);
      if (!SAFE_INDEXES.includes(curShared)) {
        const inDanger = players.some(other => {
          if (other === color) return false;
          return piecePositions[other].some(p => {
            if (p < 0 || p > 50) return false;
            const [orr, occ] = LOCAL_PATH[other][p];
            return (Math.abs(orr - cr) + Math.abs(occ - cc)) <= 6;
          });
        });
        if (inDanger) score += 32;
      }
    }

    score += (oldPos >= 0 ? oldPos : 0) * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestIndex = idx;
    }
  });

  return bestIndex;
}

// =========================================================
// 14. Lightweight Canvas Confetti Engine
// =========================================================
function triggerConfetti(count = 50) {
  const canvas = document.getElementById("confettiCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const particles = [];
  const colors = ["#e53935", "#2e7d32", "#fbc02d", "#1e88e5", "#ffd54f", "#ffffff"];

  for (let i = 0; i < count; i++) {
    particles.push({
      x: canvas.width / 2 + (Math.random() * 180 - 90),
      y: canvas.height * 0.42,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.9) * 14,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      rotation: Math.random() * 360,
      vRot: (Math.random() - 0.5) * 10
    });
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35;
      p.alpha -= 0.014;
      p.rotation += p.vRot;

      if (p.alpha > 0) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
    });

    if (alive) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  requestAnimationFrame(draw);
}

// =========================================================
// 15. UI Controls, Settings, Modals, Keyboard & PWA Install
// =========================================================
let pendingMode = "ai";
let lastCount = 2;

document.getElementById("vsAiBtn").addEventListener("click", () => {
  pendingMode = "ai";
  document.getElementById("setupScreenTitle").textContent = "कंप्यूटर (AI) मुकाबला";
  document.getElementById("aiDifficultySection").style.display = "block";
  document.getElementById("modeScreen").style.display = "none";
  document.getElementById("playerCountScreen").style.display = "block";
});

document.getElementById("pass4Btn").addEventListener("click", () => {
  pendingMode = "pass4";
  document.getElementById("setupScreenTitle").textContent = "दोस्तों के साथ (Pass & Play)";
  document.getElementById("aiDifficultySection").style.display = "none";
  document.getElementById("modeScreen").style.display = "none";
  document.getElementById("playerCountScreen").style.display = "block";
});

document.querySelectorAll(".color-pick-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-pick-btn").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    humanColor = btn.dataset.color;
  });
});

document.querySelectorAll(".diff-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".diff-btn").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    aiDifficulty = btn.dataset.diff;
  });
});

document.querySelectorAll(".playerCountBtn").forEach(btn => {
  btn.addEventListener("click", () => {
    lastCount = parseInt(btn.dataset.count, 10);
    initGame(pendingMode, lastCount);
  });
});

document.getElementById("backToModeBtn").addEventListener("click", () => {
  document.getElementById("playerCountScreen").style.display = "none";
  document.getElementById("modeScreen").style.display = "block";
});

function backToHome() {
  gameRunId++;
  isAnimatingMove = false;
  isRollingDice = false;
  awaitingMove = false;
  stopBgm();
  document.body.classList.remove("in-game");
  document.getElementById("homeNavBtn").style.display = "none";
  document.getElementById("gameScreen").style.display = "none";
  document.getElementById("finalScreen").style.display = "none";
  document.getElementById("modeScreen").style.display = "block";
}

document.getElementById("playAgainSameBtn").addEventListener("click", () => {
  initGame(gameMode, players.length || lastCount);
});
document.getElementById("finalRestartBtn").addEventListener("click", backToHome);

// Confirm Exit Modal
const exitConfirmModal = document.getElementById("exitConfirmModal");
document.getElementById("homeNavBtn").addEventListener("click", () => {
  exitConfirmModal.classList.add("show");
});
document.getElementById("closeExitModalBtn").addEventListener("click", () => exitConfirmModal.classList.remove("show"));
document.getElementById("cancelExitBtn").addEventListener("click", () => exitConfirmModal.classList.remove("show"));
document.getElementById("confirmExitBtn").addEventListener("click", () => {
  exitConfirmModal.classList.remove("show");
  backToHome();
});

// Audio & Settings UI Sync
const muteBtn = document.getElementById("muteBtn");
const volumeSlider = document.getElementById("volumeSlider");
const volumePercent = document.getElementById("volumePercent");
const settingsBgmToggle = document.getElementById("settingsBgmToggle");
const settingsAutoMoveToggle = document.getElementById("settingsAutoMoveToggle");
const settingsVibToggle = document.getElementById("settingsVibToggle");
const autoMoveQuickLabel = document.getElementById("autoMoveQuickLabel");

function syncSettingsUI() {
  muteBtn.innerHTML = `${soundOn ? "🔊" : "🔇"} <span id="muteBtnLabel">${soundOn ? "आवाज़" : "म्यूट"}</span>`;
  muteBtn.classList.toggle("active", soundOn);

  const volPct = Math.round(masterVolume * 100);
  if (volumeSlider) volumeSlider.value = volPct;
  if (volumePercent) volumePercent.textContent = `${volPct}%`;

  if (settingsBgmToggle) {
    settingsBgmToggle.textContent = bgmOn ? "चालू" : "बंद";
    settingsBgmToggle.classList.toggle("active", bgmOn);
  }
  if (settingsAutoMoveToggle) {
    settingsAutoMoveToggle.textContent = autoMoveOn ? "चालू" : "बंद";
    settingsAutoMoveToggle.classList.toggle("active", autoMoveOn);
  }
  if (autoMoveQuickLabel) {
    autoMoveQuickLabel.textContent = `ऑटो-चाल: ${autoMoveOn ? "चालू" : "बंद"}`;
  }
  if (settingsVibToggle) {
    settingsVibToggle.textContent = hapticsOn ? "चालू" : "बंद";
    settingsVibToggle.classList.toggle("active", hapticsOn);
  }
}

muteBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  localStorage.setItem("ludo_sound_on", soundOn);
  if (soundOn) {
    getAudioCtx();
    playTurnChime();
    if (bgmOn && document.body.classList.contains("in-game")) startBgm();
  } else {
    stopBgm();
  }
  syncSettingsUI();
});

if (volumeSlider) {
  volumeSlider.addEventListener("input", () => {
    masterVolume = Math.max(0.1, parseInt(volumeSlider.value, 10) / 100);
    localStorage.setItem("ludo_volume", masterVolume.toFixed(2));
    getAudioCtx();
    syncSettingsUI();
  });
}

if (settingsBgmToggle) {
  settingsBgmToggle.addEventListener("click", () => {
    bgmOn = !bgmOn;
    localStorage.setItem("ludo_bgm_on", bgmOn);
    if (bgmOn && soundOn && document.body.classList.contains("in-game")) {
      getAudioCtx();
      startBgm();
    } else {
      stopBgm();
    }
    syncSettingsUI();
  });
}

if (settingsAutoMoveToggle) {
  settingsAutoMoveToggle.addEventListener("click", () => {
    autoMoveOn = !autoMoveOn;
    localStorage.setItem("ludo_automove_on", autoMoveOn);
    syncSettingsUI();
  });
}

if (settingsVibToggle) {
  settingsVibToggle.addEventListener("click", () => {
    hapticsOn = !hapticsOn;
    localStorage.setItem("ludo_haptics_on", hapticsOn);
    if (hapticsOn) triggerHaptic(25);
    syncSettingsUI();
  });
}

document.getElementById("testSoundBtn").addEventListener("click", () => {
  soundOn = true;
  localStorage.setItem("ludo_sound_on", "true");
  getAudioCtx();
  playHomeSound();
  triggerHaptic(30);
  syncSettingsUI();
});

// Settings Modal
const settingsModal = document.getElementById("settingsModal");
document.getElementById("settingsBtn").addEventListener("click", () => settingsModal.classList.add("show"));
document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsModal.classList.remove("show"));
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) settingsModal.classList.remove("show");
});

// Rules Modal
const rulesModal = document.getElementById("rulesModal");
document.getElementById("rulesBtn").addEventListener("click", () => rulesModal.classList.add("show"));
document.getElementById("closeRulesBtn").addEventListener("click", () => rulesModal.classList.remove("show"));
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.classList.remove("show");
});

// Keyboard shortcut (Space / Enter to roll or single-move on desktop)
window.addEventListener("keydown", (e) => {
  if (e.code !== "Space" && e.code !== "Enter") return;
  if (document.getElementById("gameScreen").style.display === "none") return;
  if (document.querySelector(".modal-backdrop.show")) return;

  const current = players[currentPlayerIndex];
  if (gameMode === "ai" && current !== humanColor) return;

  e.preventDefault();
  if (!awaitingMove && !isAnimatingMove && !isRollingDice) {
    executeDiceRoll(current);
  } else if (awaitingMove && !isAnimatingMove) {
    const movable = getMovablePieces(current, diceValue);
    if (movable.length === 1) movePiece(current, movable[0]);
  }
});

// PWA Service Worker, Offline Indicator & Install Prompt (Android/Desktop + iOS)
let deferredInstallPrompt = null;
const installAppBtn = document.getElementById("installAppBtn");
const offlineBanner = document.getElementById("offlineBanner");
const iosInstallModal = document.getElementById("iosInstallModal");

function updateOnlineIndicator() {
  if (!offlineBanner) return;
  offlineBanner.style.display = navigator.onLine ? "none" : "block";
}
window.addEventListener("online", updateOnlineIndicator);
window.addEventListener("offline", updateOnlineIndicator);
updateOnlineIndicator();

const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIOSDevice = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

if (!isStandalone && isIOSDevice && installAppBtn) {
  installAppBtn.textContent = "📲 iPhone पर इंस्टॉल करें (ऑफ़लाइन भी खेलें)";
  installAppBtn.style.display = "block";
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (!isStandalone && installAppBtn) {
    installAppBtn.textContent = "📲 मोबाइल ऐप की तरह इंस्टॉल करें (ऑफ़लाइन भी खेलें)";
    installAppBtn.style.display = "block";
  }
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  if (installAppBtn) installAppBtn.style.display = "none";
});

if (installAppBtn) {
  installAppBtn.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installAppBtn.style.display = "none";
    } else if (isIOSDevice && iosInstallModal) {
      iosInstallModal.classList.add("show");
    }
  });
}

if (iosInstallModal) {
  document.getElementById("closeIosInstallBtn")?.addEventListener("click", () => iosInstallModal.classList.remove("show"));
  document.getElementById("doneIosInstallBtn")?.addEventListener("click", () => iosInstallModal.classList.remove("show"));
  iosInstallModal.addEventListener("click", (e) => {
    if (e.target === iosInstallModal) iosInstallModal.classList.remove("show");
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js", { scope: "/" })
    .then((reg) => { reg.update().catch(() => {}); })
    .catch(() => {});
}

window.addEventListener("resize", () => {
  const c = document.getElementById("confettiCanvas");
  if (c) {
    c.width = window.innerWidth;
    c.height = window.innerHeight;
  }
});

// Initial Sync
renderCareerStats();
syncSettingsUI();
