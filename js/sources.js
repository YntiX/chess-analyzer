// ChessPulse — Game Loaders: Chess.com PubAPI, Lichess Public API, PGN & Demo Games
window.CP = window.CP || {};

(function (CP) {
  'use strict';

  const $ = id => document.getElementById(id);

  const sourcesState = {
    chessComUser: '',
    chessComArchives: [],
    chessComGames: [],
    lichessUser: '',
    lichessGames: []
  };

  function setStatus(elId, msg, type = 'info') {
    const el = $(elId);
    el.classList.remove('hidden', 'bg-rose-950/50', 'border-rose-500/40', 'text-rose-300', 'bg-slate-800/80', 'border-slate-700', 'text-slate-300');
    if (type === 'error') {
      el.classList.add('bg-rose-950/50', 'border-rose-500/40', 'text-rose-300');
    } else {
      el.classList.add('bg-slate-800/80', 'border-slate-700', 'text-slate-300');
    }
    el.textContent = msg;
  }

  // -------------------------------------------------------------------------
  // 1. CHESS.COM PUBLISHED DATA API
  // -------------------------------------------------------------------------
  async function fetchChessComUser(rawUsername) {
    const username = rawUsername.trim().toLowerCase();
    if (!username) {
      setStatus('apiStatus', 'Введите никнейм игрока на Chess.com.', 'error');
      return;
    }

    sourcesState.chessComUser = username;
    setStatus('apiStatus', `Загружаем профиль и архивы ${username}...`, 'info');
    $('playerProfileCard').classList.add('hidden');
    $('archiveControls').classList.add('hidden');

    try {
      const [profRes, archRes] = await Promise.all([
        fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}`),
        fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`)
      ]);

      if (!profRes.ok) {
        if (profRes.status === 404) throw new Error(`Игрок «${username}» не найден на Chess.com.`);
        throw new Error(`Ошибка Chess.com API (${profRes.status}).`);
      }

      const profile = await profRes.json();
      const archData = archRes.ok ? await archRes.json() : { archives: [] };

      $('playerProfileCard').classList.remove('hidden');
      $('playerName').textContent = profile.username || username;
      if (profile.title) {
        $('playerTitle').textContent = profile.title;
        $('playerTitle').classList.remove('hidden');
      } else {
        $('playerTitle').classList.add('hidden');
      }
      $('playerMeta').textContent = `${profile.name ? profile.name + ' • ' : ''}Подписчиков: ${profile.followers || 0}`;
      if (profile.avatar) {
        $('playerAvatar').innerHTML = `<img src="${profile.avatar}" alt="${username}" class="w-full h-full object-cover" />`;
      } else {
        $('playerAvatar').textContent = username.slice(0, 2).toUpperCase();
      }

      const archives = (archData.archives || []).slice().reverse();
      sourcesState.chessComArchives = archives;

      if (archives.length === 0) {
        setStatus('apiStatus', 'У этого игрока нет публичных архивов партий.', 'error');
        $('gamesList').innerHTML = '';
        return;
      }

      $('archiveSelect').innerHTML = archives.slice(0, 24).map(url => {
        const parts = url.split('/');
        return `<option value="${url}">${parts[parts.length - 2]}-${parts[parts.length - 1]}</option>`;
      }).join('');
      $('archiveControls').classList.remove('hidden');
      $('apiStatus').classList.add('hidden');

      await fetchChessComArchive(archives[0]);
    } catch (err) {
      setStatus('apiStatus', err.message || 'Не удалось подключиться к Chess.com API.', 'error');
    }
  }

  async function fetchChessComArchive(archiveUrl) {
    $('gamesList').innerHTML = '<div class="py-6 text-center text-xs text-slate-400">Загрузка партий...</div>';
    try {
      const res = await fetch(archiveUrl);
      if (!res.ok) throw new Error('Не удалось загрузить архив партий.');
      const data = await res.json();
      sourcesState.chessComGames = (data.games || []).filter(g => g.pgn && g.rules === 'chess').reverse();
      renderChessComGames();
    } catch (err) {
      $('gamesList').innerHTML = `<div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">${err.message}</div>`;
    }
  }

  function renderChessComGames() {
    const listEl = $('gamesList');
    const tcFilter = $('timeClassFilter').value;
    const filtered = sourcesState.chessComGames.filter(g => tcFilter === 'all' || g.time_class === tcFilter);

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="py-5 text-center text-xs text-slate-400">Нет стандартных партий в этом месяце для выбранного формата.</div>';
      return;
    }

    const uname = sourcesState.chessComUser.toLowerCase();
    listEl.innerHTML = filtered.slice(0, 40).map((g, idx) => {
      const userIsWhite = g.white.username.toLowerCase() === uname;
      const mySide = userIsWhite ? g.white : g.black;
      const oppSide = userIsWhite ? g.black : g.white;

      let resBadge = { txt: '½', cls: 'bg-slate-700 text-slate-200' };
      if (mySide.result === 'win') resBadge = { txt: 'W', cls: 'bg-emerald-600/90 text-white' };
      else if (['checkmated','timeout','resigned','abandoned','lose'].includes(mySide.result)) {
        resBadge = { txt: 'L', cls: 'bg-rose-600/85 text-white' };
      }

      const dt = g.end_time ? new Date(g.end_time * 1000).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : '';
      return `
        <button data-ccidx="${idx}" class="cc-game-btn w-full text-left p-2.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 transition flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${resBadge.cls}">${resBadge.txt}</span>
              <span class="text-xs font-semibold text-white truncate">vs ${oppSide.username}</span>
              <span class="text-[11px] font-mono-code text-slate-400">(${oppSide.rating})</span>
            </div>
            <div class="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
              <span class="uppercase font-semibold text-emerald-400/90">${g.time_class || 'chess'}</span>
              <span>•</span>
              <span>${userIsWhite ? 'Белые' : 'Чёрные'}</span>
              <span>•</span>
              <span>${dt}</span>
            </div>
          </div>
          <span class="text-[11px] font-semibold text-emerald-400 shrink-0">Разбор →</span>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.cc-game-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const g = filtered[parseInt(btn.dataset.ccidx, 10)];
        if (g && g.pgn) CP.app.loadAndAnalyzePGN(g.pgn, sourcesState.chessComUser);
      });
    });
  }

  // -------------------------------------------------------------------------
  // 2. LICHESS PUBLIC API (NDJSON)
  // -------------------------------------------------------------------------
  async function fetchLichessUser(rawUsername) {
    const username = rawUsername.trim();
    if (!username) {
      setStatus('lichessStatus', 'Введите никнейм игрока на Lichess.org.', 'error');
      return;
    }

    sourcesState.lichessUser = username;
    setStatus('lichessStatus', `Загружаем профиль и партии ${username} с Lichess...`, 'info');
    $('lichessProfileCard').classList.add('hidden');
    $('lichessControls').classList.add('hidden');

    try {
      const profRes = await fetch(`https://lichess.org/api/user/${encodeURIComponent(username)}`);
      if (!profRes.ok) {
        if (profRes.status === 404) throw new Error(`Игрок «${username}» не найден на Lichess.`);
        throw new Error(`Ошибка Lichess API (${profRes.status}).`);
      }
      const profile = await profRes.json();

      $('lichessProfileCard').classList.remove('hidden');
      $('lichessName').textContent = profile.username || username;
      $('lichessAvatar').textContent = (profile.username || username).slice(0, 2).toUpperCase();
      if (profile.title) {
        $('lichessTitle').textContent = profile.title;
        $('lichessTitle').classList.remove('hidden');
      } else {
        $('lichessTitle').classList.add('hidden');
      }
      const totalGames = profile.count ? profile.count.all : 0;
      const blitzRating = profile.perfs && profile.perfs.blitz ? `Blitz ${profile.perfs.blitz.rating}` : '';
      const rapidRating = profile.perfs && profile.perfs.rapid ? `Rapid ${profile.perfs.rapid.rating}` : '';
      const ratingSummary = [rapidRating, blitzRating].filter(Boolean).join(' • ');
      $('lichessMeta').textContent = ratingSummary ? `${ratingSummary} • Партий: ${totalGames}` : `Всего партий: ${totalGames}`;

      $('lichessControls').classList.remove('hidden');
      $('lichessStatus').classList.add('hidden');

      await fetchLichessGames();
    } catch (err) {
      setStatus('lichessStatus', err.message || 'Не удалось подключиться к Lichess API.', 'error');
    }
  }

  async function fetchLichessGames() {
    const username = sourcesState.lichessUser;
    if (!username) return;
    $('lichessGamesList').innerHTML = '<div class="py-6 text-center text-xs text-slate-400">Загрузка партий с Lichess...</div>';

    const max = parseInt($('lichessMaxSelect').value, 10) || 20;
    const perf = $('lichessPerfFilter').value;
    const params = new URLSearchParams({
      max: String(max),
      pgnInJson: 'true',
      opening: 'true'
    });
    if (perf !== 'all') params.set('perfType', perf);

    try {
      const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params.toString()}`, {
        headers: { Accept: 'application/x-ndjson' }
      });
      if (!res.ok) throw new Error(`Ошибка загрузки партий Lichess (${res.status}).`);
      const text = await res.text();
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
      const games = [];
      for (const line of lines) {
        try {
          const obj = JSON.parse(line);
          if (obj.variant === 'standard' && obj.pgn) games.push(obj);
        } catch (_) {}
      }
      sourcesState.lichessGames = games;
      renderLichessGames();
    } catch (err) {
      $('lichessGamesList').innerHTML = `<div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">${err.message}</div>`;
    }
  }

  function renderLichessGames() {
    const listEl = $('lichessGamesList');
    const games = sourcesState.lichessGames;
    if (games.length === 0) {
      listEl.innerHTML = '<div class="py-5 text-center text-xs text-slate-400">Не найдено стандартных партий для выбранного фильтра.</div>';
      return;
    }

    const uname = sourcesState.lichessUser.toLowerCase();
    listEl.innerHTML = games.map((g, idx) => {
      const wName = (g.players.white.user && g.players.white.user.name) || 'Белые';
      const bName = (g.players.black.user && g.players.black.user.name) || 'Чёрные';
      const userIsWhite = wName.toLowerCase() === uname;
      const oppName = userIsWhite ? bName : wName;
      const oppRating = userIsWhite ? (g.players.black.rating || '—') : (g.players.white.rating || '—');

      let resBadge = { txt: '½', cls: 'bg-slate-700 text-slate-200' };
      if (g.winner) {
        const won = (g.winner === 'white' && userIsWhite) || (g.winner === 'black' && !userIsWhite);
        resBadge = won
          ? { txt: 'W', cls: 'bg-emerald-600/90 text-white' }
          : { txt: 'L', cls: 'bg-rose-600/85 text-white' };
      }

      const dt = g.createdAt ? new Date(g.createdAt).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : '';
      return `
        <button data-liidx="${idx}" class="li-game-btn w-full text-left p-2.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 transition flex items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${resBadge.cls}">${resBadge.txt}</span>
              <span class="text-xs font-semibold text-white truncate">vs ${oppName}</span>
              <span class="text-[11px] font-mono-code text-slate-400">(${oppRating})</span>
            </div>
            <div class="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
              <span class="uppercase font-semibold text-cyan-400/90">${g.speed || 'chess'}</span>
              <span>•</span>
              <span>${userIsWhite ? 'Белые' : 'Чёрные'}</span>
              <span>•</span>
              <span>${dt}</span>
            </div>
          </div>
          <span class="text-[11px] font-semibold text-cyan-400 shrink-0">Разбор →</span>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.li-game-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const g = games[parseInt(btn.dataset.liidx, 10)];
        if (g && g.pgn) {
          CP.app.loadAndAnalyzePGN(g.pgn, sourcesState.lichessUser, g.opening ? g.opening.name : null);
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // 3. DEMO GAMES & TAB SWITCHING
  // -------------------------------------------------------------------------
  function renderDemos() {
    $('demoList').innerHTML = CP.DEMO_GAMES.map(d => `
      <button data-demoid="${d.id}" class="demo-btn w-full text-left p-3 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 transition space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-white">${d.title}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold shrink-0">${d.tag}</span>
        </div>
        <p class="text-[11px] text-slate-400 leading-snug">${d.subtitle}</p>
      </button>
    `).join('');

    document.querySelectorAll('.demo-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const demo = CP.DEMO_GAMES.find(d => d.id === btn.dataset.demoid);
        if (demo) CP.app.loadAndAnalyzePGN(demo.pgn);
      });
    });
  }

  function switchSourceTab(tab) {
    const map = {
      chesscom: ['tabChessCom', 'panelChessCom'],
      lichess: ['tabLichess', 'panelLichess'],
      pgn: ['tabPgn', 'panelPgn'],
      demos: ['tabDemos', 'panelDemos']
    };
    for (const [key, [btnId, panelId]] of Object.entries(map)) {
      const active = key === tab;
      $(panelId).classList.toggle('hidden', !active);
      $(btnId).classList.toggle('border-emerald-500', active);
      $(btnId).classList.toggle('text-emerald-400', active);
      $(btnId).classList.toggle('bg-slate-800/40', active);
      $(btnId).classList.toggle('border-transparent', !active);
      $(btnId).classList.toggle('text-slate-400', !active);
    }
  }

  function bindSourceEvents() {
    $('tabChessCom').addEventListener('click', () => switchSourceTab('chesscom'));
    $('tabLichess').addEventListener('click', () => switchSourceTab('lichess'));
    $('tabPgn').addEventListener('click', () => switchSourceTab('pgn'));
    $('tabDemos').addEventListener('click', () => switchSourceTab('demos'));

    // Chess.com events
    $('fetchUserBtn').addEventListener('click', () => fetchChessComUser($('usernameInput').value));
    $('usernameInput').addEventListener('keydown', e => { if (e.key === 'Enter') fetchChessComUser($('usernameInput').value); });
    document.querySelectorAll('.quick-user-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $('usernameInput').value = btn.dataset.quickuser;
        fetchChessComUser(btn.dataset.quickuser);
      });
    });
    $('archiveSelect').addEventListener('change', e => fetchChessComArchive(e.target.value));
    $('timeClassFilter').addEventListener('change', renderChessComGames);

    // Lichess events
    $('fetchLichessBtn').addEventListener('click', () => fetchLichessUser($('lichessUserInput').value));
    $('lichessUserInput').addEventListener('keydown', e => { if (e.key === 'Enter') fetchLichessUser($('lichessUserInput').value); });
    document.querySelectorAll('.quick-lichess-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $('lichessUserInput').value = btn.dataset.quicklichess;
        fetchLichessUser(btn.dataset.quicklichess);
      });
    });
    $('lichessPerfFilter').addEventListener('change', fetchLichessGames);
    $('lichessMaxSelect').addEventListener('change', fetchLichessGames);

    // PGN events
    $('analyzePgnBtn').addEventListener('click', () => CP.app.loadAndAnalyzePGN($('pgnInput').value));
    $('pgnFileInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $('pgnInput').value = reader.result || '';
        CP.app.loadAndAnalyzePGN($('pgnInput').value);
      };
      reader.readAsText(file);
    });

    renderDemos();
  }

  CP.sources = {
    bindSourceEvents,
    fetchChessComUser,
    fetchLichessUser
  };
})(window.CP);
