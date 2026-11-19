# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Type.kt

## Purpose
Typography definition for the app: a single `Typography` val that overrides `bodyLarge` (16sp font, 24sp line height, 0.5sp letter spacing).

## Role in the architecture
Part of the standard Compose template theme trio (Color / Type / Theme). Fed into `FlammenwerferTheme` in `Theme.kt` as the `typography` argument, so the overridden `bodyLarge` applies app-wide.

## Key exports / API
- `val Typography = Typography(
    bodyLarge = TextStyle(
        fontSize = 16.sp,
        lineHeight = 24.sp,
        letterSpacing = 0.5.sp,
    ),
)`.

## Dependencies
- Imports: `androidx.compose.material3.Typography`, `androidx.compose.ui.text.TextStyle`, `androidx.compose.ui.unit.sp`.
- Used by: `Theme.kt` only (the `FlammenwerferTheme` composable).

## Notes
- Only `bodyLarge` is customized; all other text styles use Material3 defaults.
- Standard Android Studio template typography; no custom fonts.
