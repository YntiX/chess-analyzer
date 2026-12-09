// ChessPulse — Chess Rules Engine, FEN Serializer, PGN/SAN & UCI Parser
window.CP = window.CP || {};

(function (CP) {
  'use strict';

  const FILES = 'abcdefgh';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  function isWhite(p) { return p && p === p.toUpperCase(); }
  function pieceColor(p) { return p ? (p === p.toUpperCase() ? 'w' : 'b') : null; }
  function oppColor(c) { return c === 'w' ? 'b' : 'w'; }

  function parseFEN(fen) {
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') c += parseInt(ch, 10);
        else board[r][c++] = ch;
      }
    }
    const turn = parts[1] || 'w';
    const castStr = parts[2] || '-';
    const castling = {
      K: castStr.includes('K'),
      Q: castStr.includes('Q'),
      k: castStr.includes('k'),
      q: castStr.includes('q')
    };
    let ep = null;
    if (parts[3] && parts[3] !== '-') {
      ep = { c: FILES.indexOf(parts[3][0]), r: 8 - parseInt(parts[3][1], 10) };
    }
    return {
      board,
      turn,
      castling,
      ep,
      halfmove: parseInt(parts[4] || '0', 10),
      fullmove: parseInt(parts[5] || '1', 10)
    };
  }

  function stateToFEN(state) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let rowStr = '';
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (!p) empty++;
        else {
          if (empty > 0) { rowStr += empty; empty = 0; }
          rowStr += p;
        }
      }
      if (empty > 0) rowStr += empty;
      rows.push(rowStr);
    }
    let cast = '';
    if (state.castling.K) cast += 'K';
    if (state.castling.Q) cast += 'Q';
    if (state.castling.k) cast += 'k';
    if (state.castling.q) cast += 'q';
    if (!cast) cast = '-';

    const epStr = state.ep ? (FILES[state.ep.c] + (8 - state.ep.r)) : '-';
    return `${rows.join('/')} ${state.turn} ${cast} ${epStr} ${state.halfmove || 0} ${state.fullmove || 1}`;
  }

  function cloneBoard(b) {
    return b.map(row => row.slice());
  }

  function findKing(board, color) {
    const k = color === 'w' ? 'K' : 'k';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] === k) return { r, c };
      }
    }
    return null;
  }

  function isSquareAttacked(board, tr, tc, byColor) {
    const pDir = byColor === 'w' ? 1 : -1;
    const pChar = byColor === 'w' ? 'P' : 'p';
    const pr = tr + pDir;
    if (pr >= 0 && pr < 8) {
      if (tc - 1 >= 0 && board[pr][tc - 1] === pChar) return true;
      if (tc + 1 < 8 && board[pr][tc + 1] === pChar) return true;
    }

    const nChar = byColor === 'w' ? 'N' : 'n';
    const nMoves = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (let i = 0; i < 8; i++) {
      const r = tr + nMoves[i][0], c = tc + nMoves[i][1];
      if (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c] === nChar) return true;
    }

    const kChar = byColor === 'w' ? 'K' : 'k';
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = tr + dr, c = tc + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c] === kChar) return true;
      }
    }

    const rChar = byColor === 'w' ? 'R' : 'r';
    const qChar = byColor === 'w' ? 'Q' : 'q';
    const orth = [[-1,0],[1,0],[0,-1],[0,1]];
    for (let d = 0; d < 4; d++) {
      let r = tr + orth[d][0], c = tc + orth[d][1];
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = board[r][c];
        if (p) {
          if (p === rChar || p === qChar) return true;
          break;
        }
        r += orth[d][0]; c += orth[d][1];
      }
    }

    const bChar = byColor === 'w' ? 'B' : 'b';
    const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (let d = 0; d < 4; d++) {
      let r = tr + diag[d][0], c = tc + diag[d][1];
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = board[r][c];
        if (p) {
          if (p === bChar || p === qChar) return true;
          break;
        }
        r += diag[d][0]; c += diag[d][1];
      }
    }
    return false;
  }

  function inCheck(board, color) {
    const k = findKing(board, color);
    if (!k) return false;
    return isSquareAttacked(board, k.r, k.c, oppColor(color));
  }

  function applyMove(state, move) {
    const b = cloneBoard(state.board);
    const p = b[move.fr][move.fc];
    b[move.fr][move.fc] = null;

    if (move.isEP) {
      const capR = state.turn === 'w' ? move.tr + 1 : move.tr - 1;
      b[capR][move.tc] = null;
    }

    b[move.tr][move.tc] = move.promo ? (state.turn === 'w' ? move.promo : move.promo.toLowerCase()) : p;

    if (move.isCastle === 'K') { b[7][7] = null; b[7][5] = 'R'; }
    else if (move.isCastle === 'Q') { b[7][0] = null; b[7][3] = 'R'; }
    else if (move.isCastle === 'k') { b[0][7] = null; b[0][5] = 'r'; }
    else if (move.isCastle === 'q') { b[0][0] = null; b[0][3] = 'r'; }

    const castling = { ...state.castling };
    if (p === 'K') { castling.K = false; castling.Q = false; }
    if (p === 'k') { castling.k = false; castling.q = false; }
    if (move.fr === 7 && move.fc === 7) castling.K = false;
    if (move.fr === 7 && move.fc === 0) castling.Q = false;
    if (move.fr === 0 && move.fc === 7) castling.k = false;
    if (move.fr === 0 && move.fc === 0) castling.q = false;
    if (move.tr === 7 && move.tc === 7) castling.K = false;
    if (move.tr === 7 && move.tc === 0) castling.Q = false;
    if (move.tr === 0 && move.tc === 7) castling.k = false;
    if (move.tr === 0 && move.tc === 0) castling.q = false;

    let ep = null;
    if ((p === 'P' || p === 'p') && Math.abs(move.tr - move.fr) === 2) {
      ep = { r: (move.fr + move.tr) >> 1, c: move.fc };
    }

    return {
      board: b,
      turn: oppColor(state.turn),
      castling,
      ep,
      halfmove: (p === 'P' || p === 'p' || move.captured) ? 0 : state.halfmove + 1,
      fullmove: state.turn === 'b' ? state.fullmove + 1 : state.fullmove
    };
  }

  function generateLegalMoves(state, capturesOnly = false) {
    const moves = [];
    const { board, turn, castling, ep } = state;
    const opp = oppColor(turn);

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p || pieceColor(p) !== turn) continue;
        const type = p.toUpperCase();

        if (type === 'P') {
          const dir = turn === 'w' ? -1 : 1;
          const startR = turn === 'w' ? 6 : 1;
          const promoR = turn === 'w' ? 0 : 7;
          const nr = r + dir;

          if (!capturesOnly && nr >= 0 && nr < 8 && !board[nr][c]) {
            if (nr === promoR) {
              for (const pr of ['Q','R','B','N']) moves.push({ fr: r, fc: c, tr: nr, tc: c, piece: p, captured: null, promo: pr });
            } else {
              moves.push({ fr: r, fc: c, tr: nr, tc: c, piece: p, captured: null });
              if (r === startR && !board[r + 2 * dir][c]) {
                moves.push({ fr: r, fc: c, tr: r + 2 * dir, tc: c, piece: p, captured: null });
              }
            }
          }
          for (const dc of [-1, 1]) {
            const nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const target = board[nr][nc];
              if (target && pieceColor(target) === opp) {
                if (nr === promoR) {
                  for (const pr of ['Q','R','B','N']) moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: target, promo: pr });
                } else {
                  moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: target });
                }
              } else if (ep && ep.r === nr && ep.c === nc) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: turn === 'w' ? 'p' : 'P', isEP: true });
              }
            }
          }
        } else if (type === 'N') {
          const deltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
          for (const [dr, dc] of deltas) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const target = board[nr][nc];
              if (!target) {
                if (!capturesOnly) moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: null });
              } else if (pieceColor(target) === opp) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: target });
              }
            }
          }
        } else if (type === 'B' || type === 'R' || type === 'Q') {
          const dirs = [];
          if (type === 'B' || type === 'Q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
          if (type === 'R' || type === 'Q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
          for (const [dr, dc] of dirs) {
            let nr = r + dr, nc = c + dc;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const target = board[nr][nc];
              if (!target) {
                if (!capturesOnly) moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: null });
              } else {
                if (pieceColor(target) === opp) moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: target });
                break;
              }
              nr += dr; nc += dc;
            }
          }
        } else if (type === 'K') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr, nc = c + dc;
              if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                const target = board[nr][nc];
                if (!target) {
                  if (!capturesOnly) moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: null });
                } else if (pieceColor(target) === opp) {
                  moves.push({ fr: r, fc: c, tr: nr, tc: nc, piece: p, captured: target });
                }
              }
            }
          }
          if (!capturesOnly && !isSquareAttacked(board, r, c, opp)) {
            if (turn === 'w' && r === 7 && c === 4) {
              if (castling.K && !board[7][5] && !board[7][6] && board[7][7] === 'R' &&
                  !isSquareAttacked(board, 7, 5, opp) && !isSquareAttacked(board, 7, 6, opp)) {
                moves.push({ fr: 7, fc: 4, tr: 7, tc: 6, piece: p, captured: null, isCastle: 'K' });
              }
              if (castling.Q && !board[7][3] && !board[7][2] && !board[7][1] && board[7][0] === 'R' &&
                  !isSquareAttacked(board, 7, 3, opp) && !isSquareAttacked(board, 7, 2, opp)) {
                moves.push({ fr: 7, fc: 4, tr: 7, tc: 2, piece: p, captured: null, isCastle: 'Q' });
              }
            } else if (turn === 'b' && r === 0 && c === 4) {
              if (castling.k && !board[0][5] && !board[0][6] && board[0][7] === 'r' &&
                  !isSquareAttacked(board, 0, 5, opp) && !isSquareAttacked(board, 0, 6, opp)) {
                moves.push({ fr: 0, fc: 4, tr: 0, tc: 6, piece: p, captured: null, isCastle: 'k' });
              }
              if (castling.q && !board[0][3] && !board[0][2] && !board[0][1] && board[0][0] === 'r' &&
                  !isSquareAttacked(board, 0, 3, opp) && !isSquareAttacked(board, 0, 2, opp)) {
                moves.push({ fr: 0, fc: 4, tr: 0, tc: 2, piece: p, captured: null, isCastle: 'q' });
              }
            }
          }
        }
      }
    }

    const legal = [];
    for (let i = 0; i < moves.length; i++) {
      const next = applyMove(state, moves[i]);
      if (!inCheck(next.board, turn)) legal.push(moves[i]);
    }
    return legal;
  }

  function uciToMove(state, uci) {
    if (!uci || uci.length < 4) return null;
    const fc = FILES.indexOf(uci[0]);
    const fr = 8 - parseInt(uci[1], 10);
    const tc = FILES.indexOf(uci[2]);
    const tr = 8 - parseInt(uci[3], 10);
    const promo = uci[4] ? uci[4].toUpperCase() : null;
    const legal = generateLegalMoves(state);
    return legal.find(m =>
      m.fr === fr && m.fc === fc && m.tr === tr && m.tc === tc &&
      (!promo || m.promo === promo)
    ) || null;
  }

  function moveToSAN(state, move, allLegal) {
    if (!move) return '';
    let san = '';
    if (move.isCastle === 'K' || move.isCastle === 'k') san = 'O-O';
    else if (move.isCastle === 'Q' || move.isCastle === 'q') san = 'O-O-O';
    else {
      const type = move.piece.toUpperCase();
      if (type === 'P') {
        if (move.captured) san += FILES[move.fc] + 'x';
        san += FILES[move.tc] + (8 - move.tr);
        if (move.promo) san += '=' + move.promo;
      } else {
        san += type;
        const others = (allLegal || generateLegalMoves(state)).filter(m =>
          m !== move && m.piece === move.piece && m.tr === move.tr && m.tc === move.tc &&
          (m.fr !== move.fr || m.fc !== move.fc)
        );
        if (others.length > 0) {
          const sameFile = others.some(m => m.fc === move.fc);
          const sameRank = others.some(m => m.fr === move.fr);
          if (!sameFile) san += FILES[move.fc];
          else if (!sameRank) san += (8 - move.fr);
          else san += FILES[move.fc] + (8 - move.fr);
        }
        if (move.captured) san += 'x';
        san += FILES[move.tc] + (8 - move.tr);
      }
    }
    const next = applyMove(state, move);
    if (inCheck(next.board, next.turn)) {
      const oppLegal = generateLegalMoves(next);
      san += oppLegal.length === 0 ? '#' : '+';
    }
    return san;
  }

  function parseSAN(state, rawSan) {
    let san = rawSan.replace(/[+#!?]+$/g, '').trim();
    const legal = generateLegalMoves(state);
    if (san === 'O-O' || san === '0-0') {
      return legal.find(m => m.isCastle === 'K' || m.isCastle === 'k') || null;
    }
    if (san === 'O-O-O' || san === '0-0-0') {
      return legal.find(m => m.isCastle === 'Q' || m.isCastle === 'q') || null;
    }
    let promo = null;
    const promoMatch = san.match(/=([QRBN])/);
    if (promoMatch) {
      promo = promoMatch[1];
      san = san.replace(/=[QRBN]/, '');
    }
    let pieceType = 'P';
    if ('NBRQK'.includes(san[0])) {
      pieceType = san[0];
      san = san.slice(1);
    }
    san = san.replace('x', '');
    if (san.length < 2) return null;
    const targetSq = san.slice(-2);
    const tc = FILES.indexOf(targetSq[0]);
    const tr = 8 - parseInt(targetSq[1], 10);
    const disamb = san.slice(0, -2);
    let fromFile = -1, fromRank = -1;
    for (const ch of disamb) {
      if (ch >= 'a' && ch <= 'h') fromFile = FILES.indexOf(ch);
      if (ch >= '1' && ch <= '8') fromRank = 8 - parseInt(ch, 10);
    }
    return legal.find(m =>
      m.piece.toUpperCase() === pieceType &&
      m.tr === tr && m.tc === tc &&
      (fromFile === -1 || m.fc === fromFile) &&
      (fromRank === -1 || m.fr === fromRank) &&
      (!promo || m.promo === promo)
    ) || null;
  }

  function parsePGN(pgnText) {
    const headers = {};
    const headerRe = /\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/g;
    let m;
    while ((m = headerRe.exec(pgnText)) !== null) {
      headers[m[1]] = m[2];
    }
    let body = pgnText
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\n]*/g, ' ');
    let prev;
    do {
      prev = body;
      body = body.replace(/\([^()]*\)/g, ' ');
    } while (body !== prev);

    body = body
      .replace(/\$\d+/g, ' ')
      .replace(/\d+\.+/g, ' ')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
      .trim();

    const tokens = body ? body.split(/\s+/).filter(Boolean) : [];
    const startFen = headers.FEN || START_FEN;
    let state = parseFEN(startFen);
    const states = [state];
    const moves = [];

    for (const tok of tokens) {
      const move = parseSAN(state, tok);
      if (!move) break;
      const legal = generateLegalMoves(state);
      const cleanSan = moveToSAN(state, move, legal);
      const next = applyMove(state, move);
      moves.push({ ...move, san: cleanSan, ply: moves.length + 1, color: state.turn });
      states.push(next);
      state = next;
    }

    return { headers, states, moves };
  }

  function materialBalance(board) {
    let w = 0, bl = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const t = p.toUpperCase();
        if (t === 'K') continue;
        const v = t === 'P' ? 1 : t === 'N' || t === 'B' ? 3 : t === 'R' ? 5 : 9;
        if (isWhite(p)) w += v; else bl += v;
      }
    }
    return w - bl;
  }

  CP.rules = {
    FILES,
    START_FEN,
    isWhite,
    pieceColor,
    oppColor,
    parseFEN,
    stateToFEN,
    findKing,
    isSquareAttacked,
    inCheck,
    applyMove,
    generateLegalMoves,
    uciToMove,
    moveToSAN,
    parseSAN,
    parsePGN,
    materialBalance
  };
})(window.CP);
