# Flammenwerfer/app/src/main/res/values/themes.xml

## Purpose
The theme/style resource file for the Flammenwerfer app. It defines the Android themes applied to the app's windows.

## Role in the architecture
Provides the two themes referenced by the Android manifest: the app-wide `Theme.Flammenwerfer` and a special translucent theme for the text-processing activity. Because Flammenwerfer is a Compose app, these are mostly window-level themes (the Compose UI supplies its own Material3 theming at runtime), so this file mostly controls window chrome rather than the card UI.

## Key exports / API
- `Theme.Flammenwerfer` — parent `android:Theme.Material.Light.NoActionBar` (the default app theme, no action bar).
- `Theme.ProcessTextTranslucent` — parent `android:Theme.Material.Light.Dialog`, with:
  - `android:windowIsTranslucent` = `true`
  - `android:windowBackground` = `@android:color/transparent`
  - `android:windowNoTitle` = `true`
  - `android:windowIsFloating` = `true`
  - `android:backgroundDimEnabled` = `false`

## Dependencies
- Imports: nothing internal (references only the framework `android:` theme parents).
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` — `Theme.Flammenwerfer` on the application and most activities; `Theme.ProcessTextTranslucent` on `.ProcessTextActivity`.

## Notes
- `Theme.ProcessTextTranslucent` is deliberately translucent/floating so that the `PROCESS_TEXT` action does not steal window focus or dim the background — the file's own comment notes it is "to prevent window focus loss". Don't convert it to a solid, dimming theme.
