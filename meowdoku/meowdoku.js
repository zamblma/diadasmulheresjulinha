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

    // Estados de uma célula:
    // 0 = vazia, 1 = X branco (nota), 2 = gato confirmado (🐱), 3 = X vermelho (chute errado)
    const CELL_EMPTY = 0;
    const CELL_X = 1;
    const CELL_CAT = 2;
    const CELL_WRONG_X = 3;

    const MAX_LIVES = 3;
    const MAX_HINTS = 3;
    const STORAGE_KEY = "meowdoku_progress_v2";
    const DEFAULT_HINT_HTML =
        "1 toque marca <strong>✕</strong> · 2 toques coloca <strong>🐱</strong> · arraste para marcar ou apagar <strong>✕</strong>";

    const state = {
        level: 1,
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
        // Controle de clique/arrasto
        isDragging: false,
        dragMode: null,      // "add-x" | "remove-x"
        dragStartCell: null, // { row, col }
        didDragMove: false
    };

    // Elementos DOM
    const boardEl = document.getElementById("meow-board");
    const levelTitleEl = document.getElementById("level-title");
    const boardSizeLabelEl = document.getElementById("board-size-label");
    const catsProgressEl = document.getElementById("cats-progress");
    const livesDisplayEl = document.getElementById("lives-display");
    const timerEl = document.getElementById("timer-display");
    const feedbackBarEl = document.getElementById("feedback-bar");
    const btnUndo = document.getElementById("btn-undo");
    const btnHint = document.getElementById("btn-hint");
    const hintCountEl = document.getElementById("hint-count");
    const btnRestart = document.getElementById("btn-restart");
    const btnNew = document.getElementById("btn-new");
    const sizeButtons = Array.from(document.querySelectorAll(".size-btn"));

    const ruleColorEl = document.getElementById("rule-color");
    const ruleLineEl = document.getElementById("rule-line");
    const ruleTouchEl = document.getElementById("rule-touch");

    const winModal = document.getElementById("win-modal");
    const winSubtitleEl = document.getElementById("win-subtitle");
    const winTimeEl = document.getElementById("win-time");
    const winLivesEl = document.getElementById("win-lives");
    const btnNextLevel = document.getElementById("btn-next-level");
    const btnCloseWin = document.getElementById("btn-close-win");

    const loseModal = document.getElementById("lose-modal");
    const btnRetryLevel = document.getElementById("btn-retry-level");
    const btnContinueFree = document.getElementById("btn-continue-free");

    function loadProgress() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (typeof parsed.level === "number" && parsed.level >= 1) {
                state.level = parsed.level;
            }
        } catch (_) {
            // Ignora erro de storage
        }
    }

    function saveProgress() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ level: state.level }));
        } catch (_) {
            // Ignora erro de storage
        }
    }

    function sizeForLevel(level) {
        if (level <= 2) return 5;
        if (level <= 4) return 6;
        if (level <= 7) return 7;
        if (level <= 11) return 8;
        if (level <= 14) return 9;
        return 10;
    }

    function shuffle(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    // 1) Gera uma colocação válida de N gatos (1 por linha, 1 por coluna, sem se tocar nem na diagonal)
    function generateCatPlacement(n) {
        const cols = Array(n).fill(-1);
        const usedCol = Array(n).fill(false);

        function backtrack(row) {
            if (row === n) return true;
            const candidates = shuffle(Array.from({ length: n }, (_, i) => i));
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
    function generateRegions(n, solution) {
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
        const regionBias = Array.from({ length: n }, () => 0.4 + Math.random() * 1.6);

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
                const score = Math.random() * regionBias[id] + (2.5 / (regionSizes[id] + 1));
                if (score > bestScore) {
                    bestScore = score;
                    chosenId = id;
                }
            }

            const f = frontiers[chosenId];
            const pickIdx = Math.floor(Math.random() * f.length);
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

    function generateUniquePuzzle(n) {
        const maxAttempts = n >= 9 ? 140 : 80;
        let fallback = null;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const solution = generateCatPlacement(n);
            if (!solution) continue;
            const regions = generateRegions(n, solution);
            if (!fallback) fallback = { solution, regions };

            if (countSolutions(n, regions, 2) === 1) {
                const colorPerm = shuffle(Array.from({ length: n }, (_, i) => i));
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

    // Arrastar o dedo no celular (touch) ou mouse no PC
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

        // Se começou em uma célula com X branco e soltou sem arrastar, tenta colocar o gatinho!
        if (state.dragMode === "remove-x" && !state.didDragMove && state.dragStartCell) {
            const { row, col } = state.dragStartCell;
            if (state.cells[row][col] === CELL_X) {
                placeCatAt(row, col);
            }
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
    });

    function onCellPointerDown(row, col) {
        if (state.completed) return;

        const current = state.cells[row][col];

        // Gatinhos já encontrados e X vermelhos ficam travados
        if (current === CELL_CAT || current === CELL_WRONG_X) {
            return;
        }

        if (current === CELL_EMPTY) {
            pushHistory();
            state.cells[row][col] = CELL_X;
            state.isDragging = true;
            state.dragMode = "add-x";
            state.dragStartCell = { row, col };
            state.didDragMove = false;
            renderBoard();
        } else if (current === CELL_X) {
            state.isDragging = true;
            state.dragMode = "remove-x";
            state.dragStartCell = { row, col };
            state.didDragMove = false;
        }
    }

    function onCellPointerEnter(row, col) {
        if (!state.isDragging || state.completed) return;

        const start = state.dragStartCell;
        const isDifferentCell = start && (start.row !== row || start.col !== col);

        if (state.dragMode === "add-x") {
            if (isDifferentCell) state.didDragMove = true;
            if (state.cells[row][col] === CELL_EMPTY) {
                state.cells[row][col] = CELL_X;
                renderBoard();
            }
        } else if (state.dragMode === "remove-x") {
            if (!isDifferentCell && !state.didDragMove) return;

            if (!state.didDragMove && start) {
                state.didDragMove = true;
                pushHistory();
                if (state.cells[start.row][start.col] === CELL_X) {
                    state.cells[start.row][start.col] = CELL_EMPTY;
                }
            }

            if (state.cells[row][col] === CELL_X) {
                state.cells[row][col] = CELL_EMPTY;
            }
            renderBoard();
        }
    }

    // Clique direito no PC tenta colocar o gatinho direto
    function tryPlaceCatDirect(row, col) {
        if (state.completed) return;
        const current = state.cells[row][col];
        if (current === CELL_CAT || current === CELL_WRONG_X) return;
        placeCatAt(row, col);
    }

    // Validação direta contra a solução única da fase (igual ao Meowdoku original!)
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

    function checkVictory() {
        if (countFoundCats() === state.size) {
            state.completed = true;
            stopTimer();
            winSubtitleEl.textContent = `Você encontrou todos os gatinhos do Nível ${state.level} (${state.size}×${state.size})! 💕`;
            winTimeEl.textContent = formatTime(state.seconds);
            winLivesEl.textContent = state.unlimitedLives ? "Livre" : `${state.lives}/${MAX_LIVES}`;
            winModal.hidden = false;
        }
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
                mark.textContent = "🐱";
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

    // Desfaz marcações de X branco, preservando gatos já encontrados e X vermelhos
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

    function startLevel(customSize = null) {
        winModal.hidden = true;
        loseModal.hidden = true;

        const n = customSize || sizeForLevel(state.level);
        state.size = n;

        const puzzle = generateUniquePuzzle(n);
        state.solution = puzzle.solution;
        state.regions = puzzle.regions;

        levelTitleEl.textContent = `Nível ${state.level}`;
        boardSizeLabelEl.textContent = `${n} × ${n}`;

        sizeButtons.forEach((btn) => {
            btn.classList.toggle("active", Number(btn.dataset.size) === n);
        });

        buildBoardDOM();
        restartCurrentPuzzle();
    }

    // Event listeners
    btnUndo.addEventListener("click", undoMove);
    btnHint.addEventListener("click", useHint);
    btnRestart.addEventListener("click", restartCurrentPuzzle);
    btnNew.addEventListener("click", () => startLevel(state.size));

    btnNextLevel.addEventListener("click", () => {
        state.level++;
        saveProgress();
        startLevel();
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

    sizeButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const size = Number(btn.dataset.size);
            if (size >= 5 && size <= 10) {
                startLevel(size);
            }
        });
    });

    document.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            undoMove();
        }
    });

    // Inicialização
    loadProgress();
    startLevel();
})();
