# Flammenwerfer/app/src/main/java/org/xintent/flammenwerfer/XIntentCatalogParser.kt

## Purpose
Parses the session's capability catalog (the `/api/tags` JSON) into the target models the UI shows. It answers "which apps on the desktop can accept `fs.SendTo`, which can play `media.Play`, and which expose web cards," and fetches the catalog over HTTP.

## Role in the architecture
The session advertises every registered app and the intents each supports. Flammenwerfer's "send to," "play on," and "open card" pickers all drive off this file so the phone only offers destinations that actually exist in the X session. It is the shared consumer of `/api/tags`; `XIntentClient` re-exports `parseSendToTargets`/`parseMediaPlayTargets`, and the activities call `fetchApiTags` + the relevant parser.

## Key exports / API
- `object XIntentCatalogParser`
- `extractReplacementText(responseBody)`: first JSON object's `text`/`replacementText`/`replacement` field (used for text-processed results).
- `parseAppCards(tagsJsonResponse)`: apps with web cards → `List<XIntentClient.AppCardModel>` (appId, name, description, mainCard, cards list).
- `parseSendToTargets(tagsJsonResponse)`: → `List<XIntentClient.SendToTarget>`. Candidates from `intents["fs.SendTo"]`/`["fs.SaveAs"]` arrays plus apps whose `intents` object has those keys; falls back to clipboard-capable apps, then to a default `cool-clips` target.
- `parseMediaPlayTargets(tagsJsonResponse)`: → `List<XIntentClient.MediaPlayTarget>` from `intents["media.Play"]` + apps advertising `media.Play`.
- `fetchApiTags(context)` / `fetchRemoteTagsJson(context)`: GET `<serverUrl>/api/tags` (5 s timeouts, `X-Forwarded-By: flammenwerfer`), returns `XIntentClient.Result` / raw JSON string.
- Private helpers: `extractRootObject`, `extractAppsObject`, `parseCardNames`, `hasWebCards`, `extractIntentAppList`, `supportsSendTo`, `supportsClipboard`, `formatSendToTarget` (friendly names for `cool-clips`, `user-phone:flammenwerfer`, `dlna-*`; resolves `Accept` from `media.Play`/`fs.SendTo`; sets `supportsMediaPlay`).

## Dependencies
- Imports: `android.content.Context`, `android.util.Log`, `kotlinx.coroutines.Dispatchers/withContext`, `org.json.JSONObject`, `config.XIntentPreferences`, `core.XIntentLogManager`, `protocol.XIntentProtocolParser`, `HttpURLConnection`/`URL`.
- Used by: `XIntentClient` (re-exports `parseSendToTargets`, `parseMediaPlayTargets`), `SendIntentController` (`fetchApiTags` + `parseSendToTargets`), `PlayMediaController` (`fetchApiTags` + `parseMediaPlayTargets`, with one retry), `MainActivity` (`fetchApiTags` + `parseAppCards`), `XIntentJSBridge` (`fetchApiTags` for web cards), `XIntentDocumentsProvider` (`extractReplacementText`), `XIntentDispatcher` (`extractReplacementText`).

## Notes
- `formatSendToTarget` hardcodes friendly labels for well-known apps: `cool-clips` → "Cool Clips (Desktop Clipboard & Files)", `user-phone:flammenwerfer` → "User Phone (Flammenwerfer)", and any `dlna-<id>` app is rendered as a DLNA media renderer.
- `supportsMediaPlay` is true when the app advertises `media.Play` OR its id starts with `dlna-` (DLNA renderers).
- `parseSendToTargets` de-duplicates candidates with a `linkedSetOf` so each target appears once even if listed under multiple intents.
- `fetchRemoteTagsJson` returns null on any network/HTTP failure; callers decide the fallback (e.g. `SendIntentController` offers a default desktop target).
