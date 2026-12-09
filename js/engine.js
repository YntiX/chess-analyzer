// ChessPulse — Dual Chess Engine (Stockfish 19 WASM UCI Worker + Built-in JS Fallback) & Move Classifier
window.CP = window.CP || {};

(function (CP) {
  'use strict';

  const PIECE_VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

  const PST_P = [
    0,  0,  0,  0,  0,  0,  0,  0,
   50, 50, 50, 50, 50, 50, 50, 50,
   10, 10, 20, 30, 30, 20, 10, 10,
    5,  5, 10, 27, 27, 10,  5,  5,
    0,  0,  0, 24, 24,  0,  0,  0,
    5, -5,-10,  0,  0,-10, -5,  5,
    5, 10, 10,-20,-20, 10, 10,  5,
    0,  0,  0,  0,  0,  0,  0,  0
  ];
  const PST_N = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50
  ];
  const PST_B = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20
  ];
  const PST_R = [
    0,  0,  0,  0,  0,  0,  0,  0,
    5, 10, 10, 10, 10, 10, 10,  5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
    0,  0,  0,  5,  5,  0,  0,  0
  ];
  const PST_Q = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20
  ];
  const PST_K_MG = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20
  ];
  const PST_K_EG = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50
  ];

  // -------------------------------------------------------------------------
  // A. STOCKFISH 19 WASM WORKER ADAPTER (UCI + MultiPV=2)
  // -------------------------------------------------------------------------
  const sf = {
    worker: null,
    ready: false,
    failed: false,
    loading: false,
    source: '',
    pendingResolve: null,
    pv1: null,
    pv2: null
  };

  function spawnWorkerFromUrl(url, timeoutMs = 4500) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let w;
      try {
        w = new Worker(url);
      } catch (err) {
        return reject(err);
      }
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { w.terminate(); } catch (_) {}
          reject(new Error('Stockfish init timeout'));
        }
      }, timeoutMs);

      w.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { w.terminate(); } catch (_) {}
          reject(new Error('Worker load error'));
        }
      };

      w.onmessage = ev => {
        const line = typeof ev.data === 'string' ? ev.data : '';
        if (!settled && line.includes('uciok')) {
          settled = true;
          clearTimeout(timer);
          resolve(w);
        }
      };

      w.postMessage('uci');
    });
  }

  async function initStockfish() {
    if (sf.ready && sf.worker) return true;
    if (sf.loading) return false;
    sf.loading = true;
    sf.failed = false;

    const localCandidates = [
      './engine/stockfish-19-lite-single.js',
      './engine/stockfish.js'
    ];

    for (const url of localCandidates) {
      try {
        const res = await fetch(url, { method: 'HEAD' });
        if (!res.ok) continue;
        const w = await spawnWorkerFromUrl(url, 6000);
        setupStockfishWorker(w, 'local');
        sf.loading = false;
        return true;
      } catch (_) {}
    }

    // Fallback: try jsDelivr Blob shim for Stockfish 19 lite-single
    try {
      const jsUrl = 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single.js';
      const wasmUrl = 'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single.wasm';
      const codeRes = await fetch(jsUrl);
      if (codeRes.ok) {
        const src = await codeRes.text();
        const patched = `self.Module = { locateFile: function(p) { return p.endsWith('.wasm') ? '${wasmUrl}' : p; } };\n` + src;
        const blobUrl = URL.createObjectURL(new Blob([patched], { type: 'application/javascript' }));
        const w = await spawnWorkerFromUrl(blobUrl, 8000);
        setupStockfishWorker(w, 'cdn');
        sf.loading = false;
        return true;
      }
    } catch (_) {}

    sf.loading = false;
    sf.failed = true;
    sf.ready = false;
    return false;
  }

  function setupStockfishWorker(worker, source) {
    sf.worker = worker;
    sf.ready = true;
    sf.source = source;
    worker.postMessage('setoption name MultiPV value 2');
    worker.postMessage('isready');

    worker.onmessage = ev => {
      const line = typeof ev.data === 'string' ? ev.data : '';
      if (!sf.pendingResolve) return;

      if (line.startsWith('info ') && line.includes(' pv ') && line.includes(' score ')) {
        const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
        const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
        const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
        const pvMatch = line.match(/\bpv\s+(.+)$/);
        if (scoreMatch && pvMatch) {
          const kind = scoreMatch[1];
          const val = parseInt(scoreMatch[2], 10);
          const uciMoves = pvMatch[1].trim().split(/\s+/).slice(0, 4);
          const entry = { kind, val, uciMoves };
          if (mpv === 1) sf.pv1 = entry;
          else if (mpv === 2) sf.pv2 = entry;
        }
      } else if (line.startsWith('bestmove ')) {
        const resolve = sf.pendingResolve;
        sf.pendingResolve = null;
        const bestUci = line.split(/\s+/)[1] || '';
        resolve({ pv1: sf.pv1, pv2: sf.pv2, bestUci });
      }
    };
  }

  function stopStockfish() {
    if (sf.worker && sf.pendingResolve) {
      sf.worker.postMessage('stop');
    }
  }

  function uciScoreToWhiteCp(entry, turn) {
    if (!entry) return 0;
    const sign = turn === 'w' ? 1 : -1;
    if (entry.kind === 'mate') {
      const m = entry.val;
      const absScore = 50000 - Math.min(200, Math.abs(m) * 2);
      return sign * (m > 0 ? absScore : -absScore);
    }
    return sign * entry.val;
  }

  async function analyzeWithStockfish(state, depth) {
    const R = CP.rules;
    const legal = R.generateLegalMoves(state);
    const sign = state.turn === 'w' ? 1 : -1;
    if (legal.length === 0) {
      const mate = R.inCheck(state.board, state.turn);
      const scoreWhite = mate ? -sign * 50000 : 0;
      return { scoreWhite, bestMove: null, bestSan: '', secondScoreWhite: scoreWhite, pv: [] };
    }

    const fen = R.stateToFEN(state);
    sf.pv1 = null;
    sf.pv2 = null;

    const raw = await new Promise(resolve => {
      sf.pendingResolve = resolve;
      sf.worker.postMessage('position fen ' + fen);
      sf.worker.postMessage('go depth ' + depth);
    });

    const scoreWhite = uciScoreToWhiteCp(raw.pv1, state.turn);
    const secondScoreWhite = raw.pv2 ? uciScoreToWhiteCp(raw.pv2, state.turn) : scoreWhite;

    const uciList = (raw.pv1 && raw.pv1.uciMoves && raw.pv1.uciMoves.length)
      ? raw.pv1.uciMoves
      : (raw.bestUci && raw.bestUci !== '(none)' ? [raw.bestUci] : []);

    const pvSan = [];
    let curState = state;
    let firstMoveObj = null;

    for (let i = 0; i < Math.min(uciList.length, 3); i++) {
      const mv = R.uciToMove(curState, uciList[i]);
      if (!mv) break;
      if (i === 0) firstMoveObj = mv;
      pvSan.push(R.moveToSAN(curState, mv));
      curState = R.applyMove(curState, mv);
    }

    return {
      scoreWhite,
      secondScoreWhite,
      bestMove: firstMoveObj,
      bestSan: pvSan[0] || '',
      pv: pvSan
    };
  }

  // -------------------------------------------------------------------------
  // B. BUILT-IN JAVASCRIPT FALLBACK ENGINE (Negamax + Alpha-Beta + Quiescence)
  // -------------------------------------------------------------------------
  function evaluateBoard(state) {
    const R = CP.rules;
    const b = state.board;
    let score = 0;
    let nonPawnMat = 0;
    let wBishops = 0, bBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (!p) continue;
        const type = p.toUpperCase();
        if (type !== 'P' && type !== 'K') nonPawnMat += PIECE_VAL[type];
      }
    }
    const isEndgame = nonPawnMat < 2600;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (!p) continue;
        const white = R.isWhite(p);
        const type = p.toUpperCase();
        const idx = white ? r * 8 + c : (7 - r) * 8 + c;
        let val = PIECE_VAL[type];
        if (type === 'P') val += PST_P[idx];
        else if (type === 'N') val += PST_N[idx];
        else if (type === 'B') { val += PST_B[idx]; if (white) wBishops++; else bBishops++; }
        else if (type === 'R') val += PST_R[idx];
        else if (type === 'Q') val += PST_Q[idx];
        else if (type === 'K') val += isEndgame ? PST_K_EG[idx] : PST_K_MG[idx];
        score += white ? val : -val;
      }
    }
    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => {
      const sa = (a.captured ? 10 * PIECE_VAL[a.captured.toUpperCase()] - PIECE_VAL[a.piece.toUpperCase()] : 0) + (a.promo ? 800 : 0);
      const sb = (b.captured ? 10 * PIECE_VAL[b.captured.toUpperCase()] - PIECE_VAL[b.piece.toUpperCase()] : 0) + (b.promo ? 800 : 0);
      return sb - sa;
    });
  }

  function quiesce(state, alpha, beta, qDepth) {
    const R = CP.rules;
    const sign = state.turn === 'w' ? 1 : -1;
    const standPat = sign * evaluateBoard(state);
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;
    if (qDepth <= 0) return alpha;

    const caps = orderMoves(R.generateLegalMoves(state, true));
    for (let i = 0; i < caps.length; i++) {
      const next = R.applyMove(state, caps[i]);
      const score = -quiesce(next, -beta, -alpha, qDepth - 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(state, depth, alpha, beta, ply) {
    const R = CP.rules;
    const legal = R.generateLegalMoves(state);
    if (legal.length === 0) {
      if (R.inCheck(state.board, state.turn)) return -50000 + ply;
      return 0;
    }
    if (depth <= 0) return quiesce(state, alpha, beta, 3);
    orderMoves(legal);
    let best = -Infinity;
    for (let i = 0; i < legal.length; i++) {
      const next = R.applyMove(state, legal[i]);
      const score = -negamax(next, depth - 1, -beta, -alpha, ply + 1);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  function analyzeWithJS(state, depth) {
    const R = CP.rules;
    const d = Math.min(4, Math.max(2, depth));
    const legal = R.generateLegalMoves(state);
    const sign = state.turn === 'w' ? 1 : -1;
    if (legal.length === 0) {
      const mate = R.inCheck(state.board, state.turn);
      const scoreWhite = mate ? -sign * 50000 : 0;
      return { scoreWhite, bestMove: null, bestSan: '', secondScoreWhite: scoreWhite, pv: [] };
    }

    orderMoves(legal);
    let bestScore = -Infinity;
    let secondScore = -Infinity;
    let bestMove = legal[0];
    let alpha = -Infinity;

    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const next = R.applyMove(state, m);
      const score = -negamax(next, d - 1, -Infinity, i < 2 ? Infinity : -alpha, 1);
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestMove = m;
        if (score > alpha) alpha = score;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }

    const pv = [];
    let curState = state;
    let curMove = bestMove;
    for (let k = 0; k < 3 && curMove; k++) {
      const lMoves = R.generateLegalMoves(curState);
      pv.push(R.moveToSAN(curState, curMove, lMoves));
      curState = R.applyMove(curState, curMove);
      if (k < 2) {
        const nextLegal = R.generateLegalMoves(curState);
        if (nextLegal.length === 0) break;
        orderMoves(nextLegal);
        let nb = -Infinity, nm = nextLegal[0];
        for (let j = 0; j < Math.min(nextLegal.length, 12); j++) {
          const sc = -negamax(R.applyMove(curState, nextLegal[j]), 1, -Infinity, Infinity, 1);
          if (sc > nb) { nb = sc; nm = nextLegal[j]; }
        }
        curMove = nm;
      }
    }

    return {
      scoreWhite: sign * bestScore,
      secondScoreWhite: secondScore === -Infinity ? sign * bestScore : sign * secondScore,
      bestMove,
      bestSan: pv[0] || '',
      pv
    };
  }

  // -------------------------------------------------------------------------
  // C. EXPECTED POINTS MODEL & MOVE CLASSIFICATION
  // -------------------------------------------------------------------------
  function cpToExpectedPoints(cpWhite, forColor) {
    const cp = forColor === 'w' ? cpWhite : -cpWhite;
    if (cp >= 40000) return 1.0;
    if (cp <= -40000) return 0.0;
    return 1 / (1 + Math.exp(-0.00368208 * cp));
  }

  function formatEval(cpWhite) {
    if (Math.abs(cpWhite) >= 40000) {
      const plies = Math.max(1, 50000 - Math.abs(cpWhite));
      const moves = Math.ceil(plies / 2);
      return (cpWhite > 0 ? '+M' : '-M') + moves;
    }
    const pawns = cpWhite / 100;
    return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
  }

  function detectOpening(sanList) {
    const joined = sanList.map(s => s.replace(/[+#]/g, '')).join(' ');
    let matched = '';
    for (const entry of CP.OPENING_BOOK) {
      if (joined.startsWith(entry.moves)) {
        if (entry.moves.length > matched.length) matched = entry.name;
      }
    }
    return matched;
  }

  function isOpeningBookMove(sanListUpToHere) {
    if (sanListUpToHere.length > 10) return false;
    const joined = sanListUpToHere.map(s => s.replace(/[+#]/g, '')).join(' ');
    return CP.OPENING_BOOK.some(entry => entry.moves === joined || entry.moves.startsWith(joined + ' '));
  }

  function isMaterialSacrifice(stateBefore, move, stateAfter) {
    const R = CP.rules;
    const movedType = move.piece.toUpperCase();
    if (movedType === 'P' || movedType === 'K') return false;
    const opp = R.oppColor(stateBefore.turn);
    const capVal = move.captured ? PIECE_VAL[move.captured.toUpperCase()] : 0;
    const pieceVal = PIECE_VAL[movedType];
    return (pieceVal - capVal >= 200 && R.isSquareAttacked(stateAfter.board, move.tr, move.tc, opp));
  }

  function classifyMove(opts) {
    const {
      move, stateBefore, stateAfter, evalBeforeWhite, evalAfterWhite,
      secondScoreWhite, bestMove, bestSan, prevMoveWasBlunder, inBook
    } = opts;

    const mover = move.color;
    const epBefore = cpToExpectedPoints(evalBeforeWhite, mover);
    const epAfter = cpToExpectedPoints(evalAfterWhite, mover);
    const epSecond = cpToExpectedPoints(secondScoreWhite, mover);
    const epDrop = Math.max(0, epBefore - epAfter);

    const isExactBest = bestMove &&
      bestMove.fr === move.fr && bestMove.fc === move.fc &&
      bestMove.tr === move.tr && bestMove.tc === move.tc &&
      (bestMove.promo || null) === (move.promo || null);

    let cls = 'good';
    let reason = '';

    if (inBook && epDrop < 0.14) {
      cls = 'book';
      reason = 'Стандартный теоретический ход дебюта.';
    } else if (isMaterialSacrifice(stateBefore, move, stateAfter) && epDrop <= 0.03 && epBefore < 0.90 && epAfter >= 0.45) {
      cls = 'brilliant';
      reason = `Блестящая жертва! Ход ${move.san} отдаёт материал ради сильной тактической или позиционной компенсации.`;
    } else if ((isExactBest || epDrop <= 0.015) && (epBefore - epSecond) >= 0.16 && epBefore >= 0.35 && epBefore <= 0.92) {
      cls = 'great';
      reason = 'Замечательный единственный ход! Другие продолжения заметно ухудшали позицию.';
    } else if (isExactBest || epDrop <= 0.008) {
      cls = 'best';
      reason = 'Точный ход, полностью совпадающий с первой линией движка.';
    } else if (epDrop <= 0.025) {
      cls = 'excellent';
      reason = `Отличное продолжение, практически не уступающее сильнейшему ходу ${bestSan}.`;
    } else if (epDrop <= 0.05) {
      cls = 'good';
      reason = `Надёжный, крепкий ход. Немного точнее было сыграть ${bestSan}.`;
    } else if (epDrop <= 0.10) {
      cls = 'inaccuracy';
      reason = `Небольшая неточность — преимущество немного снизилось. Лучше было ${bestSan}.`;
    } else if (prevMoveWasBlunder && epBefore >= 0.62 && epDrop >= 0.11 && epAfter >= 0.35) {
      cls = 'miss';
      reason = `Упущенная возможность! Соперник ошибся, но вы не воспользовались шансом — выигрывало или давало перевес ${bestSan}.`;
    } else if (epDrop <= 0.20) {
      cls = 'mistake';
      reason = `Серьёзная ошибка, ухудшающая позицию. Сильнейшей альтернативой было ${bestSan}.`;
    } else {
      cls = 'blunder';
      reason = `Грубый зевок! Позиция резко ухудшилась (${formatEval(evalBeforeWhite)} → ${formatEval(evalAfterWhite)}). Нужно было играть ${bestSan}.`;
    }

    const winPctDrop = epDrop * 100;
    const accuracy = cls === 'book'
      ? 100
      : Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * winPctDrop) - 3.1669));

    return { cls, reason, epDrop, accuracy };
  }

  async function analyzePosition(state, depth, mode) {
    if (mode === 'stockfish' && sf.ready && sf.worker) {
      return await analyzeWithStockfish(state, depth);
    }
    return analyzeWithJS(state, depth);
  }

  CP.engine = {
    sf,
    initStockfish,
    stopStockfish,
    analyzePosition,
    cpToExpectedPoints,
    formatEval,
    detectOpening,
    isOpeningBookMove,
    classifyMove
  };
})(window.CP);
