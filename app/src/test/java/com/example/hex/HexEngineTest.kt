package com.example.hex

import com.example.hex.logic.HexAi
import com.example.hex.logic.HexEngine
import com.example.hex.model.AiDifficulty
import com.example.hex.model.HexCell
import com.example.hex.model.Player
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HexEngineTest {

    @Test
    fun player1_connectsTopToBottom_wins() {
        val size = 5
        val board = mapOf(
            HexCell(0, 2) to Player.PLAYER_1,
            HexCell(1, 2) to Player.PLAYER_1,
            HexCell(2, 1) to Player.PLAYER_1,
            HexCell(3, 1) to Player.PLAYER_1,
            HexCell(4, 0) to Player.PLAYER_1
        )
        val path = HexEngine.checkWin(board, size, Player.PLAYER_1)
        assertNotNull(path)
        assertEquals(0, path!!.first().row)
        assertEquals(size - 1, path.last().row)
        assertNull(HexEngine.checkWin(board, size, Player.PLAYER_2))
    }

    @Test
    fun player2_connectsLeftToRight_wins() {
        val size = 5
        val board = mapOf(
            HexCell(3, 0) to Player.PLAYER_2,
            HexCell(2, 1) to Player.PLAYER_2,
            HexCell(2, 2) to Player.PLAYER_2,
            HexCell(1, 3) to Player.PLAYER_2,
            HexCell(1, 4) to Player.PLAYER_2
        )
        val path = HexEngine.checkWin(board, size, Player.PLAYER_2)
        assertNotNull(path)
        assertEquals(0, path!!.first().col)
        assertEquals(size - 1, path.last().col)
        assertNull(HexEngine.checkWin(board, size, Player.PLAYER_1))
    }

    @Test
    fun player1_connectingLeftToRight_doesNotWin() {
        val size = 5
        val board = (0 until size).associate { c -> HexCell(2, c) to Player.PLAYER_1 }
        assertNull(HexEngine.checkWin(board, size, Player.PLAYER_1))
    }

    @Test
    fun nonAdjacentDiagonal_doesNotConnect() {
        val size = 3
        // (0,0) and (1,1) are NOT neighbors on a pointy-topped rhombus hex grid
        val board = mapOf(
            HexCell(0, 0) to Player.PLAYER_1,
            HexCell(1, 1) to Player.PLAYER_1,
            HexCell(2, 2) to Player.PLAYER_1
        )
        assertNull(HexEngine.checkWin(board, size, Player.PLAYER_1))
    }

    @Test
    fun aiTakesWinningMoveWhenAvailable() {
        val size = 5
        val board = mapOf(
            HexCell(1, 0) to Player.PLAYER_2,
            HexCell(1, 1) to Player.PLAYER_2,
            HexCell(1, 2) to Player.PLAYER_2,
            HexCell(1, 3) to Player.PLAYER_2
        )
        val move = HexAi.findBestMove(board, size, Player.PLAYER_2, AiDifficulty.HARD, 4)
        assertTrue(move == HexCell(1, 4) || move == HexCell(0, 4))
    }
}
