# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/ProcessTextActivity.kt

## Purpose
A transparent activity handling Android `ACTION_PROCESS_TEXT` (long-press text menu) for the three "XIntent Action 1/2/3" menu items: forwards selected text to a configured desktop target app and optionally replaces the selection in place.

## Role in the architecture
Bridges the Android system text-selection menu to the XINTENT bus. The manifest registers three `activity-alias` entries (`ProcessTextAction1/2/3`, declared in reverse order "due to a binder mistake"), each targeting this activity, so `intent.component` identifies which action slot was invoked. It resolves the target app from `XIntentPreferences` and dispatches a text-process intent via `XIntentDispatcher`.

## Key exports / API
- `ProcessTextActivity` (`ComponentActivity`, `exported=false`, translucent theme `Theme.ProcessTextTranslucent`):
  - `onCreate`: returns if the action is not `ACTION_PROCESS_TEXT` or the text is blank; reads `EXTRA_PROCESS_TEXT` and `EXTRA_PROCESS_TEXT_READONLY` (readonly → `canReplace=false`); maps `intent.component.className` suffix (`ProcessTextAction2` / `ProcessTextAction3`, default 1) to an action index; resolves the target app via `XIntentPreferences.getTargetApp`; launches `XIntentDispatcher.sendTextProcessIntent` on `lifecycleScope`.
  - `handleProcessResult(result, canReplace, targetApp)` (private): on success, if `canReplace` and the response has `replacementText`, calls `setResult(RESULT_OK, EXTRA_PROCESS_TEXT=…)` to replace the selection in the calling app; otherwise shows a "Sent" toast.

## Dependencies
- Imports: `XIntentPreferences` (internal); `lifecycleScope` + coroutines.
- References (same package): `XIntentDispatcher.sendTextProcessIntent`, `XIntentClient.Result`.
- Used by: `AndroidManifest.xml` (three `activity-alias` entries with `ACTION_PROCESS_TEXT` + `text/plain`); the translucent theme is defined in `res/values/themes.xml`.

## Notes
- The activity is deliberately short-lived: it always `finish()`es after dispatch, and the translucent theme is used to "prevent window focus loss" (see `themes.xml` comment).
- The action-index → target-app mapping is user-configurable from the `MainActivity` settings screen.
