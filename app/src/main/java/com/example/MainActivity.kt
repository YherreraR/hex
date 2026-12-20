package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.example.hex.model.toColors
import com.example.hex.ui.screens.GameScreen
import com.example.hex.ui.screens.HomeScreen
import com.example.hex.ui.screens.SettingsScreen
import com.example.hex.ui.screens.StatsScreen
import com.example.hex.ui.screens.TutorialScreen
import com.example.hex.viewmodel.HexViewModel
import com.example.ui.theme.MyApplicationTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MyApplicationTheme {
                HexAppNavHost()
            }
        }
    }
}

@Composable
fun HexAppNavHost(
    viewModel: HexViewModel = viewModel()
) {
    val navController = rememberNavController()
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val history by viewModel.gameHistory.collectAsStateWithLifecycle()
    val stats by viewModel.gameStats.collectAsStateWithLifecycle()

    val colors = uiState.theme.toColors()

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = colors.bgGradientStart
    ) {
        NavHost(
            navController = navController,
            startDestination = "home"
        ) {
            composable("home") {
                HomeScreen(
                    uiState = uiState,
                    onStartGame = { size, mode, diff ->
                        viewModel.startNewGame(boardSize = size, gameMode = mode, aiDifficulty = diff)
                        navController.navigate("game")
                    },
                    onSelectTheme = { theme ->
                        viewModel.setTheme(theme)
                    },
                    onNavigateToTutorial = { navController.navigate("tutorial") },
                    onNavigateToStats = { navController.navigate("stats") },
                    onNavigateToSettings = { navController.navigate("settings") }
                )
            }

            composable("game") {
                GameScreen(
                    uiState = uiState,
                    onMakeMove = { cell -> viewModel.makeMove(cell) },
                    onTriggerSwap = { viewModel.triggerPieRuleSwap() },
                    onUndo = { viewModel.undoMove() },
                    onRedo = { viewModel.redoMove() },
                    onRequestHint = { viewModel.requestAiHint() },
                    onResetGame = { viewModel.startNewGame() },
                    onToggleSound = { viewModel.toggleSound() },
                    onBackToHome = { navController.popBackStack("home", false) }
                )
            }

            composable("tutorial") {
                TutorialScreen(
                    colors = colors,
                    onBack = { navController.popBackStack() }
                )
            }

            composable("stats") {
                StatsScreen(
                    stats = stats,
                    history = history,
                    colors = colors,
                    onClearHistory = { viewModel.clearHistory() },
                    onBack = { navController.popBackStack() }
                )
            }

            composable("settings") {
                SettingsScreen(
                    uiState = uiState,
                    onToggleCoordinates = { viewModel.toggleCoordinates() },
                    onToggleSound = { viewModel.toggleSound() },
                    onSelectTheme = { theme -> viewModel.setTheme(theme) },
                    onBack = { navController.popBackStack() }
                )
            }
        }
    }
}
