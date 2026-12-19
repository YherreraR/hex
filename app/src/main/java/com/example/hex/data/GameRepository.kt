package com.example.hex.data

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class GameRepository(private val dao: GameDao) {

    val allRecords: Flow<List<GameEntity>> = dao.getAllRecords()

    val stats: Flow<GameStats> = allRecords.map { records ->
        val total = records.size
        val p1Wins = records.count { it.winner == "PLAYER_1" }
        val p2Wins = records.count { it.winner == "PLAYER_2" }
        val vsAiRecords = records.filter { it.gameMode == "VS_AI" }
        val vsAiWins = vsAiRecords.count { it.winner == "PLAYER_1" }
        val vsAiLosses = vsAiRecords.count { it.winner == "PLAYER_2" }
        val fastestWin = records.filter { it.winner == "PLAYER_1" }.minOfOrNull { it.durationSeconds }

        GameStats(
            totalGames = total,
            p1Wins = p1Wins,
            p2Wins = p2Wins,
            vsAiWins = vsAiWins,
            vsAiLosses = vsAiLosses,
            fastestWinSeconds = fastestWin
        )
    }

    suspend fun saveGameRecord(record: GameEntity) {
        dao.insertRecord(record)
    }

    suspend fun clearAllHistory() {
        dao.clearHistory()
    }
}
