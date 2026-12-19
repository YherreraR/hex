package com.example.hex.model

import androidx.compose.ui.graphics.Color

enum class Player {
    PLAYER_1, // Red / Coral - Connects Top to Bottom (Vertical)
    PLAYER_2  // Blue / Cyan - Connects Left to Right (Horizontal)
}

fun Player.opponent(): Player = if (this == Player.PLAYER_1) Player.PLAYER_2 else Player.PLAYER_1

enum class GameMode {
    PASS_AND_PLAY, // 2 Players on same device
    VS_AI          // Player vs AI Bot
}

enum class AiDifficulty {
    EASY,   // Casual / Learning
    MEDIUM, // Strategic Dijkstra
    HARD    // Master Minimax / Bridge defense
}

enum class BoardTheme(val displayName: String) {
    CLASSIC("Clásico"),
    NEON("Neón Dark"),
    WOOD("Madera Rustica"),
    FOREST("Selva & Coral")
}

data class ThemeColors(
    val bgGradientStart: Color,
    val bgGradientEnd: Color,
    val boardBackground: Color,
    val hexEmptyFill: Color,
    val hexBorder: Color,
    val p1Color: Color,
    val p1Light: Color,
    val p2Color: Color,
    val p2Light: Color,
    val winHighlight: Color,
    val textPrimary: Color
)

fun BoardTheme.toColors(): ThemeColors {
    return when (this) {
        BoardTheme.CLASSIC -> ThemeColors(
            bgGradientStart = Color(0xFF1E1B2E),
            bgGradientEnd = Color(0xFF12101F),
            boardBackground = Color(0xFF28243D),
            hexEmptyFill = Color(0xFF383353),
            hexBorder = Color(0xFF504A72),
            p1Color = Color(0xFFFF4B5C), // Vibrant Coral Red
            p1Light = Color(0xFFFF8591),
            p2Color = Color(0xFF00E5FF), // Cyan Blue
            p2Light = Color(0xFF80F4FF),
            winHighlight = Color(0xFFFFD700), // Gold
            textPrimary = Color(0xFFF1F1F5)
        )
        BoardTheme.NEON -> ThemeColors(
            bgGradientStart = Color(0xFF0D0221),
            bgGradientEnd = Color(0xFF03010A),
            boardBackground = Color(0xFF190E38),
            hexEmptyFill = Color(0xFF261456),
            hexBorder = Color(0xFF4A269C),
            p1Color = Color(0xFFFF007F), // Neon Magenta
            p1Light = Color(0xFFFF66B2),
            p2Color = Color(0xFF00F5D4), // Electric Mint/Teal
            p2Light = Color(0xFF7BFFE9),
            winHighlight = Color(0xFF00FF66), // Bright Green
            textPrimary = Color(0xFFFFFFFF)
        )
        BoardTheme.WOOD -> ThemeColors(
            bgGradientStart = Color(0xFF2C1E16),
            bgGradientEnd = Color(0xFF1B120D),
            boardBackground = Color(0xFF3E2A1E),
            hexEmptyFill = Color(0xFF543B2B),
            hexBorder = Color(0xFF73523C),
            p1Color = Color(0xFFE65100), // Rich Amber/Orange
            p1Light = Color(0xFFFF9800),
            p2Color = Color(0xFF0277BD), // Deep Slate Blue
            p2Light = Color(0xFF29B6F6),
            winHighlight = Color(0xFFFFEE58),
            textPrimary = Color(0xFFF5EBE6)
        )
        BoardTheme.FOREST -> ThemeColors(
            bgGradientStart = Color(0xFF0D2818),
            bgGradientEnd = Color(0xFF05120A),
            boardBackground = Color(0xFF163824),
            hexEmptyFill = Color(0xFF224E33),
            hexBorder = Color(0xFF356E4A),
            p1Color = Color(0xFFFF5252), // Watermelon Red
            p1Light = Color(0xFFFF8A80),
            p2Color = Color(0xFF00E676), // Emerald Green
            p2Light = Color(0xFF69F0AE),
            winHighlight = Color(0xFFFFD54F),
            textPrimary = Color(0xFFE8F5E9)
        )
    }
}

data class HexCell(val row: Int, val col: Int) {
    fun toCoordString(): String {
        val colChar = ('A' + col).toString()
        return "$colChar${row + 1}"
    }
}

data class Move(
    val cell: HexCell,
    val player: Player,
    val moveNumber: Int,
    val isSwap: Boolean = false
)

data class GameState(
    val boardSize: Int = 11, // 7, 9, 11, or 13
    val board: Map<HexCell, Player> = emptyMap(),
    val currentPlayer: Player = Player.PLAYER_1,
    val gameMode: GameMode = GameMode.VS_AI,
    val aiDifficulty: AiDifficulty = AiDifficulty.MEDIUM,
    val aiPlayer: Player = Player.PLAYER_2,
    val pieRuleEnabled: Boolean = true,
    val pieRuleUsed: Boolean = false,
    val movesHistory: List<Move> = emptyList(),
    val redoStack: List<Move> = emptyList(),
    val winner: Player? = null,
    val winningPath: List<HexCell> = emptyList(),
    val isGameOver: Boolean = false,
    val lastMove: HexCell? = null,
    val startTimeMs: Long = System.currentTimeMillis(),
    val elapsedTimeSeconds: Long = 0,
    val theme: BoardTheme = BoardTheme.CLASSIC,
    val showCoordinates: Boolean = true,
    val soundEnabled: Boolean = true,
    val aiHintCell: HexCell? = null
)
