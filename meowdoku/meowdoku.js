(() => {
    "use strict";

    // Paleta pastel distinta e acolhedora para até 10 regiões coloridas
    const REGION_COLORS = [
        "#a8d582", // verde maçã pastel
        "#f6d27a", // amarelo manteiga
        "#8ecae6", // azul céu suave
        "#f29cb8", // rosa chiclete pastel
        "#b59be0", // lavanda suave
        "#f4a276", // pêssego/coral
        "#68c3b7", // verde água
        "#7ab87b", // verde folha suave
        "#d8b46c", // caramelo claro
        "#9db8f2"  // azul periwinkle
    ];

    // Capítulos do Modo História (30 níveis progressivos)
    const STORY_CHAPTERS = [
        { id: 1, icon: "☀️", name: "Soneca no Sol",       size: 5,  start: 1,  end: 5  },
        { id: 2, icon: "🌸", name: "Jardim das Flores",   size: 6,  start: 6,  end: 10 },
        { id: 3, icon: "🥐", name: "Padaria dos Miaus",   size: 7,  start: 11, end: 15 },
        { id: 4, icon: "🌙", name: "Telhados ao Luar",    size: 8,  start: 16, end: 20 },
        { id: 5, icon: "🛋️", name: "Castelo de Almofadas", size: 9,  start: 21, end: 25 },
        { id: 6, icon: "👑", name: "Reino dos Gatinhos",  size: 10, start: 26, end: 30 }
    ];

    const TOTAL_STORY_LEVELS = 30;

    // 3 imagens personalizadas de gatinhos (versões otimizadas 256x256)
    const CAT_IMAGES = [
        "gatos/1.png",
        "gatos/2.png",
        "gatos/3.png"
    ];

    // Pré-carrega as imagens dos gatinhos para aparecerem instantaneamente
    CAT_IMAGES.forEach((src) => {
        const img = new Image();
        img.src = src;
    });

    // Estados de uma célula:
    // 0 = vazia, 1 = X branco (nota), 2 = gato confirmado (🐱), 3 = X vermelho (chute errado)
    const CELL_EMPTY = 0;
    const CELL_X = 1;
    const CELL_CAT = 2;
    const CELL_WRONG_X = 3;

    const MAX_LIVES = 3;
    const MAX_HINTS = 3;
    const DOUBLE_TAP_MS = 320;
    const STORAGE_KEY = "meowdoku_story_v1";
    const DEFAULT_HINT_HTML =
        "1 toque marca/apaga <strong>✕</strong> · toque duplo coloca <strong>🐱</strong> · arraste para vários <strong>✕</strong>";

    const state = {
        gameMode: "story",   // "story" | "free"
        storyLevel: 1,       // nível atual no Modo História (1..30)
        unlockedLevel: 1,    // maior nível desbloqueado no Modo História (1..30)
        starsByLevel: {},    // { "1": 3, "2": 2, ... }
        freeSize: 6,         // tamanho escolhido no Modo Livre
        size: 5,
        regions: [],         // matriz N×N com ID da região (0..N-1)
        solution: [],        // array de tamanho N: solution[row] = col do gato
        cells: [],           // matriz N×N com CELL_*
        hintedCells: [],     // matriz N×N booleana (gatos revelados pela dica)
        history: [],         // pilha de snapshots das marcações de X para desfazer
        lives: MAX_LIVES,
        unlimitedLives: false,
        hintsLeft: MAX_HINTS,
        seconds: 0,
        timerId: null,
        completed: false,
        // Controle de clique/arrasto e duplo toque
        isDragging: false,
        dragMode: null,      // "add-x" | "remove-x"
        dragStartCell: null, // { row, col }
        didDragMove: false,
        lastTap: null        // { row, col, time }
    };

    // Elementos DOM
    const boardEl = document.getElementById("meow-board");
    const levelTitleEl = document.getElementById("level-title");
    const boardSizeLabelEl = document.getElementById("board-size-label");
    const catsProgressEl = document.getElementById("cats-progress");
    const livesDisplayEl = document.getElementById("lives-display");
    const timerEl = document.getElementById("timer-display");
    const feedbackBarEl = document.getElementById("feedback-bar");

    const modeTabs = Array.from(document.querySelectorAll(".mode-tab"));
    const storyBannerEl = document.getElementById("story-banner");
    const storyChapterNameEl = document.getElementById("story-chapter-name");
    const storyStarsTotalEl = document.getElementById("story-stars-total");
    const storyProgressFillEl = document.getElementById("story-progress-fill");
    const sizeSelectorEl = document.getElementById("size-selector");
    const sizeButtons = Array.from(document.querySelectorAll(".size-btn"));

    const btnLevels = document.getElementById("btn-levels");
    const btnUndo = document.getElementById("btn-undo");
    const btnHint = document.getElementById("btn-hint");
    const hintCountEl = document.getElementById("hint-count");
    const btnRestart = document.getElementById("btn-restart");
    const btnSecondaryAction = document.getElementById("btn-secondary-action");
    const secondaryActionEmoji = document.getElementById("secondary-action-emoji");
    const secondaryActionText = document.getElementById("secondary-action-text");

    const ruleColorEl = document.getElementById("rule-color");
    const ruleLineEl = document.getElementById("rule-line");
    const ruleTouchEl = document.getElementById("rule-touch");

    const levelsModal = document.getElementById("levels-modal");
    const levelsSubtitleEl = document.getElementById("levels-subtitle");
    const chaptersListEl = document.getElementById("chapters-list");
    const btnCloseLevels = document.getElementById("btn-close-levels");

    const winModal = document.getElementById("win-modal");
    const winStarsEl = document.getElementById("win-stars");
    const winTitleEl = document.getElementById("win-title");
    const winSubtitleEl = document.getElementById("win-subtitle");
    const winTimeEl = document.getElementById("win-time");
    const winLivesEl = document.getElementById("win-lives");
    const btnNextLevel = document.getElementById("btn-next-level");
    const btnCloseWin = document.getElementById("btn-close-win");

    const loseModal = document.getElementById("lose-modal");
    const btnRetryLevel = document.getElementById("btn-retry-level");
    const btnContinueFree = document.getElementById("btn-continue-free");

    // PRNG determinístico (Mulberry32) para que cada fase do Modo História seja fixa e única
    function createSeededRng(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function getChapterForLevel(level) {
        return (
            STORY_CHAPTERS.find((ch) => level >= ch.start && level <= ch.end) ||
            STORY_CHAPTERS[STORY_CHAPTERS.length - 1]
        );
    }

    function getTotalStars() {
        return Object.values(state.starsByLevel).reduce((sum, s) => sum + (Number(s) || 0), 0);
    }

    function getCompletedCount() {
        return Object.keys(state.starsByLevel).length;
    }

    function loadProgress() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (typeof parsed.unlockedLevel === "number") {
                state.unlockedLevel = Math.min(TOTAL_STORY_LEVELS, Math.max(1, parsed.unlockedLevel));
            }
            if (typeof parsed.storyLevel === "number") {
                state.storyLevel = Math.min(state.unlockedLevel, Math.max(1, parsed.storyLevel));
            }
            if (parsed.starsByLevel && typeof parsed.starsByLevel === "object") {
                state.starsByLevel = parsed.starsByLevel;
            }
        } catch (_) {
            // Ignora erro de storage
        }
    }

    function saveProgress() {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    unlockedLevel: state.unlockedLevel,
                    storyLevel: state.storyLevel,
                    starsByLevel: state.starsByLevel
                })
            );
        } catch (_) {
            // Ignora erro de storage
        }
    }

    function shuffle(arr, rng) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // 1) Gera uma colocação válida de N gatos (1 por linha, 1 por coluna, sem se tocar nem na diagonal)
    function generateCatPlacement(n, rng) {
        const cols = Array(n).fill(-1);
        const usedCol = Array(n).fill(false);

        function backtrack(row) {
            if (row === n) return true;
            const candidates = shuffle(Array.from({ length: n }, (_, i) => i), rng);
            for (const c of candidates) {
                if (usedCol[c]) continue;
                if (row > 0 && Math.abs(cols[row - 1] - c) <= 1) continue;
                cols[row] = c;
                usedCol[c] = true;
                if (backtrack(row + 1)) return true;
                usedCol[c] = false;
                cols[row] = -1;
            }
            return false;
        }

        return backtrack(0) ? cols : null;
    }

    // 2) Gera N regiões coloridas contíguas crescendo a partir de cada gato da solução
    function generateRegions(n, solution, rng) {
        const regions = Array.from({ length: n }, () => Array(n).fill(-1));
        const frontiers = Array.from({ length: n }, () => []);
        const dirs = [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1]
        ];

        let remaining = n * n;
        for (let r = 0; r < n; r++) {
            const c = solution[r];
            regions[r][c] = r;
            remaining--;
            for (const [dr, dc] of dirs) {
                const nr = r + dr;
                const nc = c + dc;
                if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
                    frontiers[r].push([nr, nc]);
                }
            }
        }

        const regionSizes = Array(n).fill(1);
        const regionBias = Array.from({ length: n }, () => 0.4 + rng() * 1.6);

        while (remaining > 0) {
            const activeIds = [];
            for (let id = 0; id < n; id++) {
                frontiers[id] = frontiers[id].filter(([r, c]) => regions[r][c] === -1);
                if (frontiers[id].length > 0) activeIds.push(id);
            }
            if (activeIds.length === 0) break;

            let chosenId = activeIds[0];
            let bestScore = -Infinity;
            for (const id of activeIds) {
                const score = rng() * regionBias[id] + (2.5 / (regionSizes[id] + 1));
                if (score > bestScore) {
                    bestScore = score;
                    chosenId = id;
                }
            }

            const f = frontiers[chosenId];
            const pickIdx = Math.floor(rng() * f.length);
            const [pr, pc] = f.splice(pickIdx, 1)[0];

            if (regions[pr][pc] !== -1) continue;
            regions[pr][pc] = chosenId;
            regionSizes[chosenId]++;
            remaining--;

            for (const [dr, dc] of dirs) {
                const nr = pr + dr;
                const nc = pc + dc;
                if (nr >= 0 && nr < n && nc >= 0 && nc < n && regions[nr][nc] === -1) {
                    frontiers[chosenId].push([nr, nc]);
                }
            }
        }

        return regions;
    }

    // 3) Solver exato para garantir que o puzzle possui SOLUÇÃO ÚNICA
    function countSolutions(n, regions, limit = 2) {
        const regionCells = Array.from({ length: n }, () => []);
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                regionCells[regions[r][c]].push([r, c]);
            }
        }

        const regionOrder = Array.from({ length: n }, (_, i) => i).sort(
            (a, b) => regionCells[a].length - regionCells[b].length
        );

        const usedRow = Array(n).fill(false);
        const usedCol = Array(n).fill(false);
        const placed = [];
        let count = 0;

        function canPlace(r, c) {
            if (usedRow[r] || usedCol[c]) return false;
            for (let i = 0; i < placed.length; i++) {
                const [pr, pc] = placed[i];
                if (Math.abs(pr - r) <= 1 && Math.abs(pc - c) <= 1) return false;
            }
            return true;
        }

        function solve(idx) {
            if (idx === n) {
                count++;
                return;
            }

            let bestIdx = idx;
            let bestOpts = null;

            for (let i = idx; i < n; i++) {
                const regId = regionOrder[i];
                const opts = [];
                const list = regionCells[regId];
                for (let j = 0; j < list.length; j++) {
                    const [r, c] = list[j];
                    if (canPlace(r, c)) opts.push(list[j]);
                }
                if (opts.length === 0) return;
                if (!bestOpts || opts.length < bestOpts.length) {
                    bestOpts = opts;
                    bestIdx = i;
                    if (opts.length === 1) break;
                }
            }

            const tmp = regionOrder[idx];
            regionOrder[idx] = regionOrder[bestIdx];
            regionOrder[bestIdx] = tmp;

            for (let k = 0; k < bestOpts.length; k++) {
                const [r, c] = bestOpts[k];
                usedRow[r] = true;
                usedCol[c] = true;
                placed.push([r, c]);
                solve(idx + 1);
                placed.pop();
                usedRow[r] = false;
                usedCol[c] = false;
                if (count >= limit) break;
            }

            regionOrder[bestIdx] = regionOrder[idx];
            regionOrder[idx] = tmp;
        }

        solve(0);
        return count;
    }

    function generateUniquePuzzle(n, rng = Math.random) {
        const maxAttempts = n >= 9 ? 140 : 80;
        let fallback = null;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const solution = generateCatPlacement(n, rng);
            if (!solution) continue;
            const regions = generateRegions(n, solution, rng);
            if (!fallback) fallback = { solution, regions };

            if (countSolutions(n, regions, 2) === 1) {
                const colorPerm = shuffle(Array.from({ length: n }, (_, i) => i), rng);
                const remapped = regions.map((row) => row.map((id) => colorPerm[id]));
                return { solution, regions: remapped };
            }
        }

        return fallback;
    }

    function formatTime(totalSeconds) {
        const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
        const secs = String(totalSeconds % 60).padStart(2, "0");
        return `${mins}:${secs}`;
    }

    function startTimer() {
        stopTimer();
        state.seconds = 0;
        timerEl.textContent = "00:00";
        state.timerId = setInterval(() => {
            if (!state.completed) {
                state.seconds++;
                timerEl.textContent = formatTime(state.seconds);
            }
        }, 1000);
    }

    function stopTimer() {
        if (state.timerId) {
            clearInterval(state.timerId);
            state.timerId = null;
        }
    }

    function pushHistory() {
        state.history.push(state.cells.map((row) => row.slice()));
        if (state.history.length > 80) state.history.shift();
        btnUndo.disabled = state.history.length === 0;
    }

    function setFeedback(text, type = "") {
        feedbackBarEl.innerHTML = text;
        feedbackBarEl.className = "feedback-bar" + (type ? ` ${type}` : "");
    }

    function flashRuleViolations(row, col) {
        ruleColorEl.classList.remove("violated");
        ruleLineEl.classList.remove("violated");
        ruleTouchEl.classList.remove("violated");

        const reg = state.regions[row][col];
        let hitColor = false;
        let hitLine = false;
        let hitTouch = false;

        for (let r = 0; r < state.size; r++) {
            for (let c = 0; c < state.size; c++) {
                if (state.cells[r][c] !== CELL_CAT) continue;
                if (state.regions[r][c] === reg) hitColor = true;
                if (r === row || c === col) hitLine = true;
                if (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1) hitTouch = true;
            }
        }

        ruleColorEl.classList.toggle("violated", hitColor);
        ruleLineEl.classList.toggle("violated", hitLine);
        ruleTouchEl.classList.toggle("violated", hitTouch);

        if (hitTouch) return "Ops! Gatinhos não podem se tocar (nem na diagonal) 😿";
        if (hitColor) return "Ops! Já tem um gatinho nessa cor 😿";
        if (hitLine) return "Ops! Já tem um gatinho nessa linha ou coluna 😿";
        return "Ops! O gatinho não está nessa casinha 😿";
    }

    function resetRuleHighlights() {
        ruleColorEl.classList.remove("violated");
        ruleLineEl.classList.remove("violated");
        ruleTouchEl.classList.remove("violated");
    }

    function updateLivesUI() {
        const fishes = livesDisplayEl.querySelectorAll(".fish");
        fishes.forEach((fish, idx) => {
            fish.classList.toggle("lost", !state.unlimitedLives && idx >= state.lives);
        });
        livesDisplayEl.setAttribute(
            "aria-label",
            state.unlimitedLives
                ? "Modo livre sem limite de peixinhos"
                : `${state.lives} de ${MAX_LIVES} peixinhos restantes`
        );
    }

    function loseLife(reasonText) {
        if (state.unlimitedLives) {
            setFeedback(reasonText, "error");
            return;
        }
        state.lives = Math.max(0, state.lives - 1);
        updateLivesUI();
        setFeedback(reasonText, "error");

        if (state.lives === 0) {
            stopTimer();
            loseModal.hidden = false;
        }
    }

    function updateStoryHeaderUI() {
        const isStory = state.gameMode === "story";

        modeTabs.forEach((tab) => {
            const active = tab.dataset.mode === state.gameMode;
            tab.classList.toggle("active", active);
            tab.setAttribute("aria-selected", String(active));
        });

        storyBannerEl.hidden = !isStory;
        sizeSelectorEl.hidden = isStory;

        if (isStory) {
            const chapter = getChapterForLevel(state.storyLevel);
            levelTitleEl.textContent = `Nível ${state.storyLevel}`;
            boardSizeLabelEl.textContent = `Cap. ${chapter.id} · ${chapter.name} · ${chapter.size}×${chapter.size}`;
            storyChapterNameEl.textContent = `${chapter.icon} Cap. ${chapter.id}: ${chapter.name}`;
            storyStarsTotalEl.textContent = `⭐ ${getTotalStars()}/${TOTAL_STORY_LEVELS * 3}`;

            const pct = Math.round((getCompletedCount() / TOTAL_STORY_LEVELS) * 100);
            storyProgressFillEl.style.width = `${pct}%`;

            secondaryActionEmoji.textContent = "🗺️";
            secondaryActionText.textContent = "Fases";
            btnSecondaryAction.title = "Abrir mapa de fases";
            btnSecondaryAction.setAttribute("aria-label", "Abrir mapa de fases");
        } else {
            levelTitleEl.textContent = "Modo Livre";
            boardSizeLabelEl.textContent = `Tabuleiro ${state.freeSize} × ${state.freeSize}`;

            sizeButtons.forEach((btn) => {
                btn.classList.toggle("active", Number(btn.dataset.size) === state.freeSize);
            });

            secondaryActionEmoji.textContent = "✨";
            secondaryActionText.textContent = "Nova";
            btnSecondaryAction.title = "Gerar nova fase aleatória";
            btnSecondaryAction.setAttribute("aria-label", "Gerar nova fase");
        }
    }

    function renderLevelsModal() {
        const totalStars = getTotalStars();
        const done = getCompletedCount();
        levelsSubtitleEl.textContent = `${done}/${TOTAL_STORY_LEVELS} fases concluídas · ⭐ ${totalStars}/${TOTAL_STORY_LEVELS * 3}`;

        chaptersListEl.innerHTML = "";
        STORY_CHAPTERS.forEach((chapter) => {
            const card = document.createElement("div");
            card.className = "chapter-card";

            const head = document.createElement("div");
            head.className = "chapter-head";
            head.innerHTML = `
                <span class="chapter-title">${chapter.icon} Cap. ${chapter.id} · ${chapter.name}</span>
                <span class="chapter-size">${chapter.size}×${chapter.size}</span>
            `;
            card.appendChild(head);

            const grid = document.createElement("div");
            grid.className = "chapter-levels-grid";

            for (let lvl = chapter.start; lvl <= chapter.end; lvl++) {
                const unlocked = lvl <= state.unlockedLevel;
                const stars = Number(state.starsByLevel[String(lvl)]) || 0;
                const isCurrent = state.gameMode === "story" && state.storyLevel === lvl;

                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "level-node";
                if (!unlocked) btn.classList.add("locked");
                else if (isCurrent) btn.classList.add("current");
                else if (stars > 0) btn.classList.add("completed");

                btn.disabled = !unlocked;
                btn.setAttribute(
                    "aria-label",
                    unlocked
                        ? `Nível ${lvl}${stars > 0 ? `, ${stars} estrelas` : ""}`
                        : `Nível ${lvl} bloqueado`
                );

                const starsText = !unlocked
                    ? "🔒"
                    : stars > 0
                        ? "⭐".repeat(stars)
                        : isCurrent
                            ? "🐾"
                            : "·";

                btn.innerHTML = `
                    <span class="level-node-num">${lvl}</span>
                    <span class="level-node-stars">${starsText}</span>
                `;

                if (unlocked) {
                    btn.addEventListener("click", () => {
                        levelsModal.hidden = true;
                        state.gameMode = "story";
                        startStoryLevel(lvl);
                    });
                }

                grid.appendChild(btn);
            }

            card.appendChild(grid);
            chaptersListEl.appendChild(card);
        });
    }

    function openLevelsModal() {
        renderLevelsModal();
        levelsModal.hidden = false;
    }

    function buildBoardDOM() {
        const n = state.size;
        boardEl.style.setProperty("--grid-size", String(n));
        boardEl.innerHTML = "";

        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                const cell = document.createElement("button");
                cell.type = "button";
                cell.className = "meow-cell";
                cell.dataset.row = String(r);
                cell.dataset.col = String(c);
                cell.setAttribute("role", "gridcell");
                cell.style.setProperty("--region-color", REGION_COLORS[state.regions[r][c] % REGION_COLORS.length]);

                const mark = document.createElement("span");
                mark.className = "cell-mark";
                cell.appendChild(mark);

                cell.addEventListener("pointerdown", (e) => {
                    if (e.button === 2) return;
                    e.preventDefault();
                    onCellPointerDown(r, c);
                });

                cell.addEventListener("pointerenter", () => {
                    onCellPointerEnter(r, c);
                });

                cell.addEventListener("contextmenu", (e) => {
                    e.preventDefault();
                    tryPlaceCatDirect(r, c);
                });

                boardEl.appendChild(cell);
            }
        }
    }

    boardEl.addEventListener("pointermove", (e) => {
        if (!state.isDragging) return;
        const target = document.elementFromPoint(e.clientX, e.clientY);
        const cell = target ? target.closest(".meow-cell") : null;
        if (!cell) return;
        const r = Number(cell.dataset.row);
        const c = Number(cell.dataset.col);
        onCellPointerEnter(r, c);
    });

    function finishPointerInteraction() {
        if (!state.isDragging) return;

        // Se arrastou para outra célula, não conta como início de duplo toque
        if (state.didDragMove) {
            state.lastTap = null;
        }

        state.isDragging = false;
        state.dragMode = null;
        state.dragStartCell = null;
        state.didDragMove = false;
    }

    window.addEventListener("pointerup", finishPointerInteraction);
    window.addEventListener("pointercancel", () => {
        state.isDragging = false;
        state.dragMode = null;
        state.dragStartCell = null;
        state.didDragMove = false;
        state.lastTap = null;
    });

    function onCellPointerDown(row, col) {
        if (state.completed) return;

        const current = state.cells[row][col];
        if (current === CELL_CAT || current === CELL_WRONG_X) return;

        const now = Date.now();
        const isDoubleTap = Boolean(
            state.lastTap &&
            state.lastTap.row === row &&
            state.lastTap.col === col &&
            now - state.lastTap.time <= DOUBLE_TAP_MS
        );

        // Clique/toque duplo rápido na mesma célula: tenta colocar o gatinho!
        if (isDoubleTap) {
            state.lastTap = null;
            state.isDragging = false;
            state.dragMode = null;
            state.dragStartCell = null;
            state.didDragMove = false;
            placeCatAt(row, col);
            return;
        }

        // Registra este toque para detectar eventual duplo toque
        state.lastTap = { row, col, time: now };

        if (current === CELL_EMPTY) {
            // 1 toque em vazia: marca X (e arrastar marca mais X)
            pushHistory();
            state.cells[row][col] = CELL_X;
            state.isDragging = true;
            state.dragMode = "add-x";
            state.dragStartCell = { row, col };
            state.didDragMove = false;
            renderBoard();
        } else if (current === CELL_X) {
            // 1 toque em X: desmarca o X (e arrastar apaga mais X)
            pushHistory();
            state.cells[row][col] = CELL_EMPTY;
            state.isDragging = true;
            state.dragMode = "remove-x";
            state.dragStartCell = { row, col };
            state.didDragMove = false;
            renderBoard();
        }
    }

    function onCellPointerEnter(row, col) {
        if (!state.isDragging || state.completed) return;

        const start = state.dragStartCell;
        const isDifferentCell = start && (start.row !== row || start.col !== col);
        if (isDifferentCell) {
            state.didDragMove = true;
            state.lastTap = null;
        }

        if (state.dragMode === "add-x") {
            if (state.cells[row][col] === CELL_EMPTY) {
                state.cells[row][col] = CELL_X;
                renderBoard();
            }
        } else if (state.dragMode === "remove-x") {
            if (state.cells[row][col] === CELL_X) {
                state.cells[row][col] = CELL_EMPTY;
                renderBoard();
            }
        }
    }

    function tryPlaceCatDirect(row, col) {
        if (state.completed) return;
        const current = state.cells[row][col];
        if (current === CELL_CAT || current === CELL_WRONG_X) return;
        placeCatAt(row, col);
    }

    function placeCatAt(row, col) {
        const isCorrectSpot = state.solution[row] === col;

        if (isCorrectSpot) {
            state.cells[row][col] = CELL_CAT;
            resetRuleHighlights();
            setFeedback("Achou um gatinho! 🐱✨", "success");
            renderBoard();
            checkVictory();
        } else {
            state.cells[row][col] = CELL_WRONG_X;
            const reason = flashRuleViolations(row, col);
            renderBoard({ row, col });
            loseLife(reason);
        }
    }

    function countFoundCats() {
        let count = 0;
        for (let r = 0; r < state.size; r++) {
            for (let c = 0; c < state.size; c++) {
                if (state.cells[r][c] === CELL_CAT) count++;
            }
        }
        return count;
    }

    function calculateEarnedStars() {
        if (state.unlimitedLives) return 1;
        if (state.lives >= 3) return 3;
        if (state.lives === 2) return 2;
        return 1;
    }

    function checkVictory() {
        if (countFoundCats() !== state.size) return;

        state.completed = true;
        stopTimer();

        const earnedStars = calculateEarnedStars();
        winStarsEl.textContent = "⭐".repeat(earnedStars);
        winStarsEl.setAttribute("aria-label", `${earnedStars} estrelas`);
        winTimeEl.textContent = formatTime(state.seconds);
        winLivesEl.textContent = state.unlimitedLives ? "Livre" : `${state.lives}/${MAX_LIVES}`;

        if (state.gameMode === "story") {
            const key = String(state.storyLevel);
            const prevBest = Number(state.starsByLevel[key]) || 0;
            if (earnedStars > prevBest) {
                state.starsByLevel[key] = earnedStars;
            }

            const hasNext = state.storyLevel < TOTAL_STORY_LEVELS;
            if (hasNext && state.storyLevel + 1 > state.unlockedLevel) {
                state.unlockedLevel = state.storyLevel + 1;
            }
            saveProgress();
            updateStoryHeaderUI();

            const chapter = getChapterForLevel(state.storyLevel);
            if (!hasNext) {
                winTitleEl.textContent = "Rainha do Meowdoku! 👑";
                winSubtitleEl.textContent = "Você zerou todos os 30 níveis do Modo História! Parabéns, amor! 💕";
                btnNextLevel.querySelector("span").textContent = "Ver Mapa de Fases 🗺️";
            } else {
                const nextChapter = getChapterForLevel(state.storyLevel + 1);
                const unlockedNewChapter = nextChapter.id !== chapter.id;
                winTitleEl.textContent = unlockedNewChapter
                    ? `Capítulo ${chapter.id} concluído! 🎉`
                    : "Miau-ravilhoso!";
                winSubtitleEl.textContent = unlockedNewChapter
                    ? `Você desbloqueou o Cap. ${nextChapter.id}: ${nextChapter.name} (${nextChapter.size}×${nextChapter.size})! 💕`
                    : `Nível ${state.storyLevel} completo! Pronto para o Nível ${state.storyLevel + 1}? 💕`;
                btnNextLevel.querySelector("span").textContent = `Próximo Nível (${state.storyLevel + 1}) →`;
            }
        } else {
            winTitleEl.textContent = "Miau-ravilhoso!";
            winSubtitleEl.textContent = `Você completou o tabuleiro ${state.size}×${state.size} no Modo Livre! 💕`;
            btnNextLevel.querySelector("span").textContent = "Nova Fase Aleatória ✨";
        }

        winModal.hidden = false;
    }

    function renderBoard(wrongAnimCell = null) {
        const n = state.size;
        const cells = boardEl.querySelectorAll(".meow-cell");

        cells.forEach((cellEl) => {
            const r = Number(cellEl.dataset.row);
            const c = Number(cellEl.dataset.col);
            const val = state.cells[r][c];
            const mark = cellEl.querySelector(".cell-mark");

            cellEl.classList.toggle("is-x", val === CELL_X);
            cellEl.classList.toggle("is-cat", val === CELL_CAT);
            cellEl.classList.toggle("is-wrong-x", val === CELL_WRONG_X);
            cellEl.classList.toggle("is-hint", state.hintedCells[r][c]);

            if (val === CELL_CAT) {
                const catSrc = CAT_IMAGES[(r + state.storyLevel) % CAT_IMAGES.length];
                let img = mark.querySelector("img.cat-cell-img");
                if (!img) {
                    mark.textContent = "";
                    img = document.createElement("img");
                    img.className = "cat-cell-img";
                    img.alt = "Gatinho";
                    img.draggable = false;
                    img.decoding = "async";
                    mark.appendChild(img);
                }
                if (img.getAttribute("src") !== catSrc) {
                    img.setAttribute("src", catSrc);
                }
            } else if (val === CELL_X || val === CELL_WRONG_X) {
                mark.textContent = "✕";
            } else {
                mark.textContent = "";
            }

            if (wrongAnimCell && wrongAnimCell.row === r && wrongAnimCell.col === c) {
                cellEl.classList.remove("just-wrong");
                void cellEl.offsetWidth;
                cellEl.classList.add("just-wrong");
            }

            const stateLabel =
                val === CELL_CAT
                    ? "gatinho encontrado"
                    : val === CELL_WRONG_X
                        ? "erro, sem gatinho"
                        : val === CELL_X
                            ? "marcado X"
                            : "vazio";
            cellEl.setAttribute("aria-label", `Linha ${r + 1}, coluna ${c + 1}, ${stateLabel}`);
        });

        catsProgressEl.textContent = `${countFoundCats()}/${n}`;
        hintCountEl.textContent = String(state.hintsLeft);
        btnHint.disabled = state.completed || state.hintsLeft <= 0;
        btnUndo.disabled = state.completed || state.history.length === 0;
    }

    function useHint() {
        if (state.completed || state.hintsLeft <= 0) return;

        const missing = [];
        for (let r = 0; r < state.size; r++) {
            const c = state.solution[r];
            if (state.cells[r][c] !== CELL_CAT) {
                missing.push({ r, c });
            }
        }
        if (missing.length === 0) return;

        const pick = missing[Math.floor(Math.random() * missing.length)];
        state.cells[pick.r][pick.c] = CELL_CAT;
        state.hintedCells[pick.r][pick.c] = true;
        state.hintsLeft--;

        resetRuleHighlights();
        setFeedback("Dica aplicada! Um gatinho apareceu no lugar certinho 💡🐱", "success");
        renderBoard();
        checkVictory();
    }

    function undoMove() {
        if (state.completed || state.history.length === 0) return;
        const prev = state.history.pop();
        for (let r = 0; r < state.size; r++) {
            for (let c = 0; c < state.size; c++) {
                if (state.cells[r][c] !== CELL_CAT && state.cells[r][c] !== CELL_WRONG_X) {
                    state.cells[r][c] = prev[r][c] === CELL_X ? CELL_X : CELL_EMPTY;
                }
            }
        }
        resetRuleHighlights();
        setFeedback("Marcação desfeita ↩️", "");
        renderBoard();
    }

    function restartCurrentPuzzle() {
        winModal.hidden = true;
        loseModal.hidden = true;
        const n = state.size;
        state.cells = Array.from({ length: n }, () => Array(n).fill(CELL_EMPTY));
        state.hintedCells = Array.from({ length: n }, () => Array(n).fill(false));
        state.history = [];
        state.lives = MAX_LIVES;
        state.unlimitedLives = false;
        state.hintsLeft = MAX_HINTS;
        state.completed = false;

        resetRuleHighlights();
        updateLivesUI();
        setFeedback(DEFAULT_HINT_HTML);
        startTimer();
        renderBoard();
    }

    function startStoryLevel(level) {
        const clamped = Math.min(state.unlockedLevel, Math.max(1, level));
        state.gameMode = "story";
        state.storyLevel = clamped;
        saveProgress();

        const chapter = getChapterForLevel(clamped);
        state.size = chapter.size;

        // Seed determinística por nível: cada nível do Modo História é sempre o mesmo desafio
        const rng = createSeededRng(20260831 + clamped * 7919);
        const puzzle = generateUniquePuzzle(state.size, rng);
        state.solution = puzzle.solution;
        state.regions = puzzle.regions;

        updateStoryHeaderUI();
        buildBoardDOM();
        restartCurrentPuzzle();
    }

    function startFreeGame(size = state.freeSize) {
        state.gameMode = "free";
        state.freeSize = size;
        state.size = size;

        const puzzle = generateUniquePuzzle(size, Math.random);
        state.solution = puzzle.solution;
        state.regions = puzzle.regions;

        updateStoryHeaderUI();
        buildBoardDOM();
        restartCurrentPuzzle();
    }

    // Event listeners
    modeTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            const targetMode = tab.dataset.mode;
            if (targetMode === state.gameMode) return;
            if (targetMode === "story") {
                startStoryLevel(state.storyLevel);
            } else {
                startFreeGame(state.freeSize);
            }
        });
    });

    sizeButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const size = Number(btn.dataset.size);
            if (size >= 5 && size <= 10) {
                startFreeGame(size);
            }
        });
    });

    btnLevels.addEventListener("click", openLevelsModal);
    btnCloseLevels.addEventListener("click", () => {
        levelsModal.hidden = true;
    });
    levelsModal.addEventListener("click", (e) => {
        if (e.target === levelsModal) levelsModal.hidden = true;
    });

    btnUndo.addEventListener("click", undoMove);
    btnHint.addEventListener("click", useHint);
    btnRestart.addEventListener("click", restartCurrentPuzzle);

    btnSecondaryAction.addEventListener("click", () => {
        if (state.gameMode === "story") {
            openLevelsModal();
        } else {
            startFreeGame(state.freeSize);
        }
    });

    btnNextLevel.addEventListener("click", () => {
        winModal.hidden = true;
        if (state.gameMode === "story") {
            if (state.storyLevel < TOTAL_STORY_LEVELS) {
                startStoryLevel(state.storyLevel + 1);
            } else {
                openLevelsModal();
            }
        } else {
            startFreeGame(state.freeSize);
        }
    });

    btnCloseWin.addEventListener("click", () => {
        winModal.hidden = true;
    });

    btnRetryLevel.addEventListener("click", restartCurrentPuzzle);

    btnContinueFree.addEventListener("click", () => {
        state.unlimitedLives = true;
        loseModal.hidden = true;
        updateLivesUI();
        setFeedback("Modo livre ativado! Pode continuar sem limite de peixinhos 💕");
        state.timerId = setInterval(() => {
            if (!state.completed) {
                state.seconds++;
                timerEl.textContent = formatTime(state.seconds);
            }
        }, 1000);
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            levelsModal.hidden = true;
            winModal.hidden = true;
            loseModal.hidden = true;
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            undoMove();
        }
    });

    // Inicialização no Modo História
    loadProgress();
    startStoryLevel(state.storyLevel);
})();
