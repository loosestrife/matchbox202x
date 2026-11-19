# Flammenwerfer/app/src/main/res/xml/backup_rules.xml

## Purpose
The full-backup-content rules file for the Flammenwerfer app, consumed by the Android auto-backup system on API 31+ (Android 12+).

## Role in the architecture
Wired into the app via the `<application>` attribute `android:fullBackupContent="@xml/backup_rules"` in the Android manifest. It governs which of the app's data is included/excluded from cloud auto-backup. Currently it contains no active rules.

## Key exports / API
- `<full-backup-content>` root element.
- The only content is a commented-out sample:
  - `<!-- <include domain="sharedpref" path="."/> -->`
  - `<!-- <exclude domain="sharedpref" path="device.xml"/> -->`
- With everything commented out, the file defines an empty set of explicit include/exclude rules (i.e. it relies on platform defaults for what is backed up).

## Dependencies
- Imports: nothing internal.
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` (`android:fullBackupContent="@xml/backup_rules"`).

## Notes
- The file's header comment notes it is ignored on devices older than API 31. On API 31+ it is the file that controls auto-backup; the older `data_extraction_rules.xml` covers the extraction/transfer side.
- No `<include>`/`<exclude>` are active, so nothing is explicitly forced in or out of backup.
