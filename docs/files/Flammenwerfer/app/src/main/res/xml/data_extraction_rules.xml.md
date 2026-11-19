# Flammenwerfer/app/src/main/res/xml/data_extraction_rules.xml

## Purpose
The data-extraction-rules file for the Flammenwerfer app (API 31+/Android 12+), controlling what data is included in cloud backup and device-to-device transfer.

## Role in the architecture
Wired into the app via the `<application>` attribute `android:dataExtractionRules="@xml/data_extraction_rules"` in the Android manifest. On API 31+ devices it is the mechanism that decides which app data is extracted for cloud backup and for device transfer. Currently it contains no active rules.

## Key exports / API
- `<data-extraction-rules>` root element.
- `<cloud-backup>` block: present but empty (the `<include>`/`<exclude>` sample is commented out).
- `<device-transfer>` block: entirely commented out (not active).
- With no active rules, the file contributes no explicit include/exclude behavior.

## Dependencies
- Imports: nothing internal.
- Used by: `Flammenwerfer/app/src/main/AndroidManifest.xml` (`android:dataExtractionRules="@xml/data_extraction_rules"`).

## Notes
- Pairs with `backup_rules.xml`: `backup_rules.xml` is the full-backup-content list, while this file scopes cloud-backup and device-transfer extraction. Both are currently rule-free.
- The file's header points to the Android 12 backup/restore XML-changes documentation for the rule syntax.
