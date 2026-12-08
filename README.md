# GH Show

Lyrics, Bible and slides projection for **Greater Heights Christian Worship Center**, built for Windows.
GH Show works with [GH Song Book](https://github.com/msaligumba-hub/GHSongBook): songs, set lists and keys come from there.

## Get the installer

1. Open the **Actions** tab of this repository.
2. Click the newest **Build GH Show** run with a green check.
3. Under **Artifacts**, download **GH-Show-Setup**, unzip it, and run `GH-Show-Setup-….exe`.

Windows may say *"Windows protected your PC"* because the app is not signed with a paid certificate.
Click **More info → Run anyway**.

## First start

1. ⚙ **Settings → GH Song Book**: sign in with a band member's name and PIN. GH Show keeps a sign-in key, never the PIN.
2. ⚙ **Settings → Screens**: choose which screen is the **Projector** and which is the **Stage**. **Identify screens** flashes a number on each one.
   No second screen yet? Tick *Show projector and stage as windows* to try it on one screen.
3. Pick the service in **Set list**, click a song, and press **Space**.

## Keys

| Key | Does |
|---|---|
| Space or → | Next part (and the next song at the end) |
| ← | Previous part |
| 1–9 | Verse 1–9 |
| C / P / B / T / E / I | Chorus (again for Chorus 2) / Pre-Chorus / Bridge / Tag / Ending / Intro |
| Page Down / Page Up | Next / previous song |
| Esc | Clear the words (background stays) |
| Shift + Esc | Stop presenting — words fade out, the logo shows, and Space won't start the next song by accident |
| Shift + B | Black screen |
| L | Logo |
| Ctrl + P | Practice mode — click through without changing the screens |

Shortcuts pause while you type in a box.

## Where things are saved

`%APPDATA%\GH Show` holds the songs, set lists and settings, plus a dated copy each day for 30 days.
If GH Show closes unexpectedly it offers to pick up where you left off; the projector shows the logo meanwhile.

## Google Drive backups

GH Show backs up its songs, slides and settings to a **GH Show Backups** folder in the Google Drive that runs GH Song Book —
a few minutes after changes and once a day, keeping the last 30. ⚙ **Settings → Backups → Backup and restore** shows them and restores any of them.

This needs GH Song Book's Apps Script to be up to date (it gained `showBackup` in December 2026):
open the Apps Script project, replace **Code.gs** with the one from the [GHSongBook repository](https://github.com/msaligumba-hub/GHSongBook/blob/main/Code.gs),
then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**, and allow Google Drive access when asked.

## Import and export

**Import / Export** (bottom of the left panel) reads FreeShow `.project` and `.show` files (or a whole folder of them), ChordPro and plain text.
Imported songs go into GH Song Book for the whole band (Leaders and Admins), or stay on this computer only.
Export writes a FreeShow `.project`, FreeShow `.show` files, ChordPro or plain text — for this service or all songs.

## Bible and slides

**Bible tab**: type a reference in English or Tagalog (*John 3:16-18*, *Juan 3:16*, *1 Cor 13:4-7*, *Awit 23*), pick a main version and one to show side by side.
- Built in and offline: **KJV, ASV, BSB** (Berean Standard Bible) and **Ang Dating Biblia (1905)** — all public domain.
- **NASB, NKJV** and other copyrighted versions come from [API.Bible](https://api.bible) with your own free key (⚙ Settings → Bibles). Verses are kept on this computer for 30 days, as API.Bible's terms allow; **Prepare this service for offline** saves a service's verses ahead of time.
- **TPT** and other versions that can't be built in: **Paste a verse** — copy from your Bible app; GH Show keeps it and shows the copyright line.

**Slides tab**: welcome, announcement, sermon points, offering… with their own background if you like.
**Before-service countdown** rotates chosen slides with *Service starts in 4:32* and shows the logo at zero.

Verses and slides can be added to a service with **+ Add to this service**; they stay on this computer.

## Media, text style and the look of GH Show

- **Media tab**: your images and videos in folders (Backgrounds, Worship loops, Announcements, or make your own), plus the built-in backgrounds.
  Add files, a whole folder, or drag them in. **Clicking a file only cues it in Next** — check it, choose *Wait on the first frame*, *Play right away*, *Loop*
  or *Use as the background*, then **Go live** (Enter). Videos with sound are marked 🔊. **Clear** fades a video and its sound out.
- ⚙ **Settings → Text style**: ten templates (Classic, Big and Bold, Hymn, Scripture, Lower Third…), size, boldness, any font on this computer,
  position, shadow or outline, color and ALL CAPS — for all songs, one song, or all Bible verses.
- **Appearance**: Dark, Dim or Light, any accent color, bigger buttons.
- **Logo**: the church seal or any picture or short video, centered or full screen, and what the stage screen shows.
- **Keyboard shortcuts**: change any key, or use a clicker or foot pedal. Inter, Montserrat, Merriweather and Space Grotesk come built in (SIL Open Font License).

## Built so far

Operator window · projector · stage screen with chords in the service key · GH Song Book sync · built-in backgrounds · shortcuts · practice mode · crash recovery · daily local backups.

Coming next: Google Drive backup, FreeShow import/export, Bible and slides, media and text styles, OBS links, phone remotes.

## For developers

```
npm install
npm test
npm start
```
Built-in backgrounds are generated by `scripts/` during the GitHub build.
