// ChessPulse — Main UI Controller, Board Renderer, Evaluation Chart & Navigation
window.CP = window.CP || {};

(function (CP) {
  'use strict';

  const $ = id => document.getElementById(id);

  const state = {
    game: null,
    analysis: [],
    currentPly: 0,
    flipped: false,
    showArrows: true,
    previewBestMove: false,
    moveFilter: 'all',
    autoPlayTimer: null,
    analyzing: false,
    cancelFlag: false,
    evalChart: null,
    openingName: '',
    whiteAcc: null,
    blackAcc: null,
    engineMode: 'js', // upgraded to 'stockfish' automatically once WASM ready
    lastUserFlip: null
  };

  let toastTimer = null;
  function showToast(msg) {
    $('toastText').textContent = msg;
    $('toastBox').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toastBox').classList.remove('show'), 3000);
  }

  function updateDepthOptionsForEngine(mode) {
    const sel = $('depthSelect');
    if (mode === 'stockfish') {
      sel.innerHTML = `
        <option value="10" class="bg-slate-900 text-slate-200">Быстрая (10)</option>
        <option value="12" selected class="bg-slate-900 text-slate-200">Стандарт (12)</option>
        <option value="15" class="bg-slate-900 text-slate-200">Глубокая (15)</option>
        <option value="18" class="bg-slate-900 text-slate-200">Максимум (18)</option>
      `;
    } else {
      sel.innerHTML = `
        <option value="2" class="bg-slate-900 text-slate-200">Быстрая (2)</option>
        <option value="3" selected class="bg-slate-900 text-slate-200">Стандарт (3)</option>
        <option value="4" class="bg-slate-900 text-slate-200">Глубокая (4)</option>
      `;
    }
  }

  function updateEngineIndicator(mode, sfReady) {
    const dot = $('engineStatusDot');
    const sel = $('engineModeSelect');
    sel.value = mode;
    dot.classList.remove('bg-emerald-400', 'bg-amber-400', 'bg-slate-500');
    if (mode === 'stockfish' && sfReady) {
      dot.classList.add('bg-emerald-400');
      dot.title = 'Stockfish 19 WASM активен';
    } else {
      dot.classList.add('bg-amber-400');
      dot.title = 'Используется встроенный JS-движок';
    }
  }

  // -------------------------------------------------------------------------
  // BOARD, EVAL BAR & SVG ARROWS
  // -------------------------------------------------------------------------
  function drawArrow(svg, move, color) {
    const fc = state.flipped ? 7 - move.fc : move.fc;
    const fr = state.flipped ? 7 - move.fr : move.fr;
    const tc = state.flipped ? 7 - move.tc : move.tc;
    const tr = state.flipped ? 7 - move.tr : move.tr;

    const x1 = fc * 100 + 50, y1 = fr * 100 + 50;
    const x2 = tc * 100 + 50, y2 = tr * 100 + 50;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 28;
    const endX = x2 - Math.cos(angle) * 18;
    const endY = y2 - Math.sin(angle) * 18;

    const p1x = x2, p1y = y2;
    const p2x = x2 - headLen * Math.cos(angle - Math.PI / 6);
    const p2y = y2 - headLen * Math.sin(angle - Math.PI / 6);
    const p3x = x2 - headLen * Math.cos(angle + Math.PI / 6);
    const p3y = y2 - headLen * Math.sin(angle + Math.PI / 6);

    svg.innerHTML = `
      <g opacity="0.84">
        <line x1="${x1}" y1="${y1}" x2="${endX}" y2="${endY}" stroke="${color}" stroke-width="14" stroke-linecap="round" />
        <polygon points="${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}" fill="${color}" />
      </g>
    `;
  }

  function renderBoard() {
    if (!state.game) return;
    const R = CP.rules;
    const E = CP.engine;
    const boardEl = $('chessboard');
    const arrowSvg = $('arrowOverlay');
    const ply = state.currentPly;

    let pos = state.game.states[ply];
    let lastMove = ply > 0 ? state.game.moves[ply - 1] : null;
    const curAn = state.analysis[ply] || null;
    const prevAn = ply > 0 ? state.analysis[ply - 1] : null;

    if (state.previewBestMove && ply > 0 && prevAn && prevAn.bestMove) {
      pos = R.applyMove(state.game.states[ply - 1], prevAn.bestMove);
      lastMove = prevAn.bestMove;
    }

    const kingInCheckColor = R.inCheck(pos.board, pos.turn) ? pos.turn : null;
    const kingPos = kingInCheckColor ? R.findKing(pos.board, kingInCheckColor) : null;

    let html = '';
    for (let vi = 0; vi < 8; vi++) {
      for (let vj = 0; vj < 8; vj++) {
        const r = state.flipped ? 7 - vi : vi;
        const c = state.flipped ? 7 - vj : vj;
        const isLight = (r + c) % 2 === 0;
        const p = pos.board[r][c];
        const isFrom = lastMove && lastMove.fr === r && lastMove.fc === c;
        const isTo = lastMove && lastMove.tr === r && lastMove.tc === c;
        const isChk = kingPos && kingPos.r === r && kingPos.c === c;

        let classes = `sq ${isLight ? 'light' : 'dark'}`;
        if (isFrom) classes += ' hl-from';
        if (isTo) classes += ' hl-to';
        if (isChk) classes += ' hl-check';

        let inner = '';
        if (vj === 0) inner += `<span class="sq-coord-rank">${8 - r}</span>`;
        if (vi === 7) inner += `<span class="sq-coord-file">${R.FILES[c]}</span>`;
        if (p) inner += `<div class="piece-svg">${CP.PIECE_SVGS[p]}</div>`;

        if (isTo && !state.previewBestMove && curAn && curAn.cls) {
          const meta = CP.CLASSIFICATIONS[curAn.cls];
          if (meta) inner += `<div class="board-badge" style="background:${meta.color}">${meta.short}</div>`;
        }
        html += `<div class="${classes}">${inner}</div>`;
      }
    }
    boardEl.innerHTML = html;

    arrowSvg.innerHTML = '';
    if (state.showArrows && !state.previewBestMove && ply > 0 && prevAn && prevAn.bestMove && curAn) {
      if (['inaccuracy', 'mistake', 'miss', 'blunder', 'good'].includes(curAn.cls)) {
        drawArrow(arrowSvg, prevAn.bestMove, '#22c55e');
      }
    } else if (state.previewBestMove && ply > 0 && prevAn && prevAn.bestMove) {
      drawArrow(arrowSvg, prevAn.bestMove, '#38bdf8');
    }

    const scoreWhite = curAn ? curAn.scoreWhite : 0;
    const epWhite = E.cpToExpectedPoints(scoreWhite, 'w');
    const whitePct = Math.max(4, Math.min(96, Math.round(epWhite * 100)));
    $('evalBarWhite').style.height = (state.flipped ? 100 - whitePct : whitePct) + '%';
    $('evalBar').style.background = state.flipped ? '#f1f5f9' : '#27272a';
    $('evalBarWhite').style.background = state.flipped ? '#27272a' : '#f1f5f9';

    const evalStr = E.formatEval(scoreWhite);
    const whiteAhead = scoreWhite >= 0;
    if (!state.flipped) {
      $('evalLabelBottom').textContent = whiteAhead ? evalStr : '';
      $('evalLabelTop').textContent = !whiteAhead ? evalStr : '';
      $('evalLabelTop').style.color = '#f8fafc';
      $('evalLabelBottom').style.color = '#0f172a';
    } else {
      $('evalLabelTop').textContent = whiteAhead ? evalStr : '';
      $('evalLabelBottom').textContent = !whiteAhead ? evalStr : '';
      $('evalLabelTop').style.color = '#0f172a';
      $('evalLabelBottom').style.color = '#f8fafc';
    }

    const mat = R.materialBalance(pos.board);
    const wName = state.game.headers.White || 'Белые';
    const bName = state.game.headers.Black || 'Чёрные';
    const wElo = state.game.headers.WhiteElo ? `(${state.game.headers.WhiteElo})` : '';
    const bElo = state.game.headers.BlackElo ? `(${state.game.headers.BlackElo})` : '';

    if (!state.flipped) {
      $('topPlayerName').textContent = bName;
      $('topPlayerRating').textContent = bElo;
      $('topPlayerDot').className = 'w-3.5 h-3.5 rounded-sm bg-slate-900 border border-slate-500 shrink-0';
      $('topMaterialDiff').textContent = mat < 0 ? `+${Math.abs(mat)}` : '';
      $('topAccBadge').textContent = state.blackAcc !== null ? `${state.blackAcc.toFixed(1)}%` : '—';

      $('bottomPlayerName').textContent = wName;
      $('bottomPlayerRating').textContent = wElo;
      $('bottomPlayerDot').className = 'w-3.5 h-3.5 rounded-sm bg-slate-100 border border-slate-400 shrink-0';
      $('bottomMaterialDiff').textContent = mat > 0 ? `+${mat}` : '';
      $('bottomAccBadge').textContent = state.whiteAcc !== null ? `${state.whiteAcc.toFixed(1)}%` : '—';
    } else {
      $('topPlayerName').textContent = wName;
      $('topPlayerRating').textContent = wElo;
      $('topPlayerDot').className = 'w-3.5 h-3.5 rounded-sm bg-slate-100 border border-slate-400 shrink-0';
      $('topMaterialDiff').textContent = mat > 0 ? `+${mat}` : '';
      $('topAccBadge').textContent = state.whiteAcc !== null ? `${state.whiteAcc.toFixed(1)}%` : '—';

      $('bottomPlayerName').textContent = bName;
      $('bottomPlayerRating').textContent = bElo;
      $('bottomPlayerDot').className = 'w-3.5 h-3.5 rounded-sm bg-slate-900 border border-slate-500 shrink-0';
      $('bottomMaterialDiff').textContent = mat < 0 ? `+${Math.abs(mat)}` : '';
      $('bottomAccBadge').textContent = state.blackAcc !== null ? `${state.blackAcc.toFixed(1)}%` : '—';
    }

    renderCoachCard();
    highlightActiveMove();
  }

  function renderCoachCard() {
    const E = CP.engine;
    const ply = state.currentPly;
    if (!state.game || ply === 0) {
      $('coachBadge').textContent = '♟';
      $('coachBadge').style.background = '#334155';
      $('coachTitle').textContent = 'Начальная позиция';
      $('coachOpening').textContent = state.openingName || 'Дебют не определён';
      $('coachEvalDelta').textContent = '0.0';
      $('coachText').textContent = 'Нажимайте «→» или кликайте по ходам справа, чтобы увидеть разбор каждого хода, упущенные возможности и рекомендации движка.';
      $('coachBestLineBox').classList.add('hidden');
      return;
    }

    const move = state.game.moves[ply - 1];
    const curAn = state.analysis[ply];
    const prevAn = state.analysis[ply - 1];
    const moveNum = Math.ceil(ply / 2);
    const prefix = move.color === 'w' ? `${moveNum}. ` : `${moveNum}... `;

    if (!curAn || !curAn.cls) {
      $('coachBadge').textContent = '…';
      $('coachBadge').style.background = '#475569';
      $('coachTitle').textContent = `${prefix}${move.san}`;
      $('coachOpening').textContent = state.openingName || 'Идёт анализ...';
      $('coachEvalDelta').textContent = '—';
      $('coachText').textContent = 'Позиция ещё оценивается движком...';
      $('coachBestLineBox').classList.add('hidden');
      return;
    }

    const meta = CP.CLASSIFICATIONS[curAn.cls];
    $('coachBadge').textContent = meta.short;
    $('coachBadge').style.background = meta.color;
    $('coachTitle').textContent = `${prefix}${move.san} — ${meta.label}`;
    $('coachOpening').textContent = state.openingName || 'Миттельшпиль / Эндшпиль';
    $('coachEvalDelta').textContent = `${E.formatEval(prevAn ? prevAn.scoreWhite : 0)} → ${E.formatEval(curAn.scoreWhite)}`;
    $('coachText').textContent = curAn.reason;

    if (prevAn && prevAn.bestSan && curAn.cls !== 'best' && curAn.cls !== 'book' && curAn.cls !== 'brilliant') {
      $('coachBestLineBox').classList.remove('hidden');
      $('coachBestMove').textContent = prevAn.bestSan;
      $('coachPvLine').textContent = prevAn.pv && prevAn.pv.length > 1 ? `(${prevAn.pv.join(' ')})` : '';
      $('btnShowBestPreview').textContent = state.previewBestMove ? 'Вернуть сыгранный ход' : 'Показать на доске';
    } else {
      $('coachBestLineBox').classList.add('hidden');
    }
  }

  // -------------------------------------------------------------------------
  // SUMMARY, EVAL CHART & MOVE LIST
  // -------------------------------------------------------------------------
  function renderSummary() {
    if (!state.game) return;
    $('summaryWhiteName').textContent = state.game.headers.White || 'Белые';
    $('summaryBlackName').textContent = state.game.headers.Black || 'Чёрные';
    $('summaryWhiteAcc').textContent = state.whiteAcc !== null ? `${state.whiteAcc.toFixed(1)}%` : '—%';
    $('summaryBlackAcc').textContent = state.blackAcc !== null ? `${state.blackAcc.toFixed(1)}%` : '—%';
    $('gameResultPill').textContent = state.game.headers.Result || '*';
    $('openingNameShort').textContent = state.openingName || '';

    const counts = { w: {}, b: {} };
    Object.keys(CP.CLASSIFICATIONS).forEach(k => { counts.w[k] = 0; counts.b[k] = 0; });

    for (let i = 1; i < state.analysis.length; i++) {
      const a = state.analysis[i];
      if (!a || !a.cls) continue;
      const col = state.game.moves[i - 1].color;
      counts[col][a.cls]++;
    }

    const rows = Object.values(CP.CLASSIFICATIONS).sort((a, b) => a.order - b.order);
    $('classificationTable').innerHTML = rows.map(meta => {
      const cw = counts.w[meta.id];
      const cb = counts.b[meta.id];
      const dim = (cw === 0 && cb === 0) ? 'opacity-45' : '';
      return `
        <div class="grid grid-cols-12 items-center py-0.5 px-1.5 rounded hover:bg-slate-800/40 ${dim}">
          <div class="col-span-2 text-center font-mono-code font-bold text-slate-200">${cw}</div>
          <div class="col-span-8 flex items-center justify-center gap-1.5">
            <span class="cls-pill" style="background:${meta.color}">${meta.short}</span>
            <span class="text-slate-300 text-[11px] truncate">${meta.label}</span>
          </div>
          <div class="col-span-2 text-center font-mono-code font-bold text-slate-200">${cb}</div>
        </div>
      `;
    }).join('');
  }

  function renderEvalChart() {
    if (typeof Chart === 'undefined') return;
    const ctx = $('evalChart').getContext('2d');
    const labels = [];
    const data = [];

    for (let i = 0; i < state.analysis.length; i++) {
      const a = state.analysis[i];
      if (!a) break;
      labels.push(i === 0 ? 'Старт' : `${Math.ceil(i / 2)}${i % 2 === 1 ? '.' : '...'}`);
      const pawns = Math.max(-8, Math.min(8, a.scoreWhite / 100));
      data.push(Number(pawns.toFixed(2)));
    }

    if (state.evalChart) {
      state.evalChart.data.labels = labels;
      state.evalChart.data.datasets[0].data = data;
      state.evalChart.update('none');
      return;
    }

    state.evalChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data,
          borderColor: '#38bdf8',
          borderWidth: 2,
          pointRadius: 1.5,
          pointHoverRadius: 4,
          pointBackgroundColor: '#38bdf8',
          fill: { target: 'origin', above: 'rgba(241, 245, 249, 0.30)', below: 'rgba(15, 23, 42, 0.75)' },
          tension: 0.2
        }]
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        onClick: (_, elements) => {
          if (elements && elements.length > 0) goToPly(elements[0].index);
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            borderWidth: 1,
            titleFont: { size: 11 },
            bodyFont: { size: 11, family: 'JetBrains Mono' },
            callbacks: { label: c => `Оценка: ${c.raw > 0 ? '+' : ''}${c.raw}` }
          }
        },
        scales: {
          x: { display: false },
          y: { min: -8, max: 8, grid: { color: 'rgba(148,163,184,0.1)' }, ticks: { display: false } }
        }
      }
    });
  }

  function renderMoveList() {
    if (!state.game) return;
    const container = $('movesContainer');
    const moves = state.game.moves;
    if (moves.length === 0) {
      container.innerHTML = '<div class="p-4 text-center text-slate-500">Ходы не найдены</div>';
      return;
    }

    const filter = state.moveFilter;
    const errorSet = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
    const gemSet = new Set(['brilliant', 'great', 'best']);

    let html = '';
    for (let i = 0; i < moves.length; i += 2) {
      const mW = moves[i];
      const mB = moves[i + 1] || null;
      const aW = state.analysis[i + 1] || null;
      const aB = mB ? (state.analysis[i + 2] || null) : null;

      if (filter === 'errors' && !(aW && errorSet.has(aW.cls)) && !(aB && errorSet.has(aB.cls))) continue;
      if (filter === 'gems' && !(aW && gemSet.has(aW.cls)) && !(aB && gemSet.has(aB.cls))) continue;

      const num = (i >> 1) + 1;
      const badgeW = aW && aW.cls ? `<span class="cls-pill text-[10px] min-w-[18px] h-[17px]" style="background:${CP.CLASSIFICATIONS[aW.cls].color}">${CP.CLASSIFICATIONS[aW.cls].short}</span>` : '';
      const badgeB = aB && aB.cls ? `<span class="cls-pill text-[10px] min-w-[18px] h-[17px]" style="background:${CP.CLASSIFICATIONS[aB.cls].color}">${CP.CLASSIFICATIONS[aB.cls].short}</span>` : '';

      html += `
        <div class="grid grid-cols-12 items-center px-2 py-1 hover:bg-slate-800/30">
          <div class="col-span-2 text-slate-500 font-mono-code text-[11px] text-center">${num}.</div>
          <div class="col-span-5 pr-1">
            <button data-ply="${i + 1}" class="move-row-btn w-full text-left px-2 py-1 rounded flex items-center justify-between gap-1 hover:bg-slate-800">
              <span class="font-mono-code font-semibold text-slate-100">${mW.san}</span>
              ${badgeW}
            </button>
          </div>
          <div class="col-span-5 pl-1">
            ${mB ? `
              <button data-ply="${i + 2}" class="move-row-btn w-full text-left px-2 py-1 rounded flex items-center justify-between gap-1 hover:bg-slate-800">
                <span class="font-mono-code font-semibold text-slate-100">${mB.san}</span>
                ${badgeB}
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }

    container.innerHTML = html || '<div class="p-4 text-center text-slate-500">Нет ходов, подходящих под выбранный фильтр</div>';
    highlightActiveMove();
  }

  function highlightActiveMove() {
    document.querySelectorAll('.move-row-btn').forEach(btn => {
      const p = parseInt(btn.dataset.ply, 10);
      if (p === state.currentPly) {
        btn.classList.add('active');
        btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else {
        btn.classList.remove('active');
      }
    });
  }

  // -------------------------------------------------------------------------
  // NAVIGATION & ANALYSIS PIPELINE
  // -------------------------------------------------------------------------
  function goToPly(ply, withSound = false) {
    if (!state.game) return;
    const clamped = Math.max(0, Math.min(state.game.states.length - 1, ply));
    state.currentPly = clamped;
    state.previewBestMove = false;

    if (withSound && clamped > 0) {
      const m = state.game.moves[clamped - 1];
      const a = state.analysis[clamped];
      if (a && a.cls === 'blunder') CP.playSound('blunder');
      else if (a && a.cls === 'brilliant') CP.playSound('brilliant');
      else if (m.san.includes('+') || m.san.includes('#')) CP.playSound('check');
      else if (m.captured) CP.playSound('capture');
      else CP.playSound('move');
    }
    renderBoard();
  }

  function stopAutoPlay() {
    if (state.autoPlayTimer) {
      clearInterval(state.autoPlayTimer);
      state.autoPlayTimer = null;
      $('btnPlay').innerHTML = '<i data-lucide="play" class="w-4 h-4"></i>';
      if (window.lucide) lucide.createIcons();
    }
  }

  async function loadAndAnalyzePGN(pgnText, autoFlipForUser = null, externalOpeningName = null) {
    stopAutoPlay();
    state.cancelFlag = true;
    CP.engine.stopStockfish();
    await new Promise(r => setTimeout(r, 30));
    state.cancelFlag = false;

    const parsed = CP.rules.parsePGN(pgnText);
    if (!parsed.moves || parsed.moves.length === 0) {
      showToast('Не удалось распознать ходы в PGN. Проверьте формат.');
      return;
    }

    state.game = parsed;
    state.analysis = new Array(parsed.states.length).fill(null);
    state.currentPly = 0;
    state.previewBestMove = false;
    state.whiteAcc = null;
    state.blackAcc = null;
    state.lastUserFlip = autoFlipForUser;
    state.openingName = externalOpeningName || CP.engine.detectOpening(parsed.moves.map(m => m.san));

    if (autoFlipForUser) {
      const bName = (parsed.headers.Black || '').toLowerCase();
      state.flipped = bName === autoFlipForUser.toLowerCase();
    } else {
      state.flipped = false;
    }

    renderBoard();
    renderMoveList();
    renderSummary();

    const mode = state.engineMode;
    const depth = parseInt($('depthSelect').value, 10) || (mode === 'stockfish' ? 12 : 3);
    const engineLabel = mode === 'stockfish' ? 'Stockfish 19' : 'JS-движок';

    state.analyzing = true;
    $('progressBarWrap').classList.remove('hidden');
    $('progressFill').style.width = '0%';
    $('progressPct').textContent = '0%';

    const total = parsed.states.length;
    const wAccs = [], bAccs = [];
    const sanHistory = [];

    for (let i = 0; i < total; i++) {
      if (state.cancelFlag) break;

      const res = await CP.engine.analyzePosition(parsed.states[i], depth, mode);
      if (state.cancelFlag) break;

      if (i === 0) {
        state.analysis[0] = { ...res, cls: null, reason: '', accuracy: 100 };
      } else {
        const move = parsed.moves[i - 1];
        sanHistory.push(move.san);
        const prev = state.analysis[i - 1];
        const prevMoveWasBlunder = i >= 2 && state.analysis[i - 1] &&
          (state.analysis[i - 1].cls === 'blunder' || state.analysis[i - 1].cls === 'mistake');
        const inBook = CP.engine.isOpeningBookMove(sanHistory);

        const clsInfo = CP.engine.classifyMove({
          move,
          stateBefore: parsed.states[i - 1],
          stateAfter: parsed.states[i],
          evalBeforeWhite: prev.scoreWhite,
          evalAfterWhite: res.scoreWhite,
          secondScoreWhite: prev.secondScoreWhite,
          bestMove: prev.bestMove,
          bestSan: prev.bestSan,
          prevMoveWasBlunder,
          inBook
        });

        state.analysis[i] = { ...res, ...clsInfo };
        if (move.color === 'w') wAccs.push(clsInfo.accuracy);
        else bAccs.push(clsInfo.accuracy);
      }

      const pct = Math.round(((i + 1) / total) * 100);
      $('progressFill').style.width = pct + '%';
      $('progressPct').textContent = pct + '%';
      $('progressText').textContent = `${engineLabel}: ход ${Math.ceil(i / 2)} из ${Math.ceil((total - 1) / 2)} (глубина ${depth})...`;

      if (i % 2 === 0 || i === total - 1) {
        state.whiteAcc = wAccs.length ? wAccs.reduce((a, b) => a + b, 0) / wAccs.length : null;
        state.blackAcc = bAccs.length ? bAccs.reduce((a, b) => a + b, 0) / bAccs.length : null;
        renderSummary();
        renderEvalChart();
        renderMoveList();
        renderBoard();
        await new Promise(r => setTimeout(r, 0));
      }
    }

    state.analyzing = false;
    $('progressBarWrap').classList.add('hidden');
    if (!state.cancelFlag) showToast(`Анализ завершён (${engineLabel}, глубина ${depth})`);
  }

  function reanalyzeCurrentGame() {
    if (!state.game) return;
    let pgn = '';
    for (const [k, v] of Object.entries(state.game.headers)) pgn += `[${k} "${v}"]\n`;
    pgn += '\n' + state.game.moves.map((m, idx) => (idx % 2 === 0 ? `${(idx >> 1) + 1}. ` : '') + m.san).join(' ');
    loadAndAnalyzePGN(pgn, state.lastUserFlip, state.openingName);
  }

  function exportAnnotatedPGN() {
    if (!state.game) return;
    let out = '';
    for (const [k, v] of Object.entries(state.game.headers)) out += `[${k} "${v}"]\n`;
    if (state.whiteAcc !== null) out += `[WhiteAccuracy "${state.whiteAcc.toFixed(1)}%"]\n`;
    if (state.blackAcc !== null) out += `[BlackAccuracy "${state.blackAcc.toFixed(1)}%"]\n`;
    out += '\n';

    const parts = [];
    for (let i = 0; i < state.game.moves.length; i++) {
      const m = state.game.moves[i];
      const a = state.analysis[i + 1];
      const num = (i >> 1) + 1;
      let tok = m.color === 'w' ? `${num}. ${m.san}` : m.san;
      if (a && a.cls) {
        const meta = CP.CLASSIFICATIONS[a.cls];
        tok += ` { [${meta.label}] Оценка: ${CP.engine.formatEval(a.scoreWhite)} }`;
      }
      parts.push(tok);
    }
    out += parts.join(' ') + ' ' + (state.game.headers.Result || '*');

    const blob = new Blob([out], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const aEl = document.createElement('a');
    aEl.href = url;
    aEl.download = `chesspulse_analysis_${Date.now()}.pgn`;
    document.body.appendChild(aEl);
    aEl.click();
    aEl.remove();
    URL.revokeObjectURL(url);
    showToast('Аннотированный PGN скачан!');
  }

  // -------------------------------------------------------------------------
  // BIND EVENTS & BOOT
  // -------------------------------------------------------------------------
  function bindEvents() {
    $('btnFirst').addEventListener('click', () => { stopAutoPlay(); goToPly(0); });
    $('btnPrev').addEventListener('click', () => { stopAutoPlay(); goToPly(state.currentPly - 1, true); });
    $('btnNext').addEventListener('click', () => { stopAutoPlay(); goToPly(state.currentPly + 1, true); });
    $('btnLast').addEventListener('click', () => { stopAutoPlay(); if (state.game) goToPly(state.game.states.length - 1); });

    $('btnPlay').addEventListener('click', () => {
      if (state.autoPlayTimer) { stopAutoPlay(); return; }
      if (!state.game) return;
      if (state.currentPly >= state.game.states.length - 1) goToPly(0);
      $('btnPlay').innerHTML = '<i data-lucide="pause" class="w-4 h-4"></i>';
      if (window.lucide) lucide.createIcons();
      state.autoPlayTimer = setInterval(() => {
        if (state.currentPly >= state.game.states.length - 1) stopAutoPlay();
        else goToPly(state.currentPly + 1, true);
      }, 850);
    });

    $('btnFlip').addEventListener('click', () => { state.flipped = !state.flipped; renderBoard(); });

    $('btnToggleArrows').addEventListener('click', () => {
      state.showArrows = !state.showArrows;
      $('btnToggleArrows').classList.toggle('bg-emerald-600/25', state.showArrows);
      $('btnToggleArrows').classList.toggle('border-emerald-500/40', state.showArrows);
      $('btnToggleArrows').classList.toggle('text-emerald-300', state.showArrows);
      $('btnToggleArrows').classList.toggle('bg-slate-800/80', !state.showArrows);
      $('btnToggleArrows').classList.toggle('text-slate-400', !state.showArrows);
      renderBoard();
    });

    $('btnSound').addEventListener('click', () => {
      CP.soundEnabled = !CP.soundEnabled;
      $('btnSound').innerHTML = CP.soundEnabled
        ? '<i data-lucide="volume-2" class="w-4 h-4"></i>'
        : '<i data-lucide="volume-x" class="w-4 h-4"></i>';
      if (window.lucide) lucide.createIcons();
    });

    $('btnNextMistake').addEventListener('click', () => {
      if (!state.game || !state.analysis.length) return;
      const errCls = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
      for (let i = state.currentPly + 1; i < state.analysis.length; i++) {
        if (state.analysis[i] && errCls.has(state.analysis[i].cls)) { goToPly(i, true); return; }
      }
      for (let i = 1; i <= state.currentPly; i++) {
        if (state.analysis[i] && errCls.has(state.analysis[i].cls)) { goToPly(i, true); return; }
      }
      showToast('Ошибок и зевков в этой партии не обнаружено!');
    });

    $('btnShowBestPreview').addEventListener('click', () => {
      state.previewBestMove = !state.previewBestMove;
      renderBoard();
    });

    $('cancelAnalysisBtn').addEventListener('click', () => {
      state.cancelFlag = true;
      CP.engine.stopStockfish();
      showToast('Анализ остановлен');
    });

    $('engineModeSelect').addEventListener('change', async e => {
      const target = e.target.value;
      if (target === 'stockfish') {
        showToast('Загрузка Stockfish 19 WASM...');
        const ok = await CP.engine.initStockfish();
        if (ok) {
          state.engineMode = 'stockfish';
          updateEngineIndicator('stockfish', true);
          updateDepthOptionsForEngine('stockfish');
          showToast('Stockfish 19 WASM подключён!');
          reanalyzeCurrentGame();
        } else {
          state.engineMode = 'js';
          updateEngineIndicator('js', false);
          updateDepthOptionsForEngine('js');
          showToast('Stockfish WASM недоступен — добавьте файлы в папку engine/ (см. README)');
        }
      } else {
        state.engineMode = 'js';
        updateEngineIndicator('js', false);
        updateDepthOptionsForEngine('js');
        reanalyzeCurrentGame();
      }
    });

    $('depthSelect').addEventListener('change', () => {
      if (state.game && !state.analyzing) reanalyzeCurrentGame();
    });

    $('exportPgnBtn').addEventListener('click', exportAnnotatedPGN);

    $('movesContainer').addEventListener('click', e => {
      const btn = e.target.closest('.move-row-btn');
      if (btn) { stopAutoPlay(); goToPly(parseInt(btn.dataset.ply, 10), true); }
    });

    document.querySelectorAll('.mfilter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.moveFilter = btn.dataset.mfilter;
        document.querySelectorAll('.mfilter-btn').forEach(b => {
          const active = b === btn;
          b.classList.toggle('bg-emerald-600', active);
          b.classList.toggle('text-white', active);
          b.classList.toggle('bg-slate-800', !active);
          b.classList.toggle('text-slate-400', !active);
        });
        renderMoveList();
      });
    });

    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.theme;
        document.body.classList.remove('theme-wood', 'theme-slate');
        if (theme === 'wood') document.body.classList.add('theme-wood');
        if (theme === 'slate') document.body.classList.add('theme-slate');
        document.querySelectorAll('.theme-btn').forEach(b => {
          const active = b === btn;
          b.classList.toggle('bg-emerald-600', active);
          b.classList.toggle('text-white', active);
          b.classList.toggle('text-slate-400', !active);
        });
      });
    });

    document.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stopAutoPlay(); goToPly(state.currentPly + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stopAutoPlay(); goToPly(state.currentPly - 1, true); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); stopAutoPlay(); goToPly(0); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); stopAutoPlay(); if (state.game) goToPly(state.game.states.length - 1); }
      else if (e.key === 'f' || e.key === 'F') { state.flipped = !state.flipped; renderBoard(); }
      else if (e.key === ' ') { e.preventDefault(); $('btnPlay').click(); }
    });
  }

  window.addEventListener('load', async () => {
    if (window.lucide) lucide.createIcons();
    CP.sources.bindSourceEvents();
    bindEvents();

    // Try initializing Stockfish 19 WASM first; fall back cleanly to JS engine
    const sfOk = await CP.engine.initStockfish();
    if (sfOk) {
      state.engineMode = 'stockfish';
      updateEngineIndicator('stockfish', true);
      updateDepthOptionsForEngine('stockfish');
    } else {
      state.engineMode = 'js';
      updateEngineIndicator('js', false);
      updateDepthOptionsForEngine('js');
    }

    loadAndAnalyzePGN(CP.DEMO_GAMES[0].pgn);
  });

  CP.app = {
    loadAndAnalyzePGN,
    showToast
  };
})(window.CP);
