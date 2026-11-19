# Flammenwerfer/app/src/main/res/values/colors.xml

## Purpose
The color resource file for the Flammenwerfer app. It defines named `<color>` resources.

## Role in the architecture
A standard Android resource file. In practice it holds the default color palette scaffolded by the Android Studio project template; the Flammenwerfer UI is Compose-based and does not currently consume these colors, so this file is effectively vestigial.

## Key exports / API
- `purple_200` = `#FFBB86FC`
- `purple_500` = `#FF6200EE`
- `purple_700` = `#FF3700B3`
- `teal_200` = `#FF03DAC5`
- `teal_700` = `#FF018786`
- `black` = `#FF000000`
- `white` = `#FFFFFFFF`

## Dependencies
- Imports: nothing internal.
- Used by: nothing (no references to these color names were found anywhere in the app; the file is unused template residue).

## Notes
- These are the stock Android Studio template colors, not a Flammenwerfer brand palette. Safe to delete or repurpose if you want to trim the resource surface.
