# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ui/theme/Theme.kt

## Purpose
Material3 theme entry point: `FlammenwerferTheme` composable that applies dynamic color (Material You) on Android 12+, falling back to the fixed `Purple`/`Pink` palette from `Color.kt`, with the typography from `Type.kt`.

## Role in the architecture
Applied by every screen (`MainActivity`, `CardsActivity`, `PlayMediaActivity`, `SendIntentActivity`) as the outermost wrapper of the Compose UI, so the whole app shares one theme.

## Key exports / API
- `@Composable fun FlammenwerferTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit
  )`:
  - Picks `darkColorScheme` / `lightColorScheme` from the `Purple80/40`, `PurpleGrey80/40`, `Pink80/40` values.
  - `dynamicColor` (default true) → `dynamicDarkColorScheme` / `dynamicLightColorScheme` when `Build.VERSION.SDK_INT >= Build.VERSION_CODES.S` (Android 12+), otherwise the fixed scheme.
  - Wraps `content` in `MaterialTheme(colorScheme = ..., typography = Typography)`.

## Dependencies
- Imports: `android.os.Build`, `androidx.compose.foundation.isSystemInDarkTheme`, `androidx.compose.material3.MaterialTheme` / `ColorScheme` / `dynamicColorScheme`, `androidx.compose.runtime.Composable`, `androidx.compose.ui.platform.LocalContext`.
- Used by: `MainActivity`, `CardsActivity`, `PlayMediaActivity`, `SendIntentActivity` (each wraps its UI in `FlammenwerferTheme`).

## Notes
- `Typography` is passed positionally; the fixed palette from `Color.kt` is only the pre-S / dynamic-off fallback.
- Standard Android Studio template structure; no custom logic beyond the dynamic-color gate.
