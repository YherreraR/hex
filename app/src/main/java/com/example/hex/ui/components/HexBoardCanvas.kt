package com.example.hex.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import com.example.hex.model.HexCell
import com.example.hex.model.Player
import com.example.hex.model.ThemeColors
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.math.sqrt

private data class BoardMetrics(
    val radius: Float,
    val hexWidth: Float,
    val startX: Float,
    val startY: Float
) {
    fun cellCenter(row: Int, col: Int): Offset {
        val cx = startX + col * hexWidth + row * (hexWidth * 0.5f)
        val cy = startY + row * (radius * 1.5f)
        return Offset(cx, cy)
    }
}

private fun computeBoardMetrics(
    boundsX: Float,
    boundsY: Float,
    boardSize: Int,
    scale: Float,
    offset: Offset
): BoardMetrics {
    val hexWidthToRadius = sqrt(3f)
    val totalGridCols = 1.5f * boardSize + 1.0f
    val totalGridRows = 1.5f * boardSize + 2.4f

    val radiusByWidth = boundsX / (totalGridCols * hexWidthToRadius)
    val radiusByHeight = boundsY / totalGridRows
    val radius = (minOf(radiusByWidth, radiusByHeight) * scale).coerceAtLeast(4f)

    val hexWidth = hexWidthToRadius * radius
    val totalWidth = totalGridCols * hexWidth
    val totalHeight = totalGridRows * radius

    val startX = (boundsX - totalWidth) / 2f + offset.x + (hexWidth * 1.35f)
    val startY = (boundsY - totalHeight) / 2f + offset.y + (radius * 2.05f)

    return BoardMetrics(
        radius = radius,
        hexWidth = hexWidth,
        startX = startX,
        startY = startY
    )
}

@Composable
fun HexBoardCanvas(
    boardSize: Int,
    board: Map<HexCell, Player>,
    winningPath: List<HexCell>,
    lastMove: HexCell?,
    aiHintCell: HexCell?,
    colors: ThemeColors,
    showCoordinates: Boolean,
    isInteractive: Boolean,
    onCellClicked: (HexCell) -> Unit,
    modifier: Modifier = Modifier
) {
    // Zoom and Pan transform state
    var scale by remember(boardSize) { mutableStateOf(1f) }
    var offset by remember(boardSize) { mutableStateOf(Offset.Zero) }

    val transformableState = rememberTransformableState { zoomChange, offsetChange, _ ->
        scale = (scale * zoomChange).coerceIn(0.75f, 3.0f)
        offset += offsetChange
    }

    // Infinite pulse for winning path and AI hint
    val infiniteTransition = rememberInfiniteTransition(label = "PulseTransition")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.45f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(750, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "PulseAlpha"
    )

    val textMeasurer = rememberTextMeasurer()

    Box(
        modifier = modifier
            .transformable(state = transformableState)
            .pointerInput(boardSize, board, isInteractive) {
                if (isInteractive) {
                    detectTapGestures { tapOffset ->
                        val metrics = computeBoardMetrics(
                            boundsX = size.width.toFloat(),
                            boundsY = size.height.toFloat(),
                            boardSize = boardSize,
                            scale = scale,
                            offset = offset
                        )

                        // Find closest hex cell center within circumradius
                        var closestCell: HexCell? = null
                        var minDistance = Float.MAX_VALUE

                        for (r in 0 until boardSize) {
                            for (c in 0 until boardSize) {
                                val center = metrics.cellCenter(r, c)
                                val dist = hypot(tapOffset.x - center.x, tapOffset.y - center.y)
                                if (dist <= metrics.radius && dist < minDistance) {
                                    minDistance = dist
                                    closestCell = HexCell(r, c)
                                }
                            }
                        }

                        closestCell?.let { cell ->
                            onCellClicked(cell)
                        }
                    }
                }
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val metrics = computeBoardMetrics(
                boundsX = size.width,
                boundsY = size.height,
                boardSize = boardSize,
                scale = scale,
                offset = offset
            )
            val radius = metrics.radius
            val hexWidth = metrics.hexWidth

            val winningSet = winningPath.toSet()
            val winner = winningPath.firstOrNull()?.let { board[it] }

            // 1. Draw Hexagon Grid Cells
            for (r in 0 until boardSize) {
                for (c in 0 until boardSize) {
                    val cell = HexCell(r, c)
                    val center = metrics.cellCenter(r, c)

                    val isWinningCell = cell in winningSet
                    val isLastMove = (lastMove == cell)
                    val isAiHint = (aiHintCell == cell)
                    val owner = board[cell]

                    drawHexCell(
                        centerX = center.x,
                        centerY = center.y,
                        radius = radius,
                        owner = owner,
                        isWinningCell = isWinningCell,
                        isLastMove = isLastMove,
                        isAiHint = isAiHint,
                        pulseAlpha = pulseAlpha,
                        colors = colors
                    )

                    // Draw Coordinates label if enabled and empty
                    if (showCoordinates && owner == null && radius > 18f) {
                        val coordText = cell.toCoordString()
                        val style = TextStyle(
                            color = colors.textPrimary.copy(alpha = 0.35f),
                            fontSize = (radius * 0.36f).sp,
                            textAlign = TextAlign.Center
                        )
                        val textLayout = textMeasurer.measure(coordText, style)
                        drawText(
                            textLayoutResult = textLayout,
                            topLeft = Offset(
                                center.x - textLayout.size.width / 2f,
                                center.y - textLayout.size.height / 2f
                            )
                        )
                    }
                }
            }

            // 2. Draw Player Side Border Bands OUTSIDE the outer hex edges
            // Top & Bottom = Player 1, Left & Right = Player 2
            drawSideBorders(
                boardSize = boardSize,
                metrics = metrics,
                colors = colors,
                winner = winner,
                pulseAlpha = pulseAlpha
            )

            // 3. Draw Continuous Winning Connection Path from Side to Opposite Side
            if (winningPath.isNotEmpty() && winner != null) {
                drawWinningConnectionLine(
                    winningPath = winningPath,
                    winner = winner,
                    metrics = metrics,
                    colors = colors,
                    pulseAlpha = pulseAlpha
                )
            }

            // 4. Draw Edge Labels (A-K along top, 1-11 along left)
            if (showCoordinates && radius > 10f) {
                drawGridHeaderCoordinates(
                    boardSize = boardSize,
                    metrics = metrics,
                    colors = colors,
                    textMeasurer = textMeasurer
                )
            }
        }
    }
}

private fun DrawScope.drawHexCell(
    centerX: Float,
    centerY: Float,
    radius: Float,
    owner: Player?,
    isWinningCell: Boolean,
    isLastMove: Boolean,
    isAiHint: Boolean,
    pulseAlpha: Float,
    colors: ThemeColors
) {
    val path = Path()
    for (i in 0 until 6) {
        val angleRad = (Math.PI / 180.0) * (60 * i - 30) // Pointy-topped hex
        val x = centerX + radius * cos(angleRad).toFloat()
        val y = centerY + radius * sin(angleRad).toFloat()
        if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()

    // 1. Fill base background
    val fillColor = when (owner) {
        Player.PLAYER_1 -> colors.p1Color
        Player.PLAYER_2 -> colors.p2Color
        null -> colors.hexEmptyFill
    }

    if (owner != null) {
        // 3D Stone Effect gradient
        val stoneGradient = Brush.radialGradient(
            colors = listOf(
                if (owner == Player.PLAYER_1) colors.p1Light else colors.p2Light,
                fillColor
            ),
            center = Offset(centerX - radius * 0.2f, centerY - radius * 0.2f),
            radius = radius * 1.1f
        )
        drawPath(path = path, brush = stoneGradient)
    } else {
        drawPath(path = path, color = fillColor)
    }

    // 2. Stroke Hexagon Border
    val strokeColor = if (isWinningCell || isAiHint) {
        colors.winHighlight.copy(alpha = pulseAlpha)
    } else {
        colors.hexBorder
    }

    val strokeWidth = if (isWinningCell) radius * 0.20f else if (isLastMove) radius * 0.12f else 2.5f

    drawPath(
        path = path,
        color = strokeColor,
        style = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )

    // 3. Highlight Last Move or Stone Accent
    if (owner != null) {
        drawCircle(
            color = Color.White.copy(alpha = 0.25f),
            radius = radius * 0.25f,
            center = Offset(centerX - radius * 0.22f, centerY - radius * 0.22f)
        )

        if (isLastMove) {
            drawCircle(
                color = Color.White.copy(alpha = 0.9f),
                radius = radius * 0.22f,
                center = Offset(centerX, centerY),
                style = Stroke(width = radius * 0.08f)
            )
        }
    }

    if (isAiHint && owner == null) {
        drawCircle(
            color = colors.winHighlight.copy(alpha = pulseAlpha * 0.85f),
            radius = radius * 0.34f,
            center = Offset(centerX, centerY)
        )
    }
}

private fun DrawScope.drawSideBorders(
    boardSize: Int,
    metrics: BoardMetrics,
    colors: ThemeColors,
    winner: Player?,
    pulseAlpha: Float
) {
    val radius = metrics.radius
    val hexWidth = metrics.hexWidth
    val borderWidth = radius * 0.28f
    val shiftDist = radius * 0.25f

    val p1Color = if (winner == Player.PLAYER_1) {
        colors.p1Light.copy(alpha = 0.7f + 0.3f * pulseAlpha)
    } else {
        colors.p1Color
    }
    val p2Color = if (winner == Player.PLAYER_2) {
        colors.p2Light.copy(alpha = 0.7f + 0.3f * pulseAlpha)
    } else {
        colors.p2Color
    }

    val strokeStyle = Stroke(width = borderWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)

    // Top Edge (Player 1 - connects Top to Bottom)
    val topPath = Path()
    for (c in 0 until boardSize) {
        val center = metrics.cellCenter(0, c)
        val yShift = -shiftDist
        if (c == 0) {
            topPath.moveTo(center.x - hexWidth * 0.5f, center.y - radius * 0.5f + yShift)
        }
        topPath.lineTo(center.x, center.y - radius + yShift)
        topPath.lineTo(center.x + hexWidth * 0.5f, center.y - radius * 0.5f + yShift)
    }
    drawPath(topPath, color = p1Color, style = strokeStyle)

    // Bottom Edge (Player 1 - connects Top to Bottom)
    val bottomPath = Path()
    val maxR = boardSize - 1
    for (c in 0 until boardSize) {
        val center = metrics.cellCenter(maxR, c)
        val yShift = shiftDist
        if (c == 0) {
            bottomPath.moveTo(center.x - hexWidth * 0.5f, center.y + radius * 0.5f + yShift)
        }
        bottomPath.lineTo(center.x, center.y + radius + yShift)
        bottomPath.lineTo(center.x + hexWidth * 0.5f, center.y + radius * 0.5f + yShift)
    }
    drawPath(bottomPath, color = p1Color, style = strokeStyle)

    // Left Edge (Player 2 - connects Left to Right)
    val leftShiftX = -shiftDist * 0.866f
    val leftShiftY = shiftDist * 0.5f
    val leftPath = Path()
    for (r in 0 until boardSize) {
        val center = metrics.cellCenter(r, 0)
        if (r == 0) {
            leftPath.moveTo(center.x - hexWidth * 0.5f + leftShiftX, center.y - radius * 0.5f + leftShiftY)
        }
        leftPath.lineTo(center.x - hexWidth * 0.5f + leftShiftX, center.y + radius * 0.5f + leftShiftY)
        if (r < boardSize - 1) {
            leftPath.lineTo(center.x + leftShiftX, center.y + radius + leftShiftY)
        }
    }
    drawPath(leftPath, color = p2Color, style = strokeStyle)

    // Right Edge (Player 2 - connects Left to Right)
    val rightShiftX = shiftDist * 0.866f
    val rightShiftY = -shiftDist * 0.5f
    val rightPath = Path()
    val maxC = boardSize - 1
    for (r in 0 until boardSize) {
        val center = metrics.cellCenter(r, maxC)
        if (r == 0) {
            rightPath.moveTo(center.x + hexWidth * 0.5f + rightShiftX, center.y - radius * 0.5f + rightShiftY)
        } else {
            rightPath.lineTo(center.x + hexWidth * 0.5f + rightShiftX, center.y - radius * 0.5f + rightShiftY)
        }
        rightPath.lineTo(center.x + hexWidth * 0.5f + rightShiftX, center.y + radius * 0.5f + rightShiftY)
    }
    drawPath(rightPath, color = p2Color, style = strokeStyle)
}

private fun DrawScope.drawWinningConnectionLine(
    winningPath: List<HexCell>,
    winner: Player,
    metrics: BoardMetrics,
    colors: ThemeColors,
    pulseAlpha: Float
) {
    val radius = metrics.radius
    val hexWidth = metrics.hexWidth
    val firstCenter = metrics.cellCenter(winningPath.first().row, winningPath.first().col)
    val lastCenter = metrics.cellCenter(winningPath.last().row, winningPath.last().col)

    val path = Path()
    if (winner == Player.PLAYER_1) {
        path.moveTo(firstCenter.x, firstCenter.y - radius * 0.95f)
    } else {
        path.moveTo(firstCenter.x - hexWidth * 0.48f, firstCenter.y)
    }

    for (cell in winningPath) {
        val c = metrics.cellCenter(cell.row, cell.col)
        path.lineTo(c.x, c.y)
    }

    if (winner == Player.PLAYER_1) {
        path.lineTo(lastCenter.x, lastCenter.y + radius * 0.95f)
    } else {
        path.lineTo(lastCenter.x + hexWidth * 0.48f, lastCenter.y)
    }

    drawPath(
        path = path,
        color = colors.winHighlight.copy(alpha = 0.75f * pulseAlpha),
        style = Stroke(width = radius * 0.28f, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )
    drawPath(
        path = path,
        color = Color.White.copy(alpha = 0.95f),
        style = Stroke(width = radius * 0.10f, cap = StrokeCap.Round, join = StrokeJoin.Round)
    )
}

private fun DrawScope.drawGridHeaderCoordinates(
    boardSize: Int,
    metrics: BoardMetrics,
    colors: ThemeColors,
    textMeasurer: TextMeasurer
) {
    val radius = metrics.radius
    val hexWidth = metrics.hexWidth
    val fontSize = (radius * 0.38f).coerceAtLeast(8f).sp
    val styleP1 = TextStyle(color = colors.p1Light, fontSize = fontSize, fontWeight = FontWeight.SemiBold)
    val styleP2 = TextStyle(color = colors.p2Light, fontSize = fontSize, fontWeight = FontWeight.SemiBold)

    // Top Column letters (A, B, C...)
    for (c in 0 until boardSize) {
        val letter = ('A' + c).toString()
        val center = metrics.cellCenter(0, c)
        val labelY = center.y - radius * 1.55f
        val layout = textMeasurer.measure(letter, styleP1)
        drawText(
            layout,
            topLeft = Offset(center.x - layout.size.width / 2f, labelY - layout.size.height / 2f)
        )
    }

    // Left Row numbers (1, 2, 3...)
    for (r in 0 until boardSize) {
        val number = (r + 1).toString()
        val center = metrics.cellCenter(r, 0)
        val labelX = center.x - hexWidth * 0.95f
        val layout = textMeasurer.measure(number, styleP2)
        drawText(
            layout,
            topLeft = Offset(labelX - layout.size.width / 2f, center.y - layout.size.height / 2f)
        )
    }
}
