# Privacy policy

_Last updated: 25 December 2026_

Girly DeskGalleria works on your PC. The app has no account, no ads, no analytics and no tracking, and it does not
upload your photos, videos or settings anywhere.

## What the app reads

- Photos and videos inside the folders you add, to show them and make thumbnails.
- Details stored in those files (camera, date, size and, if present, GPS coordinates), only to show them in the
  Details panel. Coordinates are shown as text; no map service is contacted.

## What the app saves

Everything is saved on your PC:

| Where | What |
| --- | --- |
| `%APPDATA%\DeskGalleria\settings.json` | Your settings, the folders you added and your favorites |
| `%APPDATA%\DeskGalleria\library.json` | The list of photos and videos found in those folders |
| `%APPDATA%\DeskGalleria\thumbs` | Small previews of your photos and videos |
| `%LOCALAPPDATA%\com.deskgalleria.app` | Working files of the WebView2 component that draws the window |

You can clear the previews in Settings. To remove everything, uninstall the app and delete these folders. Your photos
are not touched.

## What the app changes

A photo or video is moved only when you choose "Move to Recycle Bin". Copying puts the image or its path on the Windows
clipboard, where other apps can read it. If clipboard history or sync is on in Windows, Windows handles that copy.

## Microsoft WebView2

The window is drawn by Microsoft Edge WebView2, which is part of Windows 11. Microsoft updates it and may collect
diagnostic data according to your Windows privacy settings and the
[Microsoft privacy statement](https://privacy.microsoft.com/privacystatement). If WebView2 is missing, the installer
downloads it from Microsoft.

## Changes and questions

Changes to this policy are published in this file. For questions, open an issue at
https://github.com/redhouanee/girly-deskgalleria/issues. Issues are public, so do not post personal information.
