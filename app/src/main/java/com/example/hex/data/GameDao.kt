package com.example.hex.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface GameDao {

    @Query("SELECT * FROM game_records ORDER BY timestamp DESC")
    fun getAllRecords(): Flow<List<GameEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRecord(record: GameEntity)

    @Query("DELETE FROM game_records")
    suspend fun clearHistory()

    @Query("SELECT COUNT(*) FROM game_records")
    fun getTotalGamesCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM game_records WHERE winner = 'PLAYER_1'")
    fun getP1WinsCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM game_records WHERE winner = 'PLAYER_2'")
    fun getP2WinsCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM game_records WHERE gameMode = 'VS_AI' AND winner = 'PLAYER_1'")
    fun getVsAiWinsCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM game_records WHERE gameMode = 'VS_AI' AND winner = 'PLAYER_2'")
    fun getVsAiLossesCount(): Flow<Int>

    @Query("SELECT MIN(durationSeconds) FROM game_records WHERE winner = 'PLAYER_1'")
    fun getFastestWinDuration(): Flow<Long?>
}
