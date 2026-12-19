package com.example.hex.logic

import com.example.hex.model.AiDifficulty
import com.example.hex.model.HexCell
import com.example.hex.model.Player
import com.example.hex.model.opponent
import java.util.LinkedList
import java.util.Queue
import kotlin.random.Random

object HexEngine {

    /**
     * Get the 6 hex neighbors for a cell in rhombus grid representation.
     */
    fun getNeighbors(cell: HexCell, size: Int): List<HexCell> {
        val r = cell.row
        val c = cell.col
        val candidates = listOf(
            HexCell(r - 1, c),     // Top-Left
            HexCell(r - 1, c + 1), // Top-Right
            HexCell(r, c - 1),     // Left
            HexCell(r, c + 1),     // Right
            HexCell(r + 1, c - 1), // Bottom-Left
            HexCell(r + 1, c)      // Bottom-Right
        )
        return candidates.filter { it.row in 0 until size && it.col in 0 until size }
    }

    /**
     * Checks if player has won the game and returns the list of winning cells forming the path.
     * Returns null if no win.
     */
    fun checkWin(board: Map<HexCell, Player>, size: Int, player: Player): List<HexCell>? {
        val startCells = mutableListOf<HexCell>()
        if (player == Player.PLAYER_1) {
            // Player 1 connects Row 0 to Row (size - 1)
            for (c in 0 until size) {
                val cell = HexCell(0, c)
                if (board[cell] == Player.PLAYER_1) {
                    startCells.add(cell)
                }
            }
        } else {
            // Player 2 connects Col 0 to Col (size - 1)
            for (r in 0 until size) {
                val cell = HexCell(r, 0)
                if (board[cell] == Player.PLAYER_2) {
                    startCells.add(cell)
                }
            }
        }

        if (startCells.isEmpty()) return null

        val visited = mutableSetOf<HexCell>()
        val parentMap = mutableMapOf<HexCell, HexCell?>()
        val queue: Queue<HexCell> = LinkedList()

        for (start in startCells) {
            visited.add(start)
            parentMap[start] = null
            queue.add(start)
        }

        var winningEndCell: HexCell? = null

        while (queue.isNotEmpty()) {
            val current = queue.poll()!!

            // Check win condition reached
            if (player == Player.PLAYER_1 && current.row == size - 1) {
                winningEndCell = current
                break
            } else if (player == Player.PLAYER_2 && current.col == size - 1) {
                winningEndCell = current
                break
            }

            for (neighbor in getNeighbors(current, size)) {
                if (board[neighbor] == player && neighbor !in visited) {
                    visited.add(neighbor)
                    parentMap[neighbor] = current
                    queue.add(neighbor)
                }
            }
        }

        if (winningEndCell != null) {
            // Reconstruct path
            val path = mutableListOf<HexCell>()
            var curr: HexCell? = winningEndCell
            while (curr != null) {
                path.add(curr)
                curr = parentMap[curr]
            }
            return path.reversed()
        }

        return null
    }

    /**
     * Checks if a swap move (Pie Rule) is available.
     * In Hex, Pie Rule allows Player 2 to swap colors/roles after Player 1's first move.
     */
    fun canUsePieRule(movesCount: Int, pieRuleEnabled: Boolean, pieRuleUsed: Boolean): Boolean {
        return pieRuleEnabled && !pieRuleUsed && movesCount == 1
    }
}

object HexAi {

    fun findBestMove(
        board: Map<HexCell, Player>,
        size: Int,
        aiPlayer: Player,
        difficulty: AiDifficulty,
        movesCount: Int
    ): HexCell {
        val emptyCells = mutableListOf<HexCell>()
        for (r in 0 until size) {
            for (c in 0 until size) {
                val cell = HexCell(r, c)
                if (!board.containsKey(cell)) {
                    emptyCells.add(cell)
                }
            }
        }

        if (emptyCells.isEmpty()) return HexCell(0, 0)

        // 1. Check if AI can win in 1 move
        for (cell in emptyCells) {
            val simBoard = board.toMutableMap()
            simBoard[cell] = aiPlayer
            if (HexEngine.checkWin(simBoard, size, aiPlayer) != null) {
                return cell
            }
        }

        // 2. Check if opponent can win in 1 move and block
        val opponent = aiPlayer.opponent()
        for (cell in emptyCells) {
            val simBoard = board.toMutableMap()
            simBoard[cell] = opponent
            if (HexEngine.checkWin(simBoard, size, opponent) != null) {
                return cell
            }
        }

        // 3. Check for bridge response defense
        val bridgeDefense = findBridgeDefenseMove(board, size, aiPlayer)
        if (bridgeDefense != null && emptyCells.contains(bridgeDefense)) {
            return bridgeDefense
        }

        return when (difficulty) {
            AiDifficulty.EASY -> getEasyMove(board, size, emptyCells, movesCount)
            AiDifficulty.MEDIUM -> getMediumMove(board, size, aiPlayer, emptyCells)
            AiDifficulty.HARD -> getHardMove(board, size, aiPlayer, emptyCells)
        }
    }

    private fun getEasyMove(
        board: Map<HexCell, Player>,
        size: Int,
        emptyCells: List<HexCell>,
        movesCount: Int
    ): HexCell {
        // First moves: prefer center area
        if (movesCount <= 2) {
            val center = size / 2
            val centerCells = emptyCells.filter {
                Math.abs(it.row - center) <= 2 && Math.abs(it.col - center) <= 2
            }
            if (centerCells.isNotEmpty()) return centerCells.random()
        }

        // 70% random, 30% near existing stones
        if (Random.nextFloat() < 0.7f || board.isEmpty()) {
            return emptyCells.random()
        }

        val aiStones = board.filter { it.value != null }.keys
        val candidates = emptyCells.filter { cell ->
            HexEngine.getNeighbors(cell, size).any { board.containsKey(it) }
        }
        return candidates.ifEmpty { emptyCells }.random()
    }

    private fun getMediumMove(
        board: Map<HexCell, Player>,
        size: Int,
        aiPlayer: Player,
        emptyCells: List<HexCell>
    ): HexCell {
        val opponent = aiPlayer.opponent()

        // Shortest path evaluation for AI vs Opponent
        var bestCell: HexCell? = null
        var bestScore = Int.MIN_VALUE

        for (cell in emptyCells) {
            val simBoard = board.toMutableMap()
            simBoard[cell] = aiPlayer

            val aiDist = shortestPathDistance(simBoard, size, aiPlayer)
            val oppDist = shortestPathDistance(simBoard, size, opponent)

            // Score: Minimize AI distance, maximize opponent distance, bonus for central position
            val centerFactor = (size - Math.abs(cell.row - size / 2) - Math.abs(cell.col - size / 2))
            val score = (100 - aiDist * 10) + (oppDist * 8) + centerFactor * 2

            if (score > bestScore) {
                bestScore = score
                bestCell = cell
            }
        }

        return bestCell ?: emptyCells.random()
    }

    private fun getHardMove(
        board: Map<HexCell, Player>,
        size: Int,
        aiPlayer: Player,
        emptyCells: List<HexCell>
    ): HexCell {
        val opponent = aiPlayer.opponent()

        var bestCell: HexCell? = null
        var bestScore = Double.NEGATIVE_INFINITY

        // Rank top candidates based on heuristic first to save evaluation budget
        val centerR = size / 2
        val centerC = size / 2

        val scoredCandidates = emptyCells.map { cell ->
            val aiNeighbors = HexEngine.getNeighbors(cell, size).count { board[it] == aiPlayer }
            val oppNeighbors = HexEngine.getNeighbors(cell, size).count { board[it] == opponent }
            val centerDist = Math.hypot((cell.row - centerR).toDouble(), (cell.col - centerC).toDouble())
            
            val heuristicRank = (aiNeighbors * 15) + (oppNeighbors * 12) - (centerDist * 3)
            cell to heuristicRank
        }.sortedByDescending { it.second }.take(15)

        for ((cell, _) in scoredCandidates) {
            val simBoard = board.toMutableMap()
            simBoard[cell] = aiPlayer

            // Immediate win check
            if (HexEngine.checkWin(simBoard, size, aiPlayer) != null) {
                return cell
            }

            // Evaluate opponent's best heuristic responses across the board (not just row 0)
            var minOppScore = Double.POSITIVE_INFINITY
            val simEmpty = emptyCells.filter { it != cell }
            val oppCandidates = simEmpty.map { oppCell ->
                val oppN = HexEngine.getNeighbors(oppCell, size).count { simBoard[it] == opponent }
                val aiN = HexEngine.getNeighbors(oppCell, size).count { simBoard[it] == aiPlayer }
                val dist = Math.hypot((oppCell.row - centerR).toDouble(), (oppCell.col - centerC).toDouble())
                oppCell to ((oppN * 14) + (aiN * 12) - dist * 2)
            }.sortedByDescending { it.second }.take(10)

            for ((oppMove, _) in oppCandidates) {
                val oppBoard = simBoard.toMutableMap()
                oppBoard[oppMove] = opponent

                val aiDist = shortestPathDistance(oppBoard, size, aiPlayer)
                val oppDist = shortestPathDistance(oppBoard, size, opponent)

                val valScore = (oppDist * 12.0) - (aiDist * 15.0)
                if (valScore < minOppScore) {
                    minOppScore = valScore
                }
            }

            if (minOppScore > bestScore) {
                bestScore = minOppScore
                bestCell = cell
            }
        }

        return bestCell ?: getMediumMove(board, size, aiPlayer, emptyCells)
    }

    /**
     * Calculates shortest path connection distance for a player using Dijkstra with a min-heap.
     * Distance represents number of empty hexes needed to complete path between opposite sides.
     */
    private fun shortestPathDistance(
        board: Map<HexCell, Player>,
        size: Int,
        player: Player
    ): Int {
        val opponent = player.opponent()
        val distMap = HashMap<HexCell, Int>(size * size)
        val pq = java.util.PriorityQueue<Pair<HexCell, Int>>(compareBy { it.second })

        for (i in 0 until size) {
            val startCell = if (player == Player.PLAYER_1) HexCell(0, i) else HexCell(i, 0)
            if (board[startCell] != opponent) {
                val cost = if (board[startCell] == player) 0 else 1
                distMap[startCell] = cost
                pq.add(startCell to cost)
            }
        }

        while (pq.isNotEmpty()) {
            val (current, currentDist) = pq.poll()!!
            if (currentDist > (distMap[current] ?: 999)) continue

            val isEnd = if (player == Player.PLAYER_1) current.row == size - 1 else current.col == size - 1
            if (isEnd) return currentDist

            for (neighbor in HexEngine.getNeighbors(current, size)) {
                if (board[neighbor] != opponent) {
                    val weight = if (board[neighbor] == player) 0 else 1
                    val newDist = currentDist + weight
                    if (newDist < (distMap[neighbor] ?: 999)) {
                        distMap[neighbor] = newDist
                        pq.add(neighbor to newDist)
                    }
                }
            }
        }

        return 999
    }

    /**
     * Bridge defense: In Hex, a "bridge" is two stones separated by 2 hexes sharing 2 empty neighbors.
     * If opponent plays in one neighbor, AI must immediately place in the second neighbor to secure bridge!
     */
    private fun findBridgeDefenseMove(
        board: Map<HexCell, Player>,
        size: Int,
        aiPlayer: Player
    ): HexCell? {
        val aiStones = board.filter { it.value == aiPlayer }.keys

        for (s1 in aiStones) {
            for (s2 in aiStones) {
                if (s1 == s2) continue
                // Check if s1 and s2 share exactly 2 neighbors
                val n1 = HexEngine.getNeighbors(s1, size).toSet()
                val n2 = HexEngine.getNeighbors(s2, size).toSet()
                val shared = n1.intersect(n2).filter { !board.containsKey(it) || board[it] == aiPlayer.opponent() }

                if (shared.size == 2) {
                    val first = shared[0]
                    val second = shared[1]
                    // If opponent played in one of shared cells, take the other!
                    if (board[first] == aiPlayer.opponent() && !board.containsKey(second)) {
                        return second
                    }
                    if (board[second] == aiPlayer.opponent() && !board.containsKey(first)) {
                        return first
                    }
                }
            }
        }
        return null
    }
}
