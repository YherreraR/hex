package com.example.hex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.hex.logic.HexEngine
import com.example.hex.model.HexCell
import com.example.hex.model.Player
import com.example.hex.model.ThemeColors
import com.example.hex.ui.components.HexBoardCanvas

@Composable
fun TutorialScreen(
    colors: ThemeColors,
    onBack: () -> Unit
) {
    // Sandbox practice mini board state
    val initialSandboxBoard = remember {
        mapOf(
            HexCell(1, 1) to Player.PLAYER_1,
            HexCell(2, 2) to Player.PLAYER_1,
            HexCell(1, 3) to Player.PLAYER_2
        )
    }
    var sandboxBoard by remember { mutableStateOf(initialSandboxBoard) }
    var sandboxTurn by remember { mutableStateOf(Player.PLAYER_1) }
    var sandboxWinner by remember { mutableStateOf<Player?>(null) }
    var sandboxWinningPath by remember { mutableStateOf<List<HexCell>>(emptyList()) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                brush = Brush.verticalGradient(
                    colors = listOf(colors.bgGradientStart, colors.bgGradientEnd)
                )
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .wrapContentWidth(Alignment.CenterHorizontally)
                .widthIn(max = 600.dp)
                .padding(horizontal = 20.dp)
                .verticalScroll(rememberScrollState())
        ) {
            Spacer(modifier = Modifier.height(44.dp))

            // Header Bar
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                IconButton(onClick = onBack) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = "Atrás",
                        tint = colors.textPrimary
                    )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Cómo Jugar al Hex",
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    color = colors.textPrimary
                )
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Rule 1: Objective
            RuleCard(
                title = "1. El Objetivo",
                description = "El tablero es una retícula hexagonal. El Jugador Rojo intenta conectar el borde superior con el inferior. El Jugador Azul intenta conectar el borde izquierdo con el derecho.",
                icon = Icons.Default.CheckCircle,
                iconColor = colors.p1Color,
                colors = colors
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Rule 2: No Draws
            RuleCard(
                title = "2. Sin Empates",
                description = "Hex es un juego de suma cero. Un teorema matemático demuestra que NUNCA puede haber un empate. Cuando todas las casillas están llenas, obligatoriamente un jugador habrá completado su camino.",
                icon = Icons.Default.Block,
                iconColor = colors.winHighlight,
                colors = colors
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Rule 3: Pie Rule
            RuleCard(
                title = "3. Regla del Pastel (Pie Rule)",
                description = "El primer jugador (Rojo) tiene ventaja al abrir la partida. Para equilibrar el juego, el Jugador 2 puede decidir 'cambiar posición' después de la primera jugada, tomando el color y la ficha inicial.",
                icon = Icons.Default.SwapHoriz,
                iconColor = colors.p2Color,
                colors = colors
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Rule 4: Táctica del Puente
            RuleCard(
                title = "4. La Táctica del Puente (Double Bridge)",
                description = "Dos fichas separadas por dos casillas vacías adyacentes están protegidas. Si el oponente ocupa una de las casillas vacías, inmediatamente tú puedes ocupar la otra, garantizando la conexión.",
                icon = Icons.Default.Shield,
                iconColor = colors.p1Light,
                colors = colors
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Interactive Sandbox Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Demostración Interactiva (5x5)",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = colors.textPrimary
                )
                TextButton(
                    onClick = {
                        sandboxBoard = initialSandboxBoard
                        sandboxTurn = Player.PLAYER_1
                        sandboxWinner = null
                        sandboxWinningPath = emptyList()
                    }
                ) {
                    Icon(
                        imageVector = Icons.Default.Refresh,
                        contentDescription = "Reiniciar tablero",
                        tint = colors.p2Color,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(text = "Reiniciar", fontSize = 12.sp, color = colors.p2Color)
                }
            }
            Text(
                text = when (sandboxWinner) {
                    Player.PLAYER_1 -> "¡Gana Rojo! Conectó el borde superior con el inferior."
                    Player.PLAYER_2 -> "¡Gana Azul! Conectó el borde izquierdo con el derecho."
                    null -> if (sandboxTurn == Player.PLAYER_1) {
                        "Turno Rojo (Arriba ↔ Abajo): toca una casilla para conectar."
                    } else {
                        "Turno Azul (Izquierda ↔ Derecha): toca una casilla para conectar."
                    }
                },
                fontSize = 12.sp,
                fontWeight = if (sandboxWinner != null) FontWeight.Bold else FontWeight.Normal,
                color = if (sandboxWinner != null) colors.winHighlight else colors.textPrimary.copy(alpha = 0.75f),
                modifier = Modifier.padding(bottom = 12.dp)
            )

            // Mini Board Canvas Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(270.dp),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = colors.boardBackground)
            ) {
                Box(modifier = Modifier.padding(12.dp)) {
                    HexBoardCanvas(
                        boardSize = 5,
                        board = sandboxBoard,
                        winningPath = sandboxWinningPath,
                        lastMove = null,
                        aiHintCell = null,
                        colors = colors,
                        showCoordinates = true,
                        isInteractive = sandboxWinner == null,
                        onCellClicked = { cell ->
                            if (sandboxWinner == null && !sandboxBoard.containsKey(cell)) {
                                val nextBoard = sandboxBoard + (cell to sandboxTurn)
                                val winPath = HexEngine.checkWin(nextBoard, 5, sandboxTurn)
                                sandboxBoard = nextBoard
                                if (winPath != null) {
                                    sandboxWinner = sandboxTurn
                                    sandboxWinningPath = winPath
                                } else {
                                    sandboxTurn = if (sandboxTurn == Player.PLAYER_1) Player.PLAYER_2 else Player.PLAYER_1
                                }
                            }
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            Spacer(modifier = Modifier.height(40.dp))
        }
    }
}

@Composable
private fun RuleCard(
    title: String,
    description: String,
    icon: ImageVector,
    iconColor: Color,
    colors: ThemeColors
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = colors.boardBackground)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.Top
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(iconColor.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconColor,
                    modifier = Modifier.size(24.dp)
                )
            }

            Spacer(modifier = Modifier.width(14.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = colors.textPrimary
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = description,
                    fontSize = 12.sp,
                    color = colors.textPrimary.copy(alpha = 0.75f),
                    lineHeight = 16.sp
                )
            }
        }
    }
}
