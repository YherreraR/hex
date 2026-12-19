package com.example.hex.viewmodel

import android.app.Application
import android.media.AudioManager
import android.media.ToneGenerator
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.hex.data.AppDatabase
import com.example.hex.data.GameEntity
import com.example.hex.data.GameRepository
import com.example.hex.data.GameStats
import com.example.hex.logic.HexAi
import com.example.hex.logic.HexEngine
import com.example.hex.model.AiDifficulty
import com.example.hex.model.BoardTheme
import com.example.hex.model.GameMode
import com.example.hex.model.GameState
import com.example.hex.model.HexCell
import com.example.hex.model.Move
import com.example.hex.model.Player
import com.example.hex.model.opponent
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

class HexViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: GameRepository = GameRepository(
        AppDatabase.getDatabase(application).gameDao()
    )

    private val _uiState = MutableStateFlow(GameState())
    val uiState: StateFlow<GameState> = _uiState.asStateFlow()

    val gameHistory: StateFlow<List<GameEntity>> = repository.allRecords
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = emptyList()
        )

    val gameStats: StateFlow<GameStats> = repository.stats
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = GameStats(0, 0, 0, 0, 0, null)
        )

    private var timerJob: Job? = null
    private var aiJob: Job? = null
    private var toneGenerator: ToneGenerator? = null

    init {
        try {
            toneGenerator = ToneGenerator(AudioManager.STREAM_MUSIC, 60)
        } catch (_: Exception) {
            toneGenerator = null
        }
        startTimer()
    }

    private fun startTimer() {
        timerJob?.cancel()
        timerJob = viewModelScope.launch {
            while (true) {
                delay(1000)
                _uiState.update { state ->
                    if (!state.isGameOver && state.board.isNotEmpty()) {
                        state.copy(elapsedTimeSeconds = state.elapsedTimeSeconds + 1)
                    } else {
                        state
                    }
                }
            }
        }
    }

    fun startNewGame(
        boardSize: Int = _uiState.value.boardSize,
        gameMode: GameMode = _uiState.value.gameMode,
        aiDifficulty: AiDifficulty = _uiState.value.aiDifficulty
    ) {
        aiJob?.cancel()
        _uiState.update {
            GameState(
                boardSize = boardSize,
                gameMode = gameMode,
                aiDifficulty = aiDifficulty,
                aiPlayer = Player.PLAYER_2,
                theme = it.theme,
                showCoordinates = it.showCoordinates,
                soundEnabled = it.soundEnabled,
                startTimeMs = System.currentTimeMillis()
            )
        }
    }

    fun makeMove(cell: HexCell) {
        val state = _uiState.value
        if (state.gameMode == GameMode.VS_AI && state.currentPlayer == state.aiPlayer) return
        applyMove(cell)
    }

    private fun applyMove(cell: HexCell) {
        val state = _uiState.value
        if (state.isGameOver || state.board.containsKey(cell)) return

        val currentPlayer = state.currentPlayer
        val newBoard = state.board.toMutableMap()
        newBoard[cell] = currentPlayer

        val moveNumber = state.movesHistory.size + 1
        val newMove = Move(cell, currentPlayer, moveNumber)
        val newHistory = state.movesHistory + newMove

        playTone(ToneGenerator.TONE_PROP_BEEP)

        // Check for Win: connecting one side of the rhombus to its opposite side
        val winningPath = HexEngine.checkWin(newBoard, state.boardSize, currentPlayer)

        if (winningPath != null) {
            // Player won!
            playTone(ToneGenerator.TONE_CDMA_HIGH_PBX_L)
            _uiState.update {
                it.copy(
                    board = newBoard,
                    winner = currentPlayer,
                    winningPath = winningPath,
                    isGameOver = true,
                    lastMove = cell,
                    movesHistory = newHistory,
                    redoStack = emptyList(),
                    aiHintCell = null
                )
            }
            saveMatchResult(currentPlayer, newHistory.size)
        } else {
            // Next turn
            val nextPlayer = currentPlayer.opponent()
            _uiState.update {
                it.copy(
                    board = newBoard,
                    currentPlayer = nextPlayer,
                    lastMove = cell,
                    movesHistory = newHistory,
                    redoStack = emptyList(),
                    aiHintCell = null
                )
            }

            // Trigger AI move if VS_AI
            if (state.gameMode == GameMode.VS_AI && nextPlayer == state.aiPlayer) {
                triggerAiMove()
            }
        }
    }

    private fun triggerAiMove() {
        aiJob?.cancel()
        aiJob = viewModelScope.launch {
            delay(450) // Thinking delay
            val currentState = _uiState.value
            if (currentState.isGameOver || currentState.currentPlayer != currentState.aiPlayer) return@launch

            // Check if Pie rule swap should be evaluated by AI
            if (HexEngine.canUsePieRule(currentState.movesHistory.size, currentState.pieRuleEnabled, currentState.pieRuleUsed)) {
                val p1FirstMove = currentState.lastMove
                if (p1FirstMove != null) {
                    val centerR = currentState.boardSize / 2
                    val centerC = currentState.boardSize / 2
                    val distToCenter = Math.hypot((p1FirstMove.row - centerR).toDouble(), (p1FirstMove.col - centerC).toDouble())
                    // If P1 made a strong central opening move, AI chooses to SWAP!
                    if (distToCenter <= 1.5) {
                        triggerPieRuleSwap()
                        return@launch
                    }
                }
            }

            val bestMove = HexAi.findBestMove(
                board = currentState.board,
                size = currentState.boardSize,
                aiPlayer = currentState.aiPlayer,
                difficulty = currentState.aiDifficulty,
                movesCount = currentState.movesHistory.size
            )
            applyMove(bestMove)
        }
    }

    fun triggerPieRuleSwap() {
        val state = _uiState.value
        if (!HexEngine.canUsePieRule(state.movesHistory.size, state.pieRuleEnabled, state.pieRuleUsed)) return
        aiJob?.cancel()

        val p1Move = state.movesHistory.firstOrNull() ?: return
        val newBoard = mutableMapOf<HexCell, Player>()
        // Player 2 steals Player 1's stone on the cell!
        newBoard[p1Move.cell] = Player.PLAYER_2

        playTone(ToneGenerator.TONE_PROP_ACK)

        _uiState.update {
            it.copy(
                board = newBoard,
                currentPlayer = Player.PLAYER_1, // Turn goes back to Player 1!
                pieRuleUsed = true,
                movesHistory = listOf(
                    p1Move.copy(player = Player.PLAYER_2, isSwap = true)
                ),
                redoStack = emptyList(),
                lastMove = p1Move.cell,
                aiHintCell = null
            )
        }
    }

    fun undoMove() {
        val state = _uiState.value
        if (state.movesHistory.isEmpty()) return
        aiJob?.cancel()

        // In VS_AI mode, undo back to the human player's previous turn when possible
        val undoCount = if (
            state.gameMode == GameMode.VS_AI &&
            state.movesHistory.size >= 2 &&
            state.movesHistory.last().player == state.aiPlayer
        ) 2 else 1

        val historyToKeep = state.movesHistory.dropLast(undoCount)
        val undoneMoves = state.movesHistory.takeLast(undoCount)

        val newBoard = mutableMapOf<HexCell, Player>()
        for (m in historyToKeep) {
            newBoard[m.cell] = m.player
        }

        val lastCell = historyToKeep.lastOrNull()?.cell
        val firstUndone = undoneMoves.first()
        val prevPlayer = if (firstUndone.isSwap) Player.PLAYER_1 else firstUndone.player
        val pieStillUsed = historyToKeep.any { it.isSwap }

        _uiState.update {
            it.copy(
                board = newBoard,
                currentPlayer = prevPlayer,
                pieRuleUsed = pieStillUsed,
                lastMove = lastCell,
                movesHistory = historyToKeep,
                redoStack = state.redoStack + undoneMoves.reversed(),
                winner = null,
                winningPath = emptyList(),
                isGameOver = false,
                aiHintCell = null
            )
        }
    }

    fun redoMove() {
        val state = _uiState.value
        if (state.redoStack.isEmpty() || state.isGameOver) return
        aiJob?.cancel()

        // In VS_AI mode, restore up to 2 moves (human + AI) if available in redoStack
        val redoCount = if (
            state.gameMode == GameMode.VS_AI &&
            state.redoStack.size >= 2 &&
            state.redoStack.last().player != state.aiPlayer
        ) 2 else 1

        val movesToRestore = state.redoStack.takeLast(redoCount).reversed()
        val remainingRedo = state.redoStack.dropLast(redoCount)

        val newBoard = state.board.toMutableMap()
        val newHistory = state.movesHistory.toMutableList()
        var winner: Player? = null
        var winningPath: List<HexCell> = emptyList()
        var pieUsed = state.pieRuleUsed
        var lastCell = state.lastMove
        var nextPlayer = state.currentPlayer

        for (move in movesToRestore) {
            if (move.isSwap) {
                newBoard.clear()
                pieUsed = true
            }
            newBoard[move.cell] = move.player
            newHistory.add(move)
            lastCell = move.cell
            nextPlayer = move.player.opponent()

            val win = HexEngine.checkWin(newBoard, state.boardSize, move.player)
            if (win != null) {
                winner = move.player
                winningPath = win
                break
            }
        }

        playTone(if (winner != null) ToneGenerator.TONE_CDMA_HIGH_PBX_L else ToneGenerator.TONE_PROP_BEEP)

        _uiState.update {
            it.copy(
                board = newBoard,
                currentPlayer = nextPlayer,
                pieRuleUsed = pieUsed,
                lastMove = lastCell,
                movesHistory = newHistory,
                redoStack = remainingRedo,
                winner = winner,
                winningPath = winningPath,
                isGameOver = winner != null,
                aiHintCell = null
            )
        }
    }

    fun requestAiHint() {
        val state = _uiState.value
        if (state.isGameOver) return

        val hint = HexAi.findBestMove(
            board = state.board,
            size = state.boardSize,
            aiPlayer = state.currentPlayer,
            difficulty = AiDifficulty.HARD,
            movesCount = state.movesHistory.size
        )
        _uiState.update { it.copy(aiHintCell = hint) }
    }

    fun setTheme(theme: BoardTheme) {
        _uiState.update { it.copy(theme = theme) }
    }

    fun toggleCoordinates() {
        _uiState.update { it.copy(showCoordinates = !it.showCoordinates) }
    }

    fun toggleSound() {
        _uiState.update { it.copy(soundEnabled = !it.soundEnabled) }
    }

    private fun saveMatchResult(winner: Player, totalMoves: Int) {
        val state = _uiState.value
        val entity = GameEntity(
            boardSize = state.boardSize,
            gameMode = state.gameMode.name,
            aiDifficulty = if (state.gameMode == GameMode.VS_AI) state.aiDifficulty.name else null,
            winner = winner.name,
            totalMoves = totalMoves,
            durationSeconds = state.elapsedTimeSeconds
        )
        viewModelScope.launch {
            repository.saveGameRecord(entity)
        }
    }

    fun clearHistory() {
        viewModelScope.launch {
            repository.clearAllHistory()
        }
    }

    private fun playTone(toneType: Int) {
        if (_uiState.value.soundEnabled) {
            try {
                toneGenerator?.startTone(toneType, 100)
            } catch (_: Exception) {}
        }
    }

    override fun onCleared() {
        super.onCleared()
        timerJob?.cancel()
        try {
            toneGenerator?.release()
        } catch (_: Exception) {}
    }
}
