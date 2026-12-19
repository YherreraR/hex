package com.example.hex.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "game_records")
data class GameEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val timestamp: Long = System.currentTimeMillis(),
    val boardSize: Int,
    val gameMode: String, // PASS_AND_PLAY or VS_AI
    val aiDifficulty: String?,
    val winner: String, // PLAYER_1 or PLAYER_2
    val totalMoves: Int,
    val durationSeconds: Long
)

data class GameStats(
    val totalGames: Int,
    val p1Wins: Int,
    val p2Wins: Int,
    val vsAiWins: Int,
    val vsAiLosses: Int,
    val fastestWinSeconds: Long?
)
