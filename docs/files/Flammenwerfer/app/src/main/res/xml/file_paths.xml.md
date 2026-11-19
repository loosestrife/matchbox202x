# Flammenwerfer/app/src/main/res/xml/file_paths.xml

## Purpose
The `FileProvider` paths configuration for the Flammenwerfer app. It maps logical path names to filesystem locations that the app's `FileProvider` can expose as `content://` URIs.

## Role in the architecture
Feeds the `androidx.core.content.FileProvider` declared in the Android manifest (authority `org.xintent.flammenwerfer.fileprovider`). This is how the app can safely hand files (e.g. media or blobs) to other apps / the system via shareable URIs with `grantUriPermissions`, which is how Flammenwerfer surfaces files produced on the phone to the rest of the X session / Android.

## Key exports / API
- `<cache-path name="cache_files" path="." />` — exposes the app's internal cache directory (whole directory) under the name `cache_files`.
- `<external-path name="external_files" path="." />` — exposes the external (shared) storage root for the app (whole directory) under the name `external_files`.

## Dependencies
- Imports: nothing internal.
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` — referenced by the `FileProvider`'s `<meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />`.

## Notes
- Both entries use `path="."`, i.e. they expose the entire named directory tree, not a subfolder. That is broad by design for sharing, but keep it in mind if you tighten file exposure.
- `external-path` maps to the app-visible external storage, not the app-specific external dir; `cache-path` is internal and is not user-visible in the normal file manager.
