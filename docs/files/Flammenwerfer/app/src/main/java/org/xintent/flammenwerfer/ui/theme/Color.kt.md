# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Color.kt

## Purpose
Default color palette values for the Flammenwerfer Material3 theme (the stock Android Studio template colors).

## Role in the architecture
Pure constants consumed by `Theme.kt` to build the light/dark `ColorScheme`s. Part of the standard Compose template theme trio (Color / Type / Theme); no logic.

## Key exports / API
- `Purple80`, `PurpleGrey80`, `Pink80` (dark scheme: primary / secondary / tertiary).
- `Purple40`, `PurpleGrey40`, `Pink40` (light scheme).

## Dependencies
- Imports: `androidx.compose.ui.graphics.Color`.
- Used by: `Theme.kt` (the `DarkColorScheme` / `LightColorScheme` definitions).

## Notes
- On Android 12+ the app defaults to dynamic color (Material You), so these values are only the fallback scheme.
