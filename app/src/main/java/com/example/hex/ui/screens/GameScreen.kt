package com.example.hex.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Redo
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.hex.logic.HexEngine
import com.example.hex.model.GameMode
import com.example.hex.model.GameState
import com.example.hex.model.HexCell
import com.example.hex.model.Player
import com.example.hex.model.toColors
import com.example.hex.ui.components.HexBoardCanvas

@Composable
fun GameScreen(
    uiState: GameState,
    onMakeMove: (HexCell) -> Unit,
    onTriggerSwap: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onRequestHint: () -> Unit,
    onResetGame: () -> Unit,
    onToggleSound: () -> Unit,
    onBackToHome: () -> Unit
) {
    val colors = uiState.theme.toColors()
    var showVictoryDialog by remember(uiState.isGameOver) { mutableStateOf(true) }

    val formattedTime = remember(uiState.elapsedTimeSeconds) {
        val mins = uiState.elapsedTimeSeconds / 60
        val secs = uiState.elapsedTimeSeconds % 60
        String.format("%02d:%02d", mins, secs)
    }

    val canSwap = HexEngine.canUsePieRule(
        movesCount = uiState.movesHistory.size,
        pieRuleEnabled = uiState.pieRuleEnabled,
        pieRuleUsed = uiState.pieRuleUsed
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                brush = Brush.verticalGradient(
                    colors = listOf(colors.bgGradientStart, colors.bgGradientEnd)
                )
            )
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val isLandscape = maxWidth > maxHeight && maxWidth > 500.dp

            if (isLandscape) {
                // Adaptive Landscape Layout (Board on left, Controls on right)
                Row(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Left Column: Hex Canvas Board
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(24.dp))
                            .background(colors.boardBackground)
                            .padding(8.dp)
                    ) {
                        HexBoardCanvas(
                            boardSize = uiState.boardSize,
                            board = uiState.board,
                            winningPath = uiState.winningPath,
                            lastMove = uiState.lastMove,
                            aiHintCell = uiState.aiHintCell,
                            colors = colors,
                            showCoordinates = uiState.showCoordinates,
                            isInteractive = !uiState.isGameOver && (uiState.gameMode == GameMode.PASS_AND_PLAY || uiState.currentPlayer != uiState.aiPlayer),
                            onCellClicked = onMakeMove,
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    // Right Panel: Game Info & Toolbar
                    Column(
                        modifier = Modifier
                            .widthIn(max = 360.dp)
                            .fillMaxHeight()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.SpaceBetween,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Column {
                            // Top Controls
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                IconButton(onClick = onBackToHome) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                        contentDescription = "Volver",
                                        tint = colors.textPrimary
                                    )
                                }

                                Card(
                                    shape = RoundedCornerShape(20.dp),
                                    colors = CardDefaults.cardColors(containerColor = colors.boardBackground)
                                ) {
                                    Text(
                                        text = "⏱ $formattedTime",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = colors.textPrimary,
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                                    )
                                }

                                IconButton(onClick = onToggleSound) {
                                    Icon(
                                        imageVector = if (uiState.soundEnabled) Icons.Default.VolumeUp else Icons.Default.VolumeOff,
                                        contentDescription = "Sonido",
                                        tint = colors.textPrimary
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(12.dp))

                            // Turn Info
                            PlayerTurnCard(uiState = uiState, colors = colors)

                            // Pie Swap Option
                            AnimatedVisibility(visible = canSwap && !uiState.isGameOver) {
                                Card(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 8.dp),
                                    shape = RoundedCornerShape(16.dp),
                                    colors = CardDefaults.cardColors(containerColor = colors.winHighlight.copy(alpha = 0.2f))
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "Regla del Pastel",
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = colors.winHighlight
                                            )
                                            Text(
                                                text = "Intercambia fichas iniciales.",
                                                fontSize = 10.sp,
                                                color = colors.textPrimary.copy(alpha = 0.8f)
                                            )
                                        }

                                        Button(
                                            onClick = onTriggerSwap,
                                            shape = RoundedCornerShape(12.dp),
                                            colors = ButtonDefaults.buttonColors(containerColor = colors.winHighlight)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Default.SwapHoriz,
                                                contentDescription = null,
                                                tint = Color.Black,
                                                modifier = Modifier.size(16.dp)
                                            )
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(text = "Cambiar", fontSize = 11.sp, color = Color.Black, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }
                        }

                        // Bottom Toolbar in Sidebar
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 16.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            // Undo
                            IconButton(
                                onClick = onUndo,
                                enabled = uiState.movesHistory.isNotEmpty() && !uiState.isGameOver
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.Undo,
                                    contentDescription = "Deshacer",
                                    tint = if (uiState.movesHistory.isNotEmpty()) colors.textPrimary else colors.textPrimary.copy(alpha = 0.3f)
                                )
                            }

                            // Redo
                            IconButton(
                                onClick = onRedo,
                                enabled = uiState.redoStack.isNotEmpty() && !uiState.isGameOver
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.Redo,
                                    contentDescription = "Rehacer",
                                    tint = if (uiState.redoStack.isNotEmpty()) colors.textPrimary else colors.textPrimary.copy(alpha = 0.3f)
                                )
                            }

                            // AI Hint
                            Button(
                                onClick = onRequestHint,
                                enabled = !uiState.isGameOver,
                                shape = RoundedCornerShape(16.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = colors.hexEmptyFill)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Lightbulb,
                                    contentDescription = "Pista",
                                    tint = colors.winHighlight,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(text = "Pista", fontSize = 12.sp, color = colors.textPrimary)
                            }

                            // Reset
                            IconButton(onClick = onResetGame) {
                                Icon(
                                    imageVector = Icons.Default.Refresh,
                                    contentDescription = "Reiniciar",
                                    tint = colors.textPrimary
                                )
                            }
                        }
                    }
                }
            } else {
                // Adaptive Portrait Layout
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .widthIn(max = 600.dp)
                        .padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Spacer(modifier = Modifier.height(28.dp))

                    // Top Header Controls
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = onBackToHome) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "Volver",
                                tint = colors.textPrimary
                            )
                        }

                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = colors.boardBackground)
                        ) {
                            Text(
                                text = "⏱ $formattedTime",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = colors.textPrimary,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                            )
                        }

                        IconButton(onClick = onToggleSound) {
                            Icon(
                                imageVector = if (uiState.soundEnabled) Icons.Default.VolumeUp else Icons.Default.VolumeOff,
                                contentDescription = "Sonido",
                                tint = colors.textPrimary
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    // Player Turn Header Card
                    PlayerTurnCard(uiState = uiState, colors = colors)

                    // Pie Rule (Swap) Offer Banner
                    AnimatedVisibility(visible = canSwap && !uiState.isGameOver) {
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = colors.winHighlight.copy(alpha = 0.2f))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "Regla del Pastel Disponible",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = colors.winHighlight
                                    )
                                    Text(
                                        text = "Puedes intercambiar colores y tomar el primer movimiento.",
                                        fontSize = 10.sp,
                                        color = colors.textPrimary.copy(alpha = 0.8f)
                                    )
                                }

                                Button(
                                    onClick = onTriggerSwap,
                                    shape = RoundedCornerShape(12.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = colors.winHighlight)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.SwapHoriz,
                                        contentDescription = null,
                                        tint = Color.Black,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(text = "Cambiar", fontSize = 11.sp, color = Color.Black, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    // Main Interactive Hex Canvas
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(24.dp))
                            .background(colors.boardBackground)
                            .padding(8.dp)
                    ) {
                        HexBoardCanvas(
                            boardSize = uiState.boardSize,
                            board = uiState.board,
                            winningPath = uiState.winningPath,
                            lastMove = uiState.lastMove,
                            aiHintCell = uiState.aiHintCell,
                            colors = colors,
                            showCoordinates = uiState.showCoordinates,
                            isInteractive = !uiState.isGameOver && (uiState.gameMode == GameMode.PASS_AND_PLAY || uiState.currentPlayer != uiState.aiPlayer),
                            onCellClicked = onMakeMove,
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    // Bottom Action Toolbar
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        // Undo
                        IconButton(
                            onClick = onUndo,
                            enabled = uiState.movesHistory.isNotEmpty() && !uiState.isGameOver
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.Undo,
                                contentDescription = "Deshacer",
                                tint = if (uiState.movesHistory.isNotEmpty()) colors.textPrimary else colors.textPrimary.copy(alpha = 0.3f)
                            )
                        }

                        // Redo
                        IconButton(
                            onClick = onRedo,
                            enabled = uiState.redoStack.isNotEmpty() && !uiState.isGameOver
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.Redo,
                                contentDescription = "Rehacer",
                                tint = if (uiState.redoStack.isNotEmpty()) colors.textPrimary else colors.textPrimary.copy(alpha = 0.3f)
                            )
                        }

                        // AI Hint
                        Button(
                            onClick = onRequestHint,
                            enabled = !uiState.isGameOver,
                            shape = RoundedCornerShape(16.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = colors.hexEmptyFill)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Lightbulb,
                                contentDescription = "Pista",
                                tint = colors.winHighlight,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(text = "Pista", fontSize = 12.sp, color = colors.textPrimary)
                        }

                        // Reset
                        IconButton(onClick = onResetGame) {
                            Icon(
                                imageVector = Icons.Default.Refresh,
                                contentDescription = "Reiniciar",
                                tint = colors.textPrimary
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))
                }
            }
        }

        // Victory Dialog
        if (uiState.isGameOver && uiState.winner != null && showVictoryDialog) {
            VictoryDialog(
                uiState = uiState,
                colors = colors,
                onPlayAgain = {
                    showVictoryDialog = false
                    onResetGame()
                },
                onViewBoard = {
                    showVictoryDialog = false
                }
            )
        }
    }
}

@Composable
private fun PlayerTurnCard(uiState: GameState, colors: com.example.hex.model.ThemeColors) {
    val isP1 = uiState.currentPlayer == Player.PLAYER_1
    val activeColor = if (isP1) colors.p1Color else colors.p2Color

    val playerTitle = when {
        isP1 -> "Jugador 1 (Rojo)"
        uiState.gameMode == GameMode.VS_AI -> "IA Robot (Azul)"
        else -> "Jugador 2 (Azul)"
    }

    val playerSubtitle = when {
        uiState.isGameOver -> "¡Partida Finalizada!"
        isP1 -> "Conecta de ARRIBA a ABAJO"
        else -> "Conecta de IZQUIERDA a DERECHA"
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = colors.boardBackground)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(activeColor)
                )

                Spacer(modifier = Modifier.width(12.dp))

                Column {
                    Text(
                        text = playerTitle,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = colors.textPrimary
                    )
                    Text(
                        text = playerSubtitle,
                        fontSize = 11.sp,
                        color = colors.textPrimary.copy(alpha = 0.6f)
                    )
                }
            }

            Text(
                text = "Jugada #${uiState.movesHistory.size + 1}",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.textPrimary.copy(alpha = 0.7f)
            )
        }
    }
}

@Composable
private fun VictoryDialog(
    uiState: GameState,
    colors: com.example.hex.model.ThemeColors,
    onPlayAgain: () -> Unit,
    onViewBoard: () -> Unit
) {
    val winner = uiState.winner ?: Player.PLAYER_1
    val isP1 = (winner == Player.PLAYER_1)

    val winnerName = when {
        isP1 -> "¡JUGADOR 1 GANA!"
        uiState.gameMode == GameMode.VS_AI -> "¡LA IA HA GANADO!"
        else -> "¡JUGADOR 2 GANA!"
    }

    val winnerColor = if (isP1) colors.p1Color else colors.p2Color

    AlertDialog(
        onDismissRequest = onViewBoard,
        containerColor = colors.boardBackground,
        title = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth()
            ) {
                Box(
                    modifier = Modifier
                        .size(64.dp)
                        .clip(CircleShape)
                        .background(winnerColor),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Default.EmojiEvents,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(36.dp)
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = winnerName,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Black,
                    color = colors.textPrimary,
                    textAlign = TextAlign.Center
                )
            }
        },
        text = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth()
            ) {
                val connectionSummary = if (isP1) {
                    "¡Conexión completada de Arriba a Abajo!"
                } else {
                    "¡Conexión completada de Izquierda a Derecha!"
                }
                Text(
                    text = connectionSummary,
                    fontSize = 13.sp,
                    color = colors.textPrimary.copy(alpha = 0.85f),
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(16.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = "Movimientos", fontSize = 11.sp, color = colors.textPrimary.copy(alpha = 0.6f))
                        Text(text = "${uiState.movesHistory.size}", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = colors.textPrimary)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = "Tiempo", fontSize = 11.sp, color = colors.textPrimary.copy(alpha = 0.6f))
                        Text(text = "${uiState.elapsedTimeSeconds}s", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = colors.textPrimary)
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onPlayAgain,
                colors = ButtonDefaults.buttonColors(containerColor = winnerColor)
            ) {
                Text(text = "Jugar de Nuevo", fontWeight = FontWeight.Bold, color = Color.White)
            }
        },
        dismissButton = {
            OutlinedButton(onClick = onViewBoard) {
                Text(text = "Ver Tablero", color = colors.textPrimary)
            }
        }
    )
}

