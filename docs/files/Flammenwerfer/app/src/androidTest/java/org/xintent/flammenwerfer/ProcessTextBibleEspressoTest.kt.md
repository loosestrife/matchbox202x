# Flammenwerfer/app/src/androidTest/java/org/xintent/flammenwerfer/ProcessTextBibleEspressoTest.kt

## Purpose
Instrumented Espresso test of the `PROCESS_TEXT` → Bible-lookup flow: long-tap Flammenwerfer's text box, pick "XIntent Action 2" from Android's floating text-action popup (which is the `ProcessTextAction2` alias bound to the `cool-bible` desktop app), and verify the `[Mt 28:20]` reference is replaced in place by the Matthew 28:20 verse the desktop's `cool-bible` returns.

## Role in the architecture
On-device E2E check of the phone's text-processing bridge: the manifest's three `ProcessTextAction1/2/3` activity-aliases (all → `ProcessTextActivity`, `ACTION_PROCESS_TEXT` for `text/plain`) let the user route Android's long-press text menu into the XINTENT bus; `ProcessTextActivity` action slot 2 is configured here to target `cool-bible`, which runs on the desktop in the same X session. The test therefore exercises the full loop — Android system popup → `ProcessTextActivity` → `XIntentDispatcher.sendTextProcessIntent` (HTTP) → desktop `cool-bible` → `ui.TextProcess` replacement text → `setResult(RESULT_OK, EXTRA_PROCESS_TEXT=…)` → the reference rewritten inside the phone's text box.

## Key exports / API
- Class `ProcessTextBibleEspressoTest`, `@RunWith(AndroidJUnit4::class)`:
  - `scenario: ActivityScenario<MainActivity>?` (kept for teardown).
  - `setUp()`: instrumentation args `serverUrl` (default `http://127.0.0.1:12358`) and `hostname` (default `user-phone`) → `XIntentPreferences.setServerUrl`/`setHostname`; `XIntentPreferences.setTargetApp(context, 2, "cool-bible")` (action slot 2 → cool-bible); launches `MainActivity` via `ActivityScenario`.
  - `tearDown()`: closes the scenario.
  - Single test `longTapProcessTextAction2PullsMt2820IntoTextbox()`:
    1. Espresso: replaces the text of `android.R.id.edit` (the Flammenwerfer text box) with `Great Commission: [Mt 28:20]`.
    2. `longClick()` on the text box to trigger Android's floating `PROCESS_TEXT` selection toolbar; sleeps 400 ms.
    3. Clicks `XIntent Action 2` in the platform popup root (`isPlatformPopup`); if not directly visible, first clicks the "More options" overflow (content description containing "More"), sleeps 300 ms, then clicks `XIntent Action 2` there. Asserts the action was actually clickable.
    4. Waits up to 15 s (200 ms poll) for `MainActivity.instance.processTextEditBox.text` to contain the expected KJV verse: *"Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen."*
    5. Espresso: asserts the text box now contains both `Great Commission: 20` (the rewritten bracket) and the full expected verse.

## Dependencies
- Imports: `androidx.test.core.app.{ActivityScenario, ApplicationProvider}`, `androidx.test.espresso.Espresso.onView`, `androidx.test.espresso.action.ViewActions.{click, longClick, replaceText}`, `androidx.test.espresso.assertion.ViewAssertions.matches`, `androidx.test.espresso.matcher.RootMatchers.isPlatformPopup`, `androidx.test.espresso.matcher.ViewMatchers.{isDisplayed, withContentDescription, withId, withText}`, `androidx.test.ext.junit.runners.AndroidJUnit4`, `androidx.test.platform.app.InstrumentationRegistry`, `org.hamcrest.CoreMatchers.{allOf, containsString}`, `org.junit.{After, Assert.assertTrue, Before, Test, runner.RunWith}`.
- Same package (no import): `MainActivity` (`instance`, `processTextEditBox`), `config.XIntentPreferences` (`setServerUrl`, `setHostname`, `setTargetApp`).
- Used by: `tests/test_atd_process_text_bible.js` — the orchestrator first checks `cool-bible.bible.lookupReferenceFormatted('[Mt 28:20]')` directly, sets up `adb reverse tcp:<port>`, starts Xvfb `:98` + `cool-service-lighter` + the `cool-bible` daemon, then launches `org.xintent.flammenwerfer.ProcessTextBibleEspressoTest#longTapProcessTextAction2PullsMt2820IntoTextbox` via `adb ... am instrument`.

## Notes
- **Requires the live E2E stack**: cool-http-bridge + a `cool-bible` desktop app in the same X session on port 12358 (adb-reversed to the ATD emulator); standalone the test will fail at the 15 s wait for the verse.
- **Mutates app state**: `serverUrl`, `hostname`, and the action-2 target app are overwritten for the run and not restored.
- The popup interaction is deliberately defensive: "XIntent Action 2" can sit either in the toolbar itself or behind the "More options" overflow depending on how many text actions the platform shows, so both roots are tried.
- The assertion in step 5 (`Great Commission: 20`) proves in-place replacement of the `[Mt 28:20]` bracket by the `EXTRA_PROCESS_TEXT` result, not just an appended string.
