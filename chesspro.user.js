// ==UserScript==
// @name         Chesspro Made by acel
// @namespace    https://acel.local/chesspro
// @version      1.1.7
// @description  UI simpel dengan 4 mode (Saran, Auto Play, Auto Lose, Custom Win/Lose acak), Auto New Game, Move Badge khusus langkah sendiri di papan, Promosi cepat prioritas Menteri, 3 engine, Elo per-engine, Top 3 moves + % + arrow badge stabil, & Auto-Save di Chess.com
// @author       acel
// @match        *://www.chess.com/*
// @match        *://chess.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  if (window.__CHESSPRO_ACEL_LOADED__) return;
  window.__CHESSPRO_ACEL_LOADED__ = true;

  const STORAGE_KEY = 'CHESSPRO_ACEL_SAVED_STATE_V1_1';

  const STOCKFISH_URLS = [
    'https://unpkg.com/stockfish.js@10.0.2/stockfish.js',
    'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js',
    'https://unpkg.com/stockfish@16.1.0/src/stockfish-nnue-16-single.js'
  ];

  const PACE_PRESETS = {
    bullet: { label: 'Bullet', minSec: 0.5, maxSec: 1.0, hint: '0.5s - 1.0s random' },
    blitz:  { label: 'Blitz',  minSec: 1.5, maxSec: 4.0, hint: '1.5s - 4.0s random' },
    rapid:  { label: 'Rapid',  minSec: 4.5, maxSec: 10.0, hint: '4.5s - 10.0s random' }
  };

  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 0
  };

  function safeInt(val, fallback, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    const rounded = Math.round(n);
    if (typeof min === 'number' && rounded < min) return min;
    if (typeof max === 'number' && rounded > max) return max;
    return rounded;
  }

  function generateShuffledCustomQueue(wins, losses) {
    const w = safeInt(wins, 0, 0, 20);
    const l = safeInt(losses, 0, 0, 20);
    const total = Math.max(1, w + l);
    const arr = [];
    for (let i = 0; i < w; i++) arr.push('autoplay');
    for (let i = 0; i < l; i++) arr.push('autolose');
    while (arr.length < total) arr.push('autoplay');

    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function loadRawStorage() {
    try {
      if (typeof GM_getValue === 'function') {
        const gmVal = GM_getValue(STORAGE_KEY, '');
        if (gmVal) return typeof gmVal === 'string' ? JSON.parse(gmVal) : gmVal;
      }
    } catch (_) {}

    try {
      const lsVal = window.localStorage.getItem(STORAGE_KEY);
      if (lsVal) return JSON.parse(lsVal);
    } catch (_) {}

    return null;
  }

  function saveStateToStorage() {
    const payload = {
      engine: state.engine,
      engineElos: {
        stockfish: safeInt(state.engineElos?.stockfish, 1600, 800, 4000),
        lc0: safeInt(state.engineElos?.lc0, 1600, 800, 4000),
        komodo: safeInt(state.engineElos?.komodo, 1600, 800, 4000)
      },
      loseEloCap: safeInt(state.loseEloCap, 800, 400, 800),
      mode: state.mode,
      pace: state.pace,
      lastRandomDelaySec: Number.isFinite(Number(state.lastRandomDelaySec))
        ? Number(state.lastRandomDelaySec)
        : 2.0,
      customWins: safeInt(state.customWins, 4, 0, 20),
      customLosses: safeInt(state.customLosses, 3, 0, 20),
      customQueue: state.customQueue,
      customIndex: safeInt(state.customIndex, 0, 0, 100),
      minimized: !!state.minimized,
      panelPos: state.panelPos
    };

    try {
      const serialized = JSON.stringify(payload);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      if (typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, serialized);
      }
    } catch (_) {}
  }

  const saved = loadRawStorage() || {};
  const initWins = safeInt(saved.customWins, 4, 0, 20);
  const initLosses = safeInt(saved.customLosses, 3, 0, 20);
  const initQueue =
    Array.isArray(saved.customQueue) && saved.customQueue.length > 0
      ? saved.customQueue.filter((x) => x === 'autoplay' || x === 'autolose')
      : generateShuffledCustomQueue(initWins, initLosses);

  const validEngines = ['stockfish', 'lc0', 'komodo'];
  const validModes = ['saran', 'autoplay', 'autolose', 'custom'];
  const validPaces = ['bullet', 'blitz', 'rapid'];

  const savedPos =
    saved.panelPos &&
    Number.isFinite(Number(saved.panelPos.left)) &&
    Number.isFinite(Number(saved.panelPos.top))
      ? { left: Math.round(Number(saved.panelPos.left)), top: Math.round(Number(saved.panelPos.top)) }
      : null;

  const state = {
    engine: validEngines.includes(saved.engine) ? saved.engine : 'stockfish',
    engineElos: {
      stockfish: safeInt(saved.engineElos?.stockfish, 1600, 800, 4000),
      lc0: safeInt(saved.engineElos?.lc0, 1600, 800, 4000),
      komodo: safeInt(saved.engineElos?.komodo, 1600, 800, 4000)
    },
    loseEloCap: safeInt(saved.loseEloCap, 800, 400, 800),
    mode: validModes.includes(saved.mode) ? saved.mode : 'saran',
    pace: validPaces.includes(saved.pace) ? saved.pace : 'blitz',
    lastRandomDelaySec: Number.isFinite(Number(saved.lastRandomDelaySec))
      ? Number(saved.lastRandomDelaySec)
      : 2.0,

    customWins: initWins,
    customLosses: initLosses,
    customQueue: initQueue.length > 0 ? initQueue : generateShuffledCustomQueue(initWins, initLosses),
    customIndex: safeInt(saved.customIndex, 0, 0, Math.max(0, initQueue.length - 1)),
    gameOverHandled: false,
    lastNewGameClickAt: 0,
    lastGameUrl: window.location.href,

    minimized: !!saved.minimized,
    panelPos: savedPos,

    thinking: false,
    isFastEvalRunning: false,
    thinkStartedAt: 0,
    lastFen: '',
    bestMove: '',
    evalText: '-',
    lastRawScoreCp: 0,
    topMoves: [],
    autoTimer: null,

    prevMyFenForMove: '',
    prevMyBestMove: '',
    prevMyTopMoves: [],
    prevMyWinProb: null,
    prevMyMaterialDiff: null,
    lastPlayedMoveInfo: null,
    moveBadgeEvaluating: false,
    lastOverlaySignature: ''
  };

  function getActiveActionMode() {
    if (state.mode === 'custom') {
      if (!state.customQueue.length) {
        state.customQueue = generateShuffledCustomQueue(state.customWins, state.customLosses);
        state.customIndex = 0;
      }
      if (state.customIndex >= state.customQueue.length) {
        state.customQueue = generateShuffledCustomQueue(state.customWins, state.customLosses);
        state.customIndex = 0;
      }
      return state.customQueue[state.customIndex] || 'autoplay';
    }
    return state.mode;
  }

  function isAutoExecutionMode() {
    const active = getActiveActionMode();
    return active === 'autoplay' || active === 'autolose';
  }

  function isLoseExecutionMode() {
    return getActiveActionMode() === 'autolose';
  }

  function normalizePromotionMove(uciMove, board) {
    if (!uciMove || uciMove.length < 4) return uciMove || '';
    const clean = uciMove.toLowerCase();
    if (isLoseExecutionMode()) return clean;

    const fromSq = clean.slice(0, 2);
    const toSq = clean.slice(2, 4);
    const toRank = toSq[1];

    if (clean.length === 5) {
      if (clean[4] !== 'q') {
        return `${fromSq}${toSq}q`;
      }
      return clean;
    }

    if ((toRank === '8' || toRank === '1') && board) {
      const fileNum = 'abcdefgh'.indexOf(fromSq[0]) + 1;
      const rankNum = parseInt(fromSq[1], 10);
      const pieceEl =
        board.querySelector(`.piece.square-${fileNum}${rankNum}`) ||
        board.querySelector(`[data-square="${fromSq}"]`);
      const cls = (pieceEl && typeof pieceEl.className === 'string' ? pieceEl.className : '') || '';
      const dp = (pieceEl && pieceEl.getAttribute('data-piece')) || '';
      const isPawn = /\b[wb]p\b/.test(cls) || /^[wb]p$/i.test(dp);
      if (isPawn) {
        return `${fromSq}${toSq}q`;
      }
    }

    return clean;
  }

  function getCurrentElo() {
    if (isLoseExecutionMode()) {
      const cap = safeInt(state.loseEloCap, 800, 400, 800);
      const engVal = safeInt(state.engineElos?.[state.engine], cap, 400, 4000);
      return Math.min(engVal, cap);
    }
    return safeInt(state.engineElos?.[state.engine], 1600, 800, 4000);
  }

  function setCurrentElo(val) {
    if (isLoseExecutionMode()) {
      state.loseEloCap = safeInt(val, 800, 400, 800);
      saveStateToStorage();
      return;
    }
    if (!state.engineElos || typeof state.engineElos !== 'object') {
      state.engineElos = { stockfish: 1600, lc0: 1600, komodo: 1600 };
    }
    state.engineElos[state.engine] = safeInt(val, 1600, 800, 4000);
    saveStateToStorage();
  }

  function rollRandomDelaySec() {
    const preset = PACE_PRESETS[state.pace] || PACE_PRESETS.blitz;
    const raw = preset.minSec + Math.random() * (preset.maxSec - preset.minSec);
    return Math.round(raw * 10) / 10;
  }

  function cpToWinProb(cp) {
    const clamped = Math.max(-1500, Math.min(1500, Number.isFinite(Number(cp)) ? Number(cp) : 0));
    return 1 / (1 + Math.exp(-0.00368208 * clamped));
  }

  function boardPlacementToMatrix(placement) {
    const matrix = Array.from({ length: 8 }, () => Array(8).fill(''));
    const rows = (placement || '').split('/');
    if (rows.length !== 8) return null;

    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (c >= 8) break;
        if (/[1-8]/.test(ch)) {
          c += parseInt(ch, 10);
        } else {
          matrix[r][c] = ch;
          c++;
        }
      }
    }
    return matrix;
  }

  function getMaterialBalanceForColor(placement, color) {
    const mat = boardPlacementToMatrix(placement);
    if (!mat) return 0;
    let mine = 0;
    let opp = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const ch = mat[r][c];
        if (!ch) continue;
        const pColor = ch === ch.toUpperCase() ? 'w' : 'b';
        const val = PIECE_VALUES[ch.toLowerCase()] || 0;
        if (pColor === color) mine += val;
        else opp += val;
      }
    }
    return mine - opp;
  }

  function detectPlayedUciMove(oldFen, newFen, expectedMoverColor) {
    if (!oldFen || !newFen) return null;
    const oldParts = oldFen.trim().split(/\s+/);
    const newParts = newFen.trim().split(/\s+/);
    const oldMat = boardPlacementToMatrix(oldParts[0]);
    const newMat = boardPlacementToMatrix(newParts[0]);
    if (!oldMat || !newMat) return null;

    const moverColor = expectedMoverColor || (oldParts[1] === 'b' ? 'b' : 'w');
    const files = 'abcdefgh';
    const disappeared = [];
    const appearedOrChanged = [];

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const o = oldMat[r][c];
        const n = newMat[r][c];
        if (o === n) continue;

        const sq = `${files[c]}${8 - r}`;
        const oColor = o ? (o === o.toUpperCase() ? 'w' : 'b') : null;
        const nColor = n ? (n === n.toUpperCase() ? 'w' : 'b') : null;

        if (oColor === moverColor && nColor !== moverColor) {
          disappeared.push({ sq, piece: o.toLowerCase(), r, c });
        }
        if (nColor === moverColor) {
          appearedOrChanged.push({
            sq,
            piece: n.toLowerCase(),
            r,
            c,
            promo: o && o.toLowerCase() !== n.toLowerCase()
          });
        }
      }
    }

    if (!disappeared.length || !appearedOrChanged.length) return null;

    if (disappeared.length === 2 && appearedOrChanged.length === 2) {
      const kingFrom = disappeared.find((x) => x.piece === 'k');
      const kingTo = appearedOrChanged.find((x) => x.piece === 'k');
      if (kingFrom && kingTo) {
        return {
          fromSq: kingFrom.sq,
          toSq: kingTo.sq,
          moverColor,
          uci: `${kingFrom.sq}${kingTo.sq}`
        };
      }
    }

    const fromObj =
      disappeared.find((d) => appearedOrChanged.some((a) => a.piece === d.piece || a.promo)) ||
      disappeared[0];

    const toObj =
      appearedOrChanged.find((a) => a.piece === fromObj.piece || a.promo) || appearedOrChanged[0];

    const promoSuffix = toObj.promo ? toObj.piece : '';
    return {
      fromSq: fromObj.sq,
      toSq: toObj.sq,
      moverColor,
      uci: `${fromObj.sq}${toObj.sq}${promoSuffix}`
    };
  }

  function classifyMoveQuality({
    playedUci,
    bestUci,
    topMovesList,
    myWinProbBefore,
    myWinProbAfter,
    prevMatDiffMover,
    nextMatDiffMover
  }) {
    if (typeof myWinProbBefore !== 'number' || typeof myWinProbAfter !== 'number') {
      return null;
    }

    const wpLoss = Math.max(0, myWinProbBefore - myWinProbAfter);
    const matDelta =
      typeof prevMatDiffMover === 'number' && typeof nextMatDiffMover === 'number'
        ? nextMatDiffMover - prevMatDiffMover
        : 0;

    const isBest = !!bestUci && playedUci === bestUci;
    const isTop3 = Array.isArray(topMovesList) && topMovesList.some((m) => m.move === playedUci);

    if (matDelta <= -90 && myWinProbAfter >= 0.56 && wpLoss <= 0.045 && (isBest || isTop3)) {
      return {
        symbol: '!!',
        label: 'Brilliant',
        bg: '#06b6d4',
        fg: '#042f2e',
        border: '#ecfeff'
      };
    }

    if (isBest && myWinProbBefore <= 0.54 && myWinProbAfter - myWinProbBefore >= 0.06) {
      return {
        symbol: '!',
        label: 'Great',
        bg: '#3b82f6',
        fg: '#ffffff',
        border: '#eff6ff'
      };
    }

    if (wpLoss >= 0.18) {
      return {
        symbol: '??',
        label: 'Blunder',
        bg: '#ef4444',
        fg: '#ffffff',
        border: '#fee2e2'
      };
    }

    if (wpLoss >= 0.09) {
      return {
        symbol: '?',
        label: 'Mistake',
        bg: '#f97316',
        fg: '#ffffff',
        border: '#ffedd5'
      };
    }

    if (wpLoss >= 0.045) {
      return {
        symbol: '?!',
        label: 'Inaccuracy',
        bg: '#eab308',
        fg: '#1e1b08',
        border: '#fef9c3'
      };
    }

    if (isBest) {
      return {
        symbol: '★',
        label: 'Best',
        bg: '#22c55e',
        fg: '#052e16',
        border: '#dcfce7'
      };
    }

    return {
      symbol: '✓',
      label: 'Good',
      bg: '#84cc16',
      fg: '#1a2e05',
      border: '#ecfccb'
    };
  }

  let sfWorker = null;
  let sfReady = false;
  let pendingResolver = null;
  let candidateMoves = [];

  function fetchText(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300 && res.responseText && res.responseText.length > 500) {
              resolve(res.responseText);
            } else {
              reject(new Error(`GM status ${res.status}`));
            }
          },
          onerror: () => reject(new Error(`GM network error: ${url}`))
        });
        return;
      }

      fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then((txt) => {
          if (!txt || txt.length < 500) throw new Error('Empty response');
          resolve(txt);
        })
        .catch(reject);
    });
  }

  function attachWorker(worker) {
    sfWorker = worker;
    sfWorker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '';
      handleUciLine(line);
    };
    sfWorker.onerror = (err) => {
      console.error('[Chesspro acel] Worker error:', err);
      state.thinking = false;
      state.isFastEvalRunning = false;
      state.moveBadgeEvaluating = false;
      setStatus('Error worker');
    };
    sfWorker.postMessage('uci');
    sfWorker.postMessage('isready');
  }

  async function initStockfish() {
    if (sfWorker) return;
    setStatus('Memuat engine...');

    for (const url of STOCKFISH_URLS) {
      try {
        const code = await fetchText(url);
        const blob = new Blob([code], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        attachWorker(new Worker(blobUrl));
        return;
      } catch (e) {
        console.warn('[Chesspro acel] Gagal memuat:', url, e);
      }
    }

    setStatus('Gagal memuat engine');
  }

  function computeTop3WithPercentages(rawList, fallbackMove) {
    const items = [];
    for (let idx = 1; idx <= 3; idx++) {
      const entry = rawList[idx];
      if (entry && entry.move) {
        items.push({
          rank: idx,
          move: entry.move,
          scoreStr: entry.scoreStr || state.evalText || '0.00',
          rawScore: typeof entry.rawScore === 'number' ? entry.rawScore : 0,
          isMate: !!entry.isMate,
          mateVal: entry.mateVal ?? null,
          pct: 0
        });
      }
    }

    if (!items.length && fallbackMove) {
      items.push({
        rank: 1,
        move: fallbackMove,
        scoreStr: state.evalText && state.evalText !== '-' ? state.evalText : '0.00',
        rawScore: 0,
        isMate: false,
        mateVal: null,
        pct: 100
      });
    }

    if (!items.length) return [];

    const weights = items.map((it, i) => {
      const clampedCp = Math.max(-1200, Math.min(1200, it.rawScore));
      const winProb = 1 / (1 + Math.exp(-0.00368208 * clampedCp));
      const rankDecay = Math.pow(0.72, i);
      return Math.max(0.02, winProb * 0.75 + rankDecay * 0.25);
    });

    const sumW = weights.reduce((acc, v) => acc + v, 0) || 1;
    let runningPct = 0;

    items.forEach((it, i) => {
      if (i === items.length - 1) {
        it.pct = Math.max(1, 100 - runningPct);
      } else {
        const p = Math.max(1, Math.round((weights[i] / sumW) * 100));
        it.pct = p;
        runningPct += p;
      }
    });

    for (let i = 1; i < items.length; i++) {
      if (items[i].pct > items[i - 1].pct) {
        items[i].pct = items[i - 1].pct;
      }
    }

    return items;
  }

  function handleUciLine(line) {
    if (line === 'readyok') {
      sfReady = true;
      setStatus('Siap');
      state.lastFen = '';
      tickBoard();
      return;
    }

    if (line.startsWith('info ')) {
      const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
      const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
      const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
      const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);

      if (pvMatch) {
        const idx = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
        if (idx >= 1 && idx <= 3) {
          let scoreStr = candidateMoves[idx]?.scoreStr || state.evalText || '-';
          let rawScore = candidateMoves[idx]?.rawScore ?? 0;
          let isMate = false;
          let mateVal = null;

          if (mateMatch) {
            mateVal = parseInt(mateMatch[1], 10);
            isMate = true;
            scoreStr = mateVal > 0 ? `+M${mateVal}` : `-M${Math.abs(mateVal)}`;
            rawScore = mateVal >= 0 ? 1200 : -1200;
          } else if (cpMatch) {
            const cpVal = parseInt(cpMatch[1], 10);
            const pawnVal = (cpVal / 100).toFixed(2);
            scoreStr = (cpVal > 0 ? '+' : '') + pawnVal;
            rawScore = cpVal;
          }

          candidateMoves[idx] = {
            move: pvMatch[1],
            scoreStr,
            rawScore,
            isMate,
            mateVal
          };
        }
      }
    }

    if (line.startsWith('bestmove ')) {
      const parts = line.split(/\s+/);
      const rawBest = (parts[1] || '').toLowerCase();
      const top3 = computeTop3WithPercentages(candidateMoves, rawBest);
      const bestCp = typeof top3[0]?.rawScore === 'number' ? top3[0].rawScore : 0;

      const wasFastEval = state.isFastEvalRunning;
      state.thinking = false;
      state.isFastEvalRunning = false;

      if (wasFastEval) {
        if (pendingResolver) {
          const r = pendingResolver;
          pendingResolver = null;
          r({ bestMove: rawBest, topMoves: top3, bestCp });
        }
        return;
      }

      state.topMoves = top3;

      const chosen =
        isLoseExecutionMode()
          ? pickLongLossMove(top3, rawBest)
          : pickMoveByEngineAndElo(rawBest, top3);

      const board = getBoardEl();
      const normalizedBest = normalizePromotionMove(chosen.move, board);

      state.bestMove = normalizedBest;
      state.lastRawScoreCp = bestCp;
      if (chosen.scoreStr) state.evalText = chosen.scoreStr;

      updateReadout();
      renderTop3Panel();
      renderBoardOverlays(top3, state.bestMove, true);

      if (pendingResolver) {
        const r = pendingResolver;
        pendingResolver = null;
        r({ bestMove: state.bestMove, topMoves: top3, bestCp });
      }
    }
  }

  function pickLongLossMove(top3, fallbackMove) {
    if (!top3 || !top3.length) {
      return { move: fallbackMove, scoreStr: state.evalText, pct: 100 };
    }

    const nonInstantMate = top3.filter((m) => !(m.isMate && m.mateVal < 0 && Math.abs(m.mateVal) <= 2));
    const pool = nonInstantMate.length ? nonInstantMate : top3;

    const scoredPool = pool.map((m) => {
      const cp = m.rawScore;
      let penalty = 0;

      if (m.isMate && m.mateVal < 0) {
        penalty = Math.abs(cp) + Math.abs(m.mateVal) * 25;
      } else if (cp > 100) {
        penalty = cp * 2.8;
      } else if (cp < -500) {
        penalty = Math.abs(cp + 500) * 0.65;
      } else {
        penalty = Math.abs(cp + 160) * 0.42;
      }

      penalty += Math.random() * 55;
      return { item: m, penalty };
    });

    scoredPool.sort((a, b) => a.penalty - b.penalty);
    return scoredPool[0].item;
  }

  function pickMoveByEngineAndElo(fallbackMove, top3) {
    if (!top3 || !top3.length) {
      return { move: fallbackMove, scoreStr: state.evalText, pct: 100 };
    }

    const elo = getCurrentElo();

    if (elo < 1500 && top3.length > 1) {
      const humanMistakeChance = Math.max(0.05, (1500 - elo) / 1000);
      if (Math.random() < humanMistakeChance) {
        const idx = Math.min(top3.length - 1, 1 + Math.floor(Math.random() * (top3.length - 1)));
        return top3[idx];
      }
    }

    if (state.engine === 'lc0' && top3.length > 1 && elo >= 1400 && elo <= 2800) {
      if (Math.random() < 0.28) return top3[1];
    }

    if (state.engine === 'komodo' && top3.length > 1 && elo < 2200) {
      if (Math.random() < 0.18) return top3[1];
    }

    return top3[0];
  }

  function applyEloAndEngineOptions() {
    if (!sfWorker || !sfReady) return;
    const effectiveElo = getCurrentElo();
    const uciElo = Math.max(1320, Math.min(3190, effectiveElo));
    const useLimitStrength = effectiveElo < 3300;

    sfWorker.postMessage(`setoption name UCI_LimitStrength value ${useLimitStrength}`);
    if (useLimitStrength) {
      sfWorker.postMessage(`setoption name UCI_Elo value ${uciElo}`);
    }

    sfWorker.postMessage('setoption name MultiPV value 3');
  }

  function analyzeFen(fen, opts = {}) {
    const fastEval = !!opts.fastEval;
    return new Promise((resolve) => {
      if (!sfWorker || !sfReady || !fen) {
        resolve({ bestMove: '', topMoves: [], bestCp: 0 });
        return;
      }
      if (state.thinking) {
        sfWorker.postMessage('stop');
      }
      candidateMoves = [];
      state.thinking = true;
      state.isFastEvalRunning = fastEval;
      state.thinkStartedAt = Date.now();
      pendingResolver = resolve;
      if (!fastEval) {
        setStatus(`Analisis (${state.engine.toUpperCase()})...`);
      }

      const guardTimer = setTimeout(() => {
        if (state.thinking && pendingResolver === resolve) {
          state.thinking = false;
          state.isFastEvalRunning = false;
          pendingResolver = null;
          setStatus('Siap');
          resolve({ bestMove: '', topMoves: [], bestCp: 0 });
        }
      }, 4500);

      const origResolve = resolve;
      pendingResolver = (res) => {
        clearTimeout(guardTimer);
        origResolve(res);
      };

      applyEloAndEngineOptions();
      sfWorker.postMessage('ucinewgame');
      sfWorker.postMessage(`position fen ${fen}`);

      if (fastEval) {
        sfWorker.postMessage('go depth 9 movetime 180');
      } else {
        const effectiveElo = getCurrentElo();
        const movetime =
          effectiveElo <= 1100 ? 120 :
          effectiveElo <= 1800 ? 300 :
          effectiveElo <= 2600 ? 650 : 1050;

        const depth =
          effectiveElo <= 900 ? 4 :
          effectiveElo <= 1400 ? 8 :
          effectiveElo <= 2000 ? 11 :
          effectiveElo <= 2800 ? 14 : 18;

        sfWorker.postMessage(`go depth ${depth} movetime ${movetime}`);
      }
    });
  }

  function shuffleCustomQueue() {
    state.customQueue = generateShuffledCustomQueue(state.customWins, state.customLosses);
    state.customIndex = 0;
    state.gameOverHandled = false;
    clearTimeout(state.autoTimer);
    state.lastFen = '';
    saveStateToStorage();
    syncModeUi();
    syncEloUi();
  }

  function advanceCustomAfterGameEnd() {
    if (state.mode !== 'custom' || state.gameOverHandled) return;
    state.gameOverHandled = true;
    clearTimeout(state.autoTimer);

    state.customIndex += 1;
    if (state.customIndex >= state.customQueue.length) {
      state.customQueue = generateShuffledCustomQueue(state.customWins, state.customLosses);
      state.customIndex = 0;
    }

    state.lastFen = '';
    saveStateToStorage();
    syncModeUi();
    syncEloUi();
  }

  function isVisibleElement(el) {
    if (!el || !(el instanceof Element)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity || '1') > 0.05;
  }

  function findNewGameButton() {
    const candidates = Array.from(document.querySelectorAll('button, [role="button"], a'));
    const scored = [];

    for (const el of candidates) {
      if (!isVisibleElement(el)) continue;
      if (el.closest('#chesspro-acel-root')) continue;

      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
      const title = (el.getAttribute('title') || '').trim().toLowerCase();
      const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase();
      const inGameOverModal = !!el.closest(
        '.game-over-modal-container, .board-modal-container, [class*="game-over-modal"], [class*="modal-dialog"]'
      );

      let score = 0;
      if (inGameOverModal && (text.includes('new ') || text.includes('play again') || text.includes('rematch') || aria.includes('new game'))) {
        score += 100;
      }
      if (/^new\s+\d+\s*(min|m|s|sec)?$/i.test(text) || text.includes('new game') || text.includes('play again') || text.includes('rematch') || text.includes('game baru')) {
        score += 70;
      }
      if (aria.includes('new game') || title.includes('new game') || cls.includes('new-game')) {
        score += 40;
      }

      if (score > 0) {
        scored.push({ el, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.el || null;
  }

  function triggerAutoNewGameIfNeeded() {
    if (!isAutoExecutionMode()) return false;

    const now = Date.now();
    if (now - state.lastNewGameClickAt < 1800) return true;

    const btn = findNewGameButton();
    if (!btn) return false;

    const rect = btn.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const topEl = document.elementFromPoint(cx, cy);

    let clickX = cx;
    const clickY = cy;
    if (topEl && topEl !== btn && !btn.contains(topEl) && !topEl.contains(btn)) {
      const leftX = rect.left + Math.min(24, rect.width * 0.22);
      const leftTopEl = document.elementFromPoint(leftX, cy);
      if (!leftTopEl || (leftTopEl !== btn && !btn.contains(leftTopEl) && !leftTopEl.contains(btn))) {
        setStatus('Terhalang popup');
        return true;
      }
      clickX = leftX;
    }

    state.lastNewGameClickAt = now;
    advanceCustomAfterGameEnd();
    setStatus('Auto New Game...');

    try {
      btn.click();
    } catch (_) {}
    dispatchPointerClick(clickX, clickY);

    setTimeout(() => {
      state.gameOverHandled = false;
      state.lastFen = '';
    }, 900);

    return true;
  }

  function isGameFinishedOnPage() {
    if (window.location.href !== state.lastGameUrl) {
      state.lastGameUrl = window.location.href;
      state.gameOverHandled = false;
      state.lastFen = '';
      state.prevMyFenForMove = '';
      state.prevMyBestMove = '';
      state.prevMyTopMoves = [];
      state.prevMyWinProb = null;
      state.prevMyMaterialDiff = null;
      state.lastPlayedMoveInfo = null;
      state.topMoves = [];
      state.bestMove = '';
      renderBoardOverlays([], '', true);
      return false;
    }

    const modal = document.querySelector(
      '.game-over-modal-container, .board-modal-container, [class*="game-over-modal"]'
    );
    if (modal && isVisibleElement(modal)) {
      return true;
    }

    return !!findNewGameButton();
  }

  function getBoardEl() {
    return (
      document.querySelector('wc-chess-board') ||
      document.querySelector('.board-layout-main chess-board') ||
      document.querySelector('chess-board')
    );
  }

  function getMyColor(board) {
    const isFlipped =
      !!(board && (board.classList.contains('flipped') || board.hasAttribute('flipped'))) ||
      !!document.querySelector('.board-flipped');
    return isFlipped ? 'b' : 'w';
  }

  function detectTurnFromMovesList() {
    const sanMoves = Array.from(document.querySelectorAll('.node[data-ply], [data-ply]'));
    if (sanMoves.length > 0) {
      return sanMoves.length % 2 === 0 ? 'w' : 'b';
    }
    return null;
  }

  function parsePieceAndSquare(el) {
    const cls = (typeof el.className === 'string' ? el.className : '') || '';
    const attrPiece = el.getAttribute('data-piece') || '';
    const attrSq = el.getAttribute('data-square') || '';

    let code = '';
    const pm = cls.match(/\b([wb][pnbrqk])\b/);
    if (pm) {
      code = pm[1];
    } else if (/^[wb][pnbrqk]$/i.test(attrPiece)) {
      code = attrPiece.toLowerCase();
    }

    let fileIdx = -1;
    let rankFromTop = -1;

    const sm = cls.match(/\bsquare-(\d)(\d)\b/);
    if (sm) {
      fileIdx = parseInt(sm[1], 10) - 1;
      rankFromTop = 8 - parseInt(sm[2], 10);
    } else if (/^[a-h][1-8]$/i.test(attrSq)) {
      fileIdx = 'abcdefgh'.indexOf(attrSq[0].toLowerCase());
      rankFromTop = 8 - parseInt(attrSq[1], 10);
    }

    if (!code || fileIdx < 0 || fileIdx > 7 || rankFromTop < 0 || rankFromTop > 7) {
      return null;
    }

    const fenChar = code[0] === 'w' ? code[1].toUpperCase() : code[1].toLowerCase();
    return { color: code[0], fenChar, fileIdx, rankFromTop };
  }

  function getPieceColorAtSquare(board, sq) {
    if (!board || !sq || sq.length < 2) return null;
    const fileNum = 'abcdefgh'.indexOf(sq[0]) + 1;
    const rankNum = parseInt(sq[1], 10);
    if (fileNum < 1 || rankNum < 1) return null;

    const byClass = board.querySelector(`.piece.square-${fileNum}${rankNum}`);
    if (byClass) {
      const m = (byClass.className || '').match(/\b([wb])[pnbrqk]\b/);
      if (m) return m[1];
      const dp = (byClass.getAttribute('data-piece') || '').match(/^([wb])[pnbrqk]$/i);
      if (dp) return dp[1].toLowerCase();
    }

    const byAttr = board.querySelector(`[data-square="${sq}"]`);
    if (byAttr) {
      const m = (byAttr.className || '').match(/\b([wb])[pnbrqk]\b/);
      if (m) return m[1];
      const dp = (byAttr.getAttribute('data-piece') || '').match(/^([wb])[pnbrqk]$/i);
      if (dp) return dp[1].toLowerCase();
    }

    return null;
  }

  function extractFenFromBoard(board) {
    if (!board) return { fen: '', turn: 'w', myColor: 'w' };
    const myColor = getMyColor(board);

    if (typeof board.game?.getFEN === 'function') {
      const f = board.game.getFEN();
      if (typeof f === 'string' && f.includes('/')) {
        const parts = f.trim().split(/\s+/);
        const turn = parts[1] === 'b' ? 'b' : 'w';
        return { fen: f, turn, myColor };
      }
    }

    const grid = Array.from({ length: 8 }, () => Array(8).fill(''));
    const pieces = board.querySelectorAll('.piece, [data-piece]');
    let pieceCount = 0;

    pieces.forEach((p) => {
      const parsed = parsePieceAndSquare(p);
      if (!parsed) return;
      if (!grid[parsed.rankFromTop][parsed.fileIdx]) {
        grid[parsed.rankFromTop][parsed.fileIdx] = parsed.fenChar;
        pieceCount++;
      }
    });

    if (pieceCount < 2) return { fen: '', turn: 'w', myColor };

    const rows = grid.map((row) => {
      let empty = 0;
      let out = '';
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += empty;
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += empty;
      return out;
    });

    const moveTurn = detectTurnFromMovesList();
    const turn = moveTurn || 'w';
    return { fen: `${rows.join('/')} ${turn} KQkq - 0 1`, turn, myColor };
  }

  function squareToCoords(board, sq) {
    const rect = board.getBoundingClientRect();
    const isFlipped =
      board.classList.contains('flipped') ||
      board.hasAttribute('flipped') ||
      !!document.querySelector('.board-flipped');

    let col = 'abcdefgh'.indexOf(sq[0]);
    let row = 8 - parseInt(sq[1], 10);

    if (isFlipped) {
      col = 7 - col;
      row = 7 - row;
    }

    const cellW = rect.width / 8;
    const cellH = rect.height / 8;
    return {
      x: rect.left + (col + 0.5) * cellW,
      y: rect.top + (row + 0.5) * cellH,
      col,
      row,
      cellW,
      cellH
    };
  }

  function clearBoardOverlays() {
    const oldOverlay = document.getElementById('chesspro-acel-overlay');
    if (oldOverlay) oldOverlay.remove();
    state.lastOverlaySignature = '';
  }

  function renderBoardOverlays(top3List, activeMove, forceRedraw = false) {
    const board = getBoardEl();
    if (!board) {
      clearBoardOverlays();
      return;
    }

    const rect = board.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) {
      clearBoardOverlays();
      return;
    }

    const hasArrows = Array.isArray(top3List) && top3List.length > 0;
    const hasBadge = !!(state.lastPlayedMoveInfo && state.lastPlayedMoveInfo.toSq);
    if (!hasArrows && !hasBadge) {
      clearBoardOverlays();
      return;
    }

    const isFlipped =
      board.classList.contains('flipped') ||
      board.hasAttribute('flipped') ||
      !!document.querySelector('.board-flipped');

    const sig = JSON.stringify({
      l: Math.round(rect.left),
      t: Math.round(rect.top),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      f: isFlipped ? 1 : 0,
      lose: isLoseExecutionMode() ? 1 : 0,
      act: activeMove || '',
      arrows: hasArrows ? top3List.map((m) => `${m.rank}:${m.move}`) : [],
      badge: hasBadge ? `${state.lastPlayedMoveInfo.toSq}:${state.lastPlayedMoveInfo.symbol}` : ''
    });

    const existingSvg = document.getElementById('chesspro-acel-overlay');
    if (!forceRedraw && existingSvg && existingSvg.isConnected && state.lastOverlaySignature === sig) {
      return;
    }

    if (existingSvg) existingSvg.remove();
    state.lastOverlaySignature = sig;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'chesspro-acel-overlay';
    svg.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 99990;
    `;

    if (hasArrows) {
      const isLoseMode = isLoseExecutionMode();
      const palette = isLoseMode
        ? {
            1: { stroke: '#ef4444', badgeFill: '#ef4444', textFill: '#ffffff', opacity: 0.92 },
            2: { stroke: '#f97316', badgeFill: '#f97316', textFill: '#ffffff', opacity: 0.84 },
            3: { stroke: '#fb923c', badgeFill: '#f97316', textFill: '#0f172a', opacity: 0.78 }
          }
        : {
            1: { stroke: '#65a30d', badgeFill: '#65a30d', textFill: '#ffffff', opacity: 0.92 },
            2: { stroke: '#84cc16', badgeFill: '#84cc16', textFill: '#ffffff', opacity: 0.84 },
            3: { stroke: '#a3e635', badgeFill: '#84cc16', textFill: '#0f172a', opacity: 0.78 }
          };

      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');

      [1, 2, 3].forEach((r) => {
        const p = palette[r];
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
        marker.setAttribute('id', `chesspro-arrow-head-${r}`);
        marker.setAttribute('markerWidth', '4.2');
        marker.setAttribute('markerHeight', '4.2');
        marker.setAttribute('refX', '2.1');
        marker.setAttribute('refY', '2.1');
        marker.setAttribute('orient', 'auto');

        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        poly.setAttribute('points', '0 0, 4.2 2.1, 0 4.2');
        poly.setAttribute('fill', p.stroke);

        marker.appendChild(poly);
        defs.appendChild(marker);
      });

      svg.appendChild(defs);

      const ordered = [...top3List].sort((a, b) => b.rank - a.rank);

      ordered.forEach((item) => {
        const mv = item.move || '';
        if (mv.length < 4) return;

        const fromSq = mv.slice(0, 2);
        const toSq = mv.slice(2, 4);
        if (!/^[a-h][1-8]$/.test(fromSq) || !/^[a-h][1-8]$/.test(toSq)) return;

        const c1 = squareToCoords(board, fromSq);
        const c2 = squareToCoords(board, toSq);
        const pal = palette[item.rank] || palette[1];
        const isSelected = activeMove && mv === activeMove;

        const dx = c2.x - c1.x;
        const dy = c2.y - c1.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;

        const shortenEnd = Math.min(len * 0.22, c1.cellW * 0.24);
        const x2 = c2.x - ux * shortenEnd;
        const y2 = c2.y - uy * shortenEnd;

        const strokeWidth = isSelected
          ? Math.max(5.5, c1.cellW * 0.14)
          : Math.max(4.5, c1.cellW * 0.11);

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', c1.x);
        line.setAttribute('y1', c1.y);
        line.setAttribute('x2', x2);
        line.setAttribute('y2', y2);
        line.setAttribute('stroke', pal.stroke);
        line.setAttribute('stroke-width', strokeWidth);
        line.setAttribute('stroke-opacity', isSelected ? '0.96' : String(pal.opacity));
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('marker-end', `url(#chesspro-arrow-head-${item.rank})`);
        svg.appendChild(line);

        const badgeT = len > c1.cellW * 1.4 ? 0.56 : 0.48;
        const bx = c1.x + (x2 - c1.x) * badgeT;
        const by = c1.y + (y2 - c1.y) * badgeT;
        const radius = Math.max(10, Math.min(15, c1.cellW * 0.18));

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', bx);
        circle.setAttribute('cy', by);
        circle.setAttribute('r', radius);
        circle.setAttribute('fill', pal.badgeFill);
        circle.setAttribute('stroke', '#1e293b');
        circle.setAttribute('stroke-width', isSelected ? '2.2' : '1.5');
        svg.appendChild(circle);

        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('x', bx);
        label.setAttribute('y', by);
        label.setAttribute('dy', '0.35em');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', pal.textFill);
        label.setAttribute('font-size', Math.max(10, Math.round(radius * 1.15)));
        label.setAttribute('font-weight', '800');
        label.setAttribute('font-family', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
        label.textContent = String(item.rank);
        svg.appendChild(label);
      });
    }

    if (hasBadge) {
      const bInfo = state.lastPlayedMoveInfo;
      const sqCoords = squareToCoords(board, bInfo.toSq);
      const topRightX = sqCoords.x + sqCoords.cellW * 0.34;
      const topRightY = sqCoords.y - sqCoords.cellH * 0.34;
      const r = Math.max(11, Math.min(16, sqCoords.cellW * 0.2));

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');

      const pill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      const symLen = (bInfo.symbol || '').length;
      const w = symLen > 1 ? Math.max(r * 2.1, r * 1.45 * symLen) : r * 2;
      const h = r * 1.85;
      pill.setAttribute('x', topRightX - w / 2);
      pill.setAttribute('y', topRightY - h / 2);
      pill.setAttribute('width', w);
      pill.setAttribute('height', h);
      pill.setAttribute('rx', h / 2);
      pill.setAttribute('ry', h / 2);
      pill.setAttribute('fill', bInfo.bg);
      pill.setAttribute('stroke', bInfo.border || '#ffffff');
      pill.setAttribute('stroke-width', '2');
      g.appendChild(pill);

      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', topRightX);
      txt.setAttribute('y', topRightY);
      txt.setAttribute('dy', '0.35em');
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', bInfo.fg);
      txt.setAttribute('font-size', Math.max(10, Math.round(r * 1.05)));
      txt.setAttribute('font-weight', '900');
      txt.setAttribute('font-family', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
      txt.textContent = bInfo.symbol;
      g.appendChild(txt);

      svg.appendChild(g);
    }

    document.body.appendChild(svg);
  }

  function dispatchPointerClick(x, y) {
    const opts = {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true
    };
    const target = document.elementFromPoint(x, y) || document.body;
    target.dispatchEvent(new PointerEvent('pointerdown', opts));
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    target.dispatchEvent(new PointerEvent('pointerup', opts));
    target.dispatchEvent(new MouseEvent('mouseup', opts));
    target.dispatchEvent(new MouseEvent('click', opts));
  }

  function resolvePromotionPopup(promoLetter, toSq, board, myColor) {
    const targetPiece = (promoLetter || 'q').toLowerCase();
    const codePrefix = `${myColor}${targetPiece}`;

    const selectors = [
      `.promotion-piece.${codePrefix}`,
      `.promotion-piece.${targetPiece}`,
      `[class*="promotion"] [data-piece="${codePrefix}"]`,
      `[class*="promotion"] [data-piece="${targetPiece}"]`,
      `[class*="promotion-window"] [class*="${codePrefix}"]`,
      `[class*="promotion"] .piece.${codePrefix}`,
      `[class*="promotion"] .piece`
    ];

    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && isVisibleElement(el)) {
        const r = el.getBoundingClientRect();
        dispatchPointerClick(r.left + r.width * 0.5, r.top + r.height * 0.5);
        try {
          el.click();
        } catch (_) {}
        return true;
      }
    }

    if (board && toSq && toSq.length >= 2) {
      const c2 = squareToCoords(board, toSq);
      dispatchPointerClick(c2.x, c2.y);
      setTimeout(() => {
        dispatchPointerClick(c2.x, c2.y + c2.cellH * 0.85);
      }, 30);
      return true;
    }

    return false;
  }

  function executeAutoMove(uciMove, expectedFen, myColor) {
    if (!uciMove || uciMove.length < 4) return;
    const board = getBoardEl();
    if (!board) return;

    const posInfo = extractFenFromBoard(board);
    if (posInfo.turn !== myColor) {
      setStatus('Giliran lawan');
      return;
    }

    const finalMove = normalizePromotionMove(uciMove, board);
    const fromSq = finalMove.slice(0, 2);
    const toSq = finalMove.slice(2, 4);
    const pieceColor = getPieceColorAtSquare(board, fromSq);

    if (pieceColor && pieceColor !== myColor) {
      setStatus('Bukan bidak sendiri');
      state.lastFen = '';
      return;
    }

    const c1 = squareToCoords(board, fromSq);
    const c2 = squareToCoords(board, toSq);

    dispatchPointerClick(c1.x, c1.y);
    setTimeout(() => {
      dispatchPointerClick(c2.x, c2.y);
      if (finalMove.length === 5) {
        const promoLetter = finalMove[4];
        setTimeout(() => {
          resolvePromotionPopup(promoLetter, toSq, board, myColor);
        }, 45);
        setTimeout(() => {
          resolvePromotionPopup(promoLetter, toSq, board, myColor);
        }, 120);
      }

      setTimeout(() => {
        const afterInfo = extractFenFromBoard(board);
        if (afterInfo.fen && afterInfo.fen === expectedFen && isAutoExecutionMode() && afterInfo.turn === myColor) {
          state.lastFen = '';
        }
      }, 320);
    }, 65);
  }

  async function evaluateMyPlayedMoveForBoardBadge(newFen, newTurn, myColor) {
    if (!state.prevMyFenForMove || state.moveBadgeEvaluating) return false;
    const playedMoveObj = detectPlayedUciMove(state.prevMyFenForMove, newFen, myColor);
    if (!playedMoveObj || !playedMoveObj.toSq) {
      return false;
    }

    state.moveBadgeEvaluating = true;
    state.lastPlayedMoveInfo = {
      toSq: playedMoveObj.toSq,
      symbol: '…',
      label: '...',
      bg: '#475569',
      fg: '#f8fafc',
      border: '#cbd5e1'
    };
    renderBoardOverlays(state.topMoves, state.bestMove);

    try {
      const evalRes = await analyzeFen(newFen, { fastEval: true });
      const rawAfterCp = typeof evalRes.bestCp === 'number' ? evalRes.bestCp : 0;
      const myCpAfter = newTurn === myColor ? rawAfterCp : -rawAfterCp;
      const myWinProbAfter = cpToWinProb(myCpAfter);

      const newPlacement = newFen.trim().split(/\s+/)[0];
      const nextMatDiffMover = getMaterialBalanceForColor(newPlacement, myColor);

      const badge = classifyMoveQuality({
        playedUci: playedMoveObj.uci,
        bestUci: state.prevMyBestMove,
        topMovesList: state.prevMyTopMoves,
        myWinProbBefore: state.prevMyWinProb,
        myWinProbAfter,
        prevMatDiffMover: state.prevMyMaterialDiff,
        nextMatDiffMover
      });

      if (badge) {
        state.lastPlayedMoveInfo = {
          toSq: playedMoveObj.toSq,
          symbol: badge.symbol,
          label: badge.label,
          bg: badge.bg,
          fg: badge.fg,
          border: badge.border
        };
      }
      renderBoardOverlays(state.topMoves, state.bestMove);
      return true;
    } finally {
      state.prevMyFenForMove = '';
      state.prevMyBestMove = '';
      state.prevMyTopMoves = [];
      state.prevMyWinProb = null;
      state.prevMyMaterialDiff = null;
      state.moveBadgeEvaluating = false;
    }
  }

  async function tickBoard() {
    renderBoardOverlays(state.topMoves, state.bestMove);

    if (isGameFinishedOnPage()) {
      clearTimeout(state.autoTimer);
      if (triggerAutoNewGameIfNeeded()) {
        return;
      }
      advanceCustomAfterGameEnd();
      return;
    }

    if (!sfReady) return;
    const board = getBoardEl();
    if (!board) return;

    if (state.thinking && Date.now() - state.thinkStartedAt > 5000) {
      state.thinking = false;
      state.isFastEvalRunning = false;
    }

    const posInfo = extractFenFromBoard(board);
    const { fen, turn, myColor } = posInfo;
    if (!fen || state.thinking || state.moveBadgeEvaluating) return;

    if (state.prevMyFenForMove && state.prevMyFenForMove !== fen) {
      const evaluatedMine = await evaluateMyPlayedMoveForBoardBadge(fen, turn, myColor);
      if (!evaluatedMine && turn === myColor) {
        state.prevMyFenForMove = '';
      }
    }

    const autoExec = isAutoExecutionMode();
    if (autoExec && turn !== myColor) {
      clearTimeout(state.autoTimer);
      setStatus('Giliran lawan');
      return;
    }

    if (fen === state.lastFen) return;

    state.lastFen = fen;
    const result = await analyzeFen(fen);
    const move = normalizePromotionMove(result.bestMove, board);

    if (turn === myColor) {
      const currentPlacement = fen.trim().split(/\s+/)[0];
      const rawBeforeCp = typeof result.bestCp === 'number' ? result.bestCp : 0;
      state.prevMyFenForMove = fen;
      state.prevMyBestMove = move;
      state.prevMyTopMoves = Array.isArray(result.topMoves) ? result.topMoves : [];
      state.prevMyWinProb = cpToWinProb(rawBeforeCp);
      state.prevMyMaterialDiff = getMaterialBalanceForColor(currentPlacement, myColor);
    }

    if (autoExec && move) {
      clearTimeout(state.autoTimer);
      const rolledSec = rollRandomDelaySec();
      state.lastRandomDelaySec = rolledSec;
      saveStateToStorage();
      syncPaceInfoUi();
      const tag = isLoseExecutionMode() ? 'Lose' : 'Auto';
      setStatus(`Tunggu ${rolledSec.toFixed(1)}s (${PACE_PRESETS[state.pace].label})...`);

      state.autoTimer = setTimeout(() => {
        if (isGameFinishedOnPage()) {
          triggerAutoNewGameIfNeeded();
          return;
        }
        const latest = extractFenFromBoard(board);
        if (isAutoExecutionMode() && latest.fen === fen && latest.turn === myColor) {
          setStatus(`${tag} (${rolledSec.toFixed(1)}s): ${move}`);
          executeAutoMove(move, fen, myColor);
        }
      }, rolledSec * 1000);
    } else if (move) {
      setStatus(`Saran: ${move}`);
    }
  }

  let syncEngineUi = () => {};
  let syncModeUi = () => {};
  let syncEloUi = () => {};

  function buildModMenu() {
    const host = document.createElement('div');
    host.id = 'chesspro-acel-root';

    const posStyle = state.panelPos
      ? `top:${state.panelPos.top}px;left:${state.panelPos.left}px;right:auto;`
      : 'top:72px;right:14px;';

    host.style.cssText = `
      position: fixed;
      ${posStyle}
      width: 288px;
      max-width: calc(100vw - 28px);
      background: rgba(15, 23, 42, 0.96);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 14px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      z-index: 99999;
      backdrop-filter: blur(10px);
      user-select: none;
      touch-action: none;
    `;

    host.innerHTML = `
      <div id="cp-header" style="
        display:flex;align-items:center;justify-content:space-between;
        padding:10px 12px;background:linear-gradient(90deg,#16a34a,#0d9488);
        border-radius:13px 13px 0 0;cursor:move;font-weight:700;letter-spacing:0.2px;
      ">
        <span>Chesspro Made by acel</span>
        <button id="cp-min-btn" type="button" style="
          background:rgba(0,0,0,0.28);color:#fff;border:none;border-radius:6px;
          padding:2px 8px;cursor:pointer;font-weight:700;
        ">${state.minimized ? '+' : '_'}</button>
      </div>

      <div id="cp-body" style="padding:11px;display:${state.minimized ? 'none' : 'flex'};flex-direction:column;gap:9px;">
        <div>
          <div style="color:#94a3b8;font-size:11px;margin-bottom:4px;">Engine</div>
          <div id="cp-engines" style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px;">
            <button data-eng="stockfish" class="cp-eng-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #22c55e;background:#22c55e;color:#052e16;font-weight:700;cursor:pointer;">Stockfish</button>
            <button data-eng="lc0" class="cp-eng-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Lc0</button>
            <button data-eng="komodo" class="cp-eng-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Komodo</button>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
            <span id="cp-elo-label" style="color:#94a3b8;font-size:11px;">Stockfish Elo</span>
            <span id="cp-elo-val" style="font-weight:700;color:#4ade80;font-size:13px;">1600</span>
          </div>
          <input id="cp-elo-slider" type="range" min="800" max="4000" step="25" value="1600"
            style="width:100%;accent-color:#22c55e;cursor:pointer;height:20px;touch-action:pan-x;">
        </div>

        <div>
          <div style="color:#94a3b8;font-size:11px;margin-bottom:4px;">Pilih Mode</div>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:5px;">
            <button data-mode="saran" class="cp-mode-btn" type="button" style="padding:6px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Saran</button>
            <button data-mode="autoplay" class="cp-mode-btn" type="button" style="padding:6px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Auto Play</button>
            <button data-mode="autolose" class="cp-mode-btn" type="button" style="padding:6px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Auto Lose</button>
            <button data-mode="custom" class="cp-mode-btn" type="button" style="padding:6px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Custom</button>
          </div>

          <div id="cp-custom-box" style="
            display:none;margin-top:6px;padding:7px 8px;border-radius:8px;
            background:#0b1120;border:1px solid #1e293b;
          ">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;">
              <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:#4ade80;font-weight:700;">
                W
                <input id="cp-custom-w" type="number" min="0" max="20" value="${state.customWins}" style="
                  width:42px;padding:3px 4px;border-radius:6px;border:1px solid #334155;
                  background:#111827;color:#fff;font-size:11px;font-weight:700;text-align:center;
                ">
              </label>
              <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:#f87171;font-weight:700;">
                L
                <input id="cp-custom-l" type="number" min="0" max="20" value="${state.customLosses}" style="
                  width:42px;padding:3px 4px;border-radius:6px;border:1px solid #334155;
                  background:#111827;color:#fff;font-size:11px;font-weight:700;text-align:center;
                ">
              </label>
              <button id="cp-custom-shuffle" type="button" style="
                padding:4px 8px;border-radius:6px;border:1px solid #334155;
                background:#1e293b;color:#f8fafc;font-size:10px;font-weight:700;cursor:pointer;
              ">Acak</button>
            </div>
            <div id="cp-custom-info" style="margin-top:5px;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between;">
              <span id="cp-custom-seq"></span>
              <span id="cp-custom-now"></span>
            </div>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="color:#94a3b8;font-size:11px;">Kecepatan (Random)</span>
            <span id="cp-pace-range" style="font-weight:700;color:#38bdf8;font-size:10px;">1.5s - 4.0s random</span>
          </div>
          <div id="cp-paces" style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px;">
            <button data-pace="bullet" class="cp-pace-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Bullet</button>
            <button data-pace="blitz" class="cp-pace-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #38bdf8;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">Blitz</button>
            <button data-pace="rapid" class="cp-pace-btn" type="button" style="padding:6px 4px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:600;cursor:pointer;">Rapid</button>
          </div>
          <div id="cp-pace-last" style="margin-top:3px;font-size:10px;color:#94a3b8;text-align:right;">
            Last delay: ${state.lastRandomDelaySec.toFixed(1)}s
          </div>
        </div>

        <div style="background:#0b1120;border:1px solid #1e293b;border-radius:9px;padding:7px 8px;">
          <div id="cp-top3-title" style="font-size:10px;color:#94a3b8;font-weight:700;margin-bottom:5px;">TOP 3 REKOMENDASI</div>
          <div id="cp-top3-list" style="display:flex;flex-direction:column;gap:4px;">
            <div style="color:#64748b;font-size:11px;text-align:center;padding:5px 0;">Menunggu posisi papan...</div>
          </div>
        </div>

        <div style="
          background:#0b1120;border:1px solid #1e293b;border-radius:9px;
          padding:7px 9px;display:flex;justify-content:space-between;align-items:center;
        ">
          <div>
            <div style="font-size:10px;color:#64748b;">BEST MOVE</div>
            <div id="cp-best-move" style="font-size:13px;font-weight:800;color:#4ade80;">-</div>
          </div>
          <div style="text-align:center;">
            <div style="font-size:10px;color:#64748b;">EVAL</div>
            <div id="cp-eval" style="font-size:12px;font-weight:700;color:#e2e8f0;">-</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:10px;color:#64748b;">STATUS</div>
            <div id="cp-status" style="font-size:11px;color:#cbd5e1;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Memuat...</div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(host);

    const header = host.querySelector('#cp-header');
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    header.addEventListener('pointerdown', (e) => {
      if (e.target && e.target.id === 'cp-min-btn') return;
      dragging = true;
      const rect = host.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      host.style.right = 'auto';
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.top}px`;
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const maxX = window.innerWidth - host.offsetWidth - 8;
      const maxY = window.innerHeight - host.offsetHeight - 8;
      const nextX = Math.max(8, Math.min(maxX, e.clientX - offsetX));
      const nextY = Math.max(8, Math.min(maxY, e.clientY - offsetY));
      host.style.left = `${nextX}px`;
      host.style.top = `${nextY}px`;
    });

    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      const rect = host.getBoundingClientRect();
      state.panelPos = { left: Math.round(rect.left), top: Math.round(rect.top) };
      saveStateToStorage();
    });

    const minBtn = host.querySelector('#cp-min-btn');
    const bodyEl = host.querySelector('#cp-body');
    minBtn.addEventListener('click', () => {
      state.minimized = !state.minimized;
      bodyEl.style.display = state.minimized ? 'none' : 'flex';
      minBtn.textContent = state.minimized ? '+' : '_';
      saveStateToStorage();
    });

    const engBtns = host.querySelectorAll('.cp-eng-btn');
    const eloSlider = host.querySelector('#cp-elo-slider');
    const eloVal = host.querySelector('#cp-elo-val');
    const eloLabel = host.querySelector('#cp-elo-label');
    const engineNames = { stockfish: 'Stockfish', lc0: 'Lc0', komodo: 'Komodo' };

    syncEngineUi = function () {
      engBtns.forEach((b) => {
        const active = b.getAttribute('data-eng') === state.engine;
        b.style.border = active ? '1px solid #22c55e' : '1px solid #334155';
        b.style.background = active ? '#22c55e' : '#1e293b';
        b.style.color = active ? '#052e16' : '#e2e8f0';
        b.style.fontWeight = active ? '700' : '600';
      });
    };

    syncEloUi = function () {
      const isLose = isLoseExecutionMode();
      const minElo = isLose ? 400 : 800;
      const maxElo = isLose ? 800 : 4000;

      eloSlider.min = String(minElo);
      eloSlider.max = String(maxElo);
      eloSlider.step = '25';

      const safeCurrent = safeInt(getCurrentElo(), isLose ? 800 : 1600, minElo, maxElo);
      eloLabel.textContent = isLose
        ? `${engineNames[state.engine]} Lose Elo`
        : `${engineNames[state.engine]} Elo`;
      eloSlider.value = String(safeCurrent);
      eloVal.textContent = String(safeCurrent);
    };

    engBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.engine = btn.getAttribute('data-eng');
        saveStateToStorage();
        syncEngineUi();
        syncEloUi();
        state.lastFen = '';
        tickBoard();
      });
    });

    let eloDebounce = null;
    eloSlider.addEventListener('input', () => {
      const parsed = safeInt(eloSlider.value, isLoseExecutionMode() ? 800 : 1600);
      setCurrentElo(parsed);
      const current = getCurrentElo();
      eloSlider.value = String(current);
      eloVal.textContent = String(current);
      applyEloAndEngineOptions();
      clearTimeout(eloDebounce);
      eloDebounce = setTimeout(() => {
        state.lastFen = '';
        tickBoard();
      }, 180);
    });

    const modeBtns = host.querySelectorAll('.cp-mode-btn');
    const customBox = host.querySelector('#cp-custom-box');
    const customWInput = host.querySelector('#cp-custom-w');
    const customLInput = host.querySelector('#cp-custom-l');
    const customShuffleBtn = host.querySelector('#cp-custom-shuffle');
    const top3Title = host.querySelector('#cp-top3-title');

    const modeStyleMap = {
      saran:    { border: '#38bdf8', bg: '#0284c7', fg: '#ffffff' },
      autoplay: { border: '#f59e0b', bg: '#d97706', fg: '#ffffff' },
      autolose: { border: '#ef4444', bg: '#dc2626', fg: '#ffffff' },
      custom:   { border: '#a855f7', bg: '#7e22ce', fg: '#ffffff' }
    };

    function syncCustomBox() {
      const isCustom = state.mode === 'custom';
      customBox.style.display = isCustom ? 'block' : 'none';
      if (!isCustom) return;

      customWInput.value = String(state.customWins);
      customLInput.value = String(state.customLosses);

      const seqEl = document.getElementById('cp-custom-seq');
      const nowEl = document.getElementById('cp-custom-now');

      if (seqEl) {
        seqEl.innerHTML = state.customQueue
          .map((m, idx) => {
            const ch = m === 'autolose' ? 'L' : 'W';
            const col = m === 'autolose' ? '#f87171' : '#4ade80';
            const mark = idx === state.customIndex ? `[${ch}]` : ch;
            return `<span style="color:${col};font-weight:${idx === state.customIndex ? '800' : '600'};">${mark}</span>`;
          })
          .join(' ');
      }

      if (nowEl) {
        const active = getActiveActionMode();
        nowEl.textContent = `${state.customIndex + 1}/${state.customQueue.length} (${active === 'autolose' ? 'Lose' : 'Win'})`;
      }
    }

    syncModeUi = function () {
      modeBtns.forEach((b) => {
        const m = b.getAttribute('data-mode');
        const active = m === state.mode;
        const st = modeStyleMap[m] || modeStyleMap.saran;
        b.style.border = active ? `1px solid ${st.border}` : '1px solid #334155';
        b.style.background = active ? st.bg : '#1e293b';
        b.style.color = active ? st.fg : '#e2e8f0';
        b.style.fontWeight = active ? '700' : '600';
      });

      if (top3Title) {
        top3Title.textContent = isLoseExecutionMode() ? 'TOP 3 (LONG LOSE)' : 'TOP 3 REKOMENDASI';
      }

      if (!isAutoExecutionMode()) clearTimeout(state.autoTimer);
      syncCustomBox();
      syncEloUi();
      renderBoardOverlays(state.topMoves, state.bestMove, true);
    };

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.getAttribute('data-mode') || 'saran';
        if (state.mode === 'custom' && !state.customQueue.length) {
          state.customQueue = generateShuffledCustomQueue(state.customWins, state.customLosses);
          state.customIndex = 0;
        }
        saveStateToStorage();
        syncModeUi();
        state.lastFen = '';
        tickBoard();
      });
    });

    function onCustomWLChange() {
      let w = safeInt(customWInput.value, 0, 0, 20);
      let l = safeInt(customLInput.value, 0, 0, 20);
      if (w === 0 && l === 0) w = 1;
      state.customWins = w;
      state.customLosses = l;
      state.customQueue = generateShuffledCustomQueue(w, l);
      state.customIndex = 0;
      state.gameOverHandled = false;
      clearTimeout(state.autoTimer);
      state.lastFen = '';
      saveStateToStorage();
      syncModeUi();
      syncEloUi();
    }

    customWInput.addEventListener('change', onCustomWLChange);
    customLInput.addEventListener('change', onCustomWLChange);
    customShuffleBtn.addEventListener('click', () => {
      shuffleCustomQueue();
      setStatus(`Acak ulang ${state.customWins}W / ${state.customLosses}L`);
    });

    const paceBtns = host.querySelectorAll('.cp-pace-btn');
    function syncPaceUi() {
      const preset = PACE_PRESETS[state.pace] || PACE_PRESETS.blitz;
      const rangeEl = document.getElementById('cp-pace-range');
      if (rangeEl) rangeEl.textContent = preset.hint;

      paceBtns.forEach((b) => {
        const active = b.getAttribute('data-pace') === state.pace;
        b.style.border = active ? '1px solid #38bdf8' : '1px solid #334155';
        b.style.background = active ? '#0284c7' : '#1e293b';
        b.style.color = active ? '#fff' : '#e2e8f0';
        b.style.fontWeight = active ? '700' : '600';
      });
      syncPaceInfoUi();
    }

    paceBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.pace = btn.getAttribute('data-pace') || 'blitz';
        saveStateToStorage();
        syncPaceUi();
      });
    });

    syncEngineUi();
    syncModeUi();
    syncEloUi();
    syncPaceUi();
  }

  function syncPaceInfoUi() {
    const el = document.getElementById('cp-pace-last');
    if (el) {
      const delayVal = Number.isFinite(Number(state.lastRandomDelaySec))
        ? Number(state.lastRandomDelaySec)
        : 2.0;
      el.textContent = `Last delay: ${delayVal.toFixed(1)}s`;
    }
  }

  function renderTop3Panel() {
    const listEl = document.getElementById('cp-top3-list');
    if (!listEl) return;

    if (!state.topMoves.length) {
      listEl.innerHTML = `<div style="color:#64748b;font-size:11px;text-align:center;padding:5px 0;">Belum ada rekomendasi</div>`;
      return;
    }

    const isLose = isLoseExecutionMode();
    const badgeColors = isLose
      ? {
          1: { bg: '#ef4444', fg: '#ffffff' },
          2: { bg: '#f97316', fg: '#ffffff' },
          3: { bg: '#fb923c', fg: '#0f172a' }
        }
      : {
          1: { bg: '#65a30d', fg: '#ffffff' },
          2: { bg: '#84cc16', fg: '#ffffff' },
          3: { bg: '#a3e635', fg: '#0f172a' }
        };

    listEl.innerHTML = state.topMoves
      .map((item) => {
        const isBest = item.move === state.bestMove;
        const bc = badgeColors[item.rank] || badgeColors[1];
        const activeBorder = isLose ? '#ef4444' : '#84cc16';
        const activeBg = isLose ? 'rgba(239,68,68,0.16)' : 'rgba(132,204,22,0.16)';
        const pctColor = isLose ? '#fca5a5' : '#a3e635';

        return `
          <div data-pick-move="${item.move}" class="cp-top-row" style="
            display:flex;align-items:center;justify-content:space-between;gap:6px;
            padding:5px 7px;border-radius:7px;cursor:pointer;
            background:${isBest ? activeBg : '#111827'};
            border:1px solid ${isBest ? activeBorder : '#1e293b'};
          ">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span style="
                width:18px;height:18px;border-radius:999px;flex-shrink:0;
                display:inline-flex;align-items:center;justify-content:center;
                background:${bc.bg};color:${bc.fg};font-weight:800;font-size:11px;
              ">${item.rank}</span>
              <span style="
                padding:1px 5px;border-radius:5px;font-size:10px;font-weight:700;
                background:#1e293b;color:#cbd5e1;
              ">${item.scoreStr}</span>
              <span style="
                font-weight:800;color:#f8fafc;font-size:12px;
                white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
              ">${item.move}</span>
            </div>
            <span style="
              font-weight:800;font-size:11px;color:${pctColor};flex-shrink:0;
            ">${item.pct}%</span>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.cp-top-row').forEach((row) => {
      row.addEventListener('click', () => {
        const picked = row.getAttribute('data-pick-move');
        if (!picked) return;
        const found = state.topMoves.find((m) => m.move === picked);
        state.bestMove = picked;
        if (found && found.scoreStr) state.evalText = found.scoreStr;
        updateReadout();
        renderTop3Panel();
        renderBoardOverlays(state.topMoves, state.bestMove, true);
        setStatus(`Dipilih: ${picked}`);
      });
    });
  }

  function setStatus(text) {
    const el = document.getElementById('cp-status');
    if (el) el.textContent = text;
  }

  function updateReadout() {
    const moveEl = document.getElementById('cp-best-move');
    const evalEl = document.getElementById('cp-eval');
    if (moveEl) moveEl.textContent = state.bestMove || '-';
    if (evalEl) evalEl.textContent = state.evalText || '-';
  }

  window.addEventListener('scroll', () => renderBoardOverlays(state.topMoves, state.bestMove), { passive: true });
  window.addEventListener('resize', () => renderBoardOverlays(state.topMoves, state.bestMove));

  buildModMenu();
  initStockfish();
  setInterval(tickBoard, 500);
})();