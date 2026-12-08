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

## Updates

GH Show checks GitHub for a new version when it starts and every 3 hours, downloads it in the background, and shows **⬆ Update ready** at the top. Click it (or ⚙ Settings → Updates → **Restart and update**) when no one is watching the screens, or just close GH Show after the service: the update installs on its own. Songs, settings and backups are kept.

For developers: every push to main builds the installer and publishes a GitHub Release named after the version in package.json, so bump the version for each update.

## Templates (the look of a song)

Above each song: **Template ▾** gives every slide of that song a look in one click, and **Edit look…** opens the editor. In the editor you can drag the words to any spot on the screen (drag the corner to resize), set the size, font, line-up, color and effect, and keep the current background with it. **Save as my template…** stores it under My templates so any song can use it. Change a template and click **Update "name"**: every song using it changes too.

## YouTube and Facebook videos

Media tab → **▶ YouTube or Facebook link…** → paste the link (Share → Copy link). Facebook videos, reels and lives must be **Public**. It goes into the **YouTube** folder and is cued in Next, with a muted preview you can play to check it. **Go live** plays it full screen on the projector with sound; Pause and Restart are next to the live preview, and **K** pauses. Nothing is downloaded: the computer needs internet, YouTube may show an ad first, and some owners block playing outside YouTube (the preview tells you). The OBS main-screen link shows it muted (take the sound from the mixer).

## OBS, phones and quick messages

- **OBS on the other computer:** ⚙ Settings → **Connect OBS and phones…** shows two links. In OBS, add a **Browser** source, paste a link, width 1920, height 1080.
  - `…/broadcast` is the lyrics and Bible verse only, with a see-through background, for the livestream.
  - `…/projector` is the same picture as the main screen.
- **Phones and tablets:** scan the QR code (same window) on the church Wi-Fi and type the 4-digit PIN. Give each phone a role: Remote, Worship leader (words and chords), Speaker (next and back only), Stage view, or Messages (quick messages only). Turn off "Let new phones connect" once everyone is in.
- **Quick message** (header button or **M**): parking, ushers, nursery, find a person, or your own text, at the top or bottom of the projector and on the stage screen, for 30 s to "until I clear it". **Shift+M** clears it.
- **Follow the worship leader:** if instant leader mode is set up in GH Song Book, tick "The projector follows the worship leader" and the projector moves with the leader's Lead mode.
- The first time, Windows asks whether GH Show may use the network: click **Allow** (private networks).

## Built so far

Everything from the plan: operator window, projector, stage screen with chords, GH Song Book sync and set lists, backgrounds and moving backgrounds, shortcuts you can change, practice mode, crash recovery, local and Google Drive backups, FreeShow import and export, Bibles (KJV, ASV, BSB, ADB built in; more with an API.Bible key), slides and countdown, media with cue-first and folders, text styles and templates, themes, logo, OBS links, phone remotes and quick messages.

## For developers

```
npm install
npm test
npm start
```
Built-in backgrounds are generated by `scripts/` during the GitHub build.
