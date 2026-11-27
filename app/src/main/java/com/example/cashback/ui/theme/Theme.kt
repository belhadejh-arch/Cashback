package com.example.cashback.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFFF45116),
    onPrimary = Color.White,
    primaryContainer = Color(0xFF9F3D0B),
    secondary = Color(0xFFF9B93A),
    onSecondary = Color(0xFF2A1405),
    background = Color(0xFF090604),
    surface = Color(0xFF16110E),
    onBackground = Color(0xFFFAF3EC),
    onSurface = Color(0xFFFAF3EC),
    error = Color(0xFFB3261E)
)

private val LightColorScheme = lightColorScheme(
    primary = Color(0xFFD83A0C),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFDEADD),
    secondary = Color(0xFFF9B93A),
    onSecondary = Color(0xFF2A1405),
    background = Color(0xFFFAF3EC),
    surface = Color(0xFFFFFFFF),
    onBackground = Color(0xFF1D1310),
    onSurface = Color(0xFF1D1310),
    error = Color(0xFFB3261E)
)

@Composable
fun CashBackTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        content = content
    )
}
