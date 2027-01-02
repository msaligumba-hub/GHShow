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
- Built in and offline: **KJV, ASV, BSB** (Berean Standard Bible) and **Ang Dating Biblia (1905)** — all public domain — **ASND**, Ang Salita ng Diyos (2025), which Biblica shares free under CC BY-SA 4.0 (see assets/bibles/ASND-LICENSE.txt), and **MBBTAG**, Magandang Balita Biblia (2005), used with the Philippine Bible Society's permission to the church (see assets/bibles/MBBTAG-LICENSE.txt). Bible slides show no credit line; each version's credit is listed in ⚙ Settings → Bibles → Credits.
- **NASB, NKJV** and other copyrighted versions come from [API.Bible](https://api.bible) with your own free key (⚙ Settings → Bibles). Verses are kept on this computer for 30 days, as API.Bible's terms allow; **Prepare this service for offline** saves a service's verses ahead of time.
- **TPT** and other versions that can't be built in: **Paste a verse** — copy from your Bible app; GH Show keeps it and shows the copyright line.
- **NASB1995** is built in from the church's own file (The Lockman Foundation's credit is in ⚙ Settings → Bibles → Credits). Words in [brackets] are the translators' supplied words, as the file gives them.
- **NLT** (the current text) and **NLT1996** (the first edition) are built in from the church's own files, with Tyndale's credit in ⚙ Settings → Bibles → Credits. See assets/bibles/NLT-LICENSE.txt for what was fixed in the files.
- **Add a Bible file** (⚙ Settings → Bibles): a Bible the church has its own copy of can be added from its file (Zefania-style XML, or a Word file holding that XML). It works offline and stays on that computer only: it is never part of GH Show, its downloads or the backups.
- **The look of Bible verses**: above a passage, **Template** gives all Bible verses one of the text styles (or one of your own), and **Edit look…** changes the font size, font, boldness, color, ALL CAPS, shadow or outline, alignment and where the verse sits. Long verses still shrink to fit the screen.

**Slides tab**: welcome, announcement, sermon points, offering… with their own background if you like.
**Before-service countdown** rotates chosen slides with *Service starts in 4:32* and shows the logo at zero.

Verses and slides can be added to a service with **+ Add to this service**; they stay on this computer.

## Voice command

Press **🎤 Voice** at the top of the window. When the speaker says a Bible reference with its chapter and verse, in English
(*"John chapter 3 verse 16"*, *"First Corinthians 13 verse 4"*), GH Show **puts it on the screen at once** in **NASB1995**.
**Next** goes on through a range; say another reference to jump there.

- **During a Canva design or a PowerPoint, PDF or Word file**, the verse appears on top and the presentation stays where it was. **Esc** (or **Next** after the last verse) goes back to it.
- **Another version:** name it with the reference (*"John 3:16 in the King James"*) or ask afterwards (*"let's read that in the NLT"*). It applies to that passage; the next reference is back in the usual version.
  Names understood: King James, New King James, New American Standard, American Standard, NLT / New Living Translation, NIV, ESV, Berean, Passion, Ang Dating Biblia, Magandang Balita, *"in Tagalog"* (MBBTAG) and ASND.
  NKJV, NIV and ESV need to be set up under ⚙ Settings → Bibles; otherwise the verse shows in the usual version.
- **Speaker on Zoom:** on the computer that plays the call, ⚙ **Settings → Voice command → Listen to → Listen to this computer's sound** (Windows). The speaker needs nothing installed.
  It hears everything that computer plays, including through headphones, and not people in the room.
- **ElevenLabs (online, paid):** ⚙ **Settings → Voice command → Speech engine → ElevenLabs**, paste an API key with the **Speech to Text** permission and **Save key**.
  **The speaker talks in** is English unless you change it; there is no accent setting.
  The sound is sent to ElevenLabs while 🎤 Voice is on. If it can't be reached, GH Show uses the offline engine. Set this on the computer that does the listening.
- ⚙ **Settings → Voice command**: choose the microphone (a feed of the speaker's mic from the mixer works best) and the Bible version.
- **Tagalog is not reliable yet.** Tagalog book names are often understood, but Tagalog and Spanish numbers (*"tatlumpu at tatlo"*, *"disiseis"*) are usually misheard.
- **No microphone on the church computer?** Install GH Show on a laptop that has one (both on the same network). On the laptop, ⚙ **Settings → Voice command → Send to another GH Show**:
  type the church computer's address and PIN (on the church computer: **📡 OBS and phones → Connect OBS and phones**, with *Let new phones connect* on). Press **🎤 Voice** on the laptop;
  the church computer shows the verses in its own voice Bible version. If the church computer's address changes, connect again. The Bible version is chosen on the church computer.
- A book name the engine gets wrong is matched to the closest book, but only when **chapter** and **verse** are both said ("Zephaniah chapter 1 verse 2"). Saying it that way is the most reliable.
- It checks every couple of seconds while someone is still talking, so it doesn't wait for a pause. Mid-sentence it acts once two more words follow the reference.
- It only listens while the button is on, and it is off each time GH Show starts. It works offline; no sound is saved or sent anywhere.
- A chapter on its own ("Genesis chapter 1") is opened but not shown. While **Stop presenting**, a video, or the countdown is up, the verse is opened and not shown.
- **Practice** mode lets you try it without changing the screens. **Clear text** (Esc) removes a verse that shouldn't be there.
- If Windows blocks the microphone: Windows Settings → Privacy & security → Microphone → allow desktop apps.
- Speech recognition: Whisper (OpenAI, MIT) and Silero VAD (MIT), run by sherpa-onnx (Apache 2.0).

## Media, text style and the look of GH Show

- **Media tab**: your images and videos in folders (Backgrounds, Worship loops, Announcements, or make your own), plus the built-in backgrounds.
  Add files, a whole folder, or drag them in. **Clicking a file only cues it in Next** — check it, choose *Wait on the first frame*, *Play right away*, *Loop*
  or *Use as the background*, then **Go live** (Enter). Videos with sound are marked 🔊. **Clear** fades a video and its sound out.
- ⚙ **Settings → Text style**: ten templates (Classic, Big and Bold, Hymn, Scripture, Lower Third…), size, boldness, any font on this computer,
  position, shadow or outline, color and ALL CAPS — for all songs, one song, or all Bible verses.
- **Appearance**: Dark, Dim or Light, any accent color, bigger buttons.
- **Logo**: the church seal or any picture or short video, centered or full screen, and what the stage screen shows.
- **Keyboard shortcuts**: change any key, or use a clicker or foot pedal. Inter, Montserrat, Merriweather and Space Grotesk come built in (SIL Open Font License). PDF pages are drawn with Mozilla's pdf.js (Apache License 2.0, see renderer/vendor/pdfjs).

## Today's queue, Canva and files

- **While a video is live** (your own video, YouTube or Facebook, or a video background behind the words, marked BACKGROUND), a bar shows at the top of **Today's queue**: **❚❚ Pause / ▶ Play**, a seek bar you drag to move forward or back, **−10s** and **+10s**, and the time (*1:23 / 4:56*). The projector, the OBS main-screen link and the small Projector preview follow it. With no projector screen on, the Projector preview keeps the time. **K** pauses or plays, **Shift+←** and **Shift+→** jump 10 seconds. **Stop presenting** remembers where the video was, and **Resume** brings it back paused at that spot.
- **Today's queue** (right side, under the previews) holds the backgrounds, videos, Canva designs and files for the service you picked (or for today if there is none). Put things in with **＋** on a tile in Media or **＋ Queue** in Canva & files; right-click a tile to move it or take it out. **Clear queue** takes everything out (it stays in Media and Canva & files). Click a tile to cue it in Next (a file opens its pages in the middle). **BG** on a photo or video makes it the background behind the words; **None** goes back to words on black. An empty queue offers **Use the last queue**.
- **Media tab**: the built-in backgrounds are under *All files* and *Built-in backgrounds*. **All / Photos / Videos** and **Find by name** narrow the list (YouTube and Facebook links count as videos).
- **Canva & files tab**:
  - **Canva**: paste the design's link (Share → copy link, with access set to *Anyone with the link*) or its embed code (Share → More → Embed). It plays from Canva full screen, so it needs internet. After **Go live**, Space, →, the phone remote or **Next ›** go to the next page; ← or **‹ Back** go back. The OBS main-screen link shows its own copy, which does not follow Next. The OBS lower third shows the words of the live page (the title and up to two more lines, up to about 180 characters), read from the projector's copy, so it needs the projector screen on; words that are part of a picture can't be read. Canva's own toolbar is hidden on the projector and stage screens. For a service without internet, download the design from Canva as a PDF and add it under Files instead.
  - **Its pages in the middle**: click a Canva design in the queue or the list and its pages show in the middle like a song's parts (scroll when there are many). GH Show takes a picture of each page by opening the design in the background, a few seconds a page, so it needs internet. Click a page to show it on the projector: if the design isn't live yet it goes live first, then moves to that page. The live page is marked LIVE and shows in the Projector preview. **Start over** loads the design again from page 1.
  - **Edit in Canva ↗** (above the pages, or ⋯ on the design) opens the design in Canva in the web browser, signed in to your Canva account. After changing it, press **Start over** to show the new version and **Refresh pages** for new pictures. Canva's editor can't run inside GH Show.
  - **PowerPoint, PDF and Word**: **+ Add a file** or drag it in. Each slide or page becomes a picture you click through like a song, on the projector, the stage screen and the OBS main-screen link (not the lower third). PowerPoint and Word files are turned into pictures with Microsoft PowerPoint or Word if the computer has them, otherwise with the free LibreOffice; without either, save the file as a PDF first. To keep a PowerPoint's transitions and animations, choose **⋯ → Play in PowerPoint** on the file (this computer needs Microsoft PowerPoint): PowerPoint then shows it over the projector screen, Next and Back drive it, and the OBS lower third shows each slide's first lines (on a slide whose lines appear one click at a time, the line that just appeared). The OBS main-screen link, the stage screen and quick messages still use the still pictures or stay underneath. A file added before this version has to be added again. Files are kept in GH Show's data folder (not in the Google Drive backup, like videos).
- **Set list → ✎ Edit list**: ↑ ↓ change the order and × takes an item out. For a GH Song Book service, a signed-in leader's change is saved to GH Song Book too, so the band sees it; anyone else's × only hides the song on this computer (**Show hidden songs** brings it back).

## Updates

GH Show checks GitHub for a new version when it starts and every 3 hours, downloads it in the background, and shows **⬆ Update ready** at the top. Click it (or ⚙ Settings → Updates → **Restart and update**) when no one is watching the screens, or just close GH Show after the service: the update installs on its own. Songs, settings and backups are kept.

For developers: every push to main builds the installer and publishes a GitHub Release named after the version in package.json, so bump the version for each update.

## Templates (the look of a song)

Above each song: **Template ▾** gives every slide of that song a look in one click, and **Edit look…** opens the editor. In the editor you can drag the words to any spot on the screen (drag the corner to resize), set the size, font, line-up, color and effect, and keep the current background with it. **Save as my template…** stores it under My templates so any song can use it. Change a template and click **Update "name"**: every song using it changes too.

## YouTube and Facebook videos

Media tab → **▶ YouTube or Facebook link…** → paste the link (Share → Copy link). Facebook videos, reels and lives must be **Public**. It goes into the **YouTube** folder and is cued in Next, with a muted preview you can play to check it. **Go live** plays it full screen on the projector with sound; Pause and Restart are next to the live preview, and **K** pauses. Nothing is downloaded: the computer needs internet, YouTube may show an ad first, and some owners block playing outside YouTube (the preview tells you). The OBS main-screen link shows it muted (take the sound from the mixer).

## OBS, phones and quick messages

- **OBS on the other computer:** ⚙ Settings → **Connect OBS and phones…** shows two links. In OBS, add a **Browser** source, paste a link, width 1920, height 1080.
  - `…/broadcast` is the lyrics, Bible verse and Canva page words only, with a see-through background, for the livestream.
  - `…/projector` is the same picture as the main screen.
- **Phones and tablets:** scan the QR code (same window) on the church Wi-Fi and type the 4-digit PIN. Give each phone a role: Remote, Worship leader (words and chords), Speaker (next and back only), Stage view, or Messages (quick messages only). Turn off "Let new phones connect" once everyone is in.
- **Stage screen:** ⚙ **Settings → Screens** sets its text size (Normal, Large or Extra large) and turns chords on or off. It applies to the stage monitor and to phones and tablets on **Stage view**; text still shrinks when a slide would not fit.
- **Quick message** (header button or **M**): parking, ushers, nursery, find a person, or your own text, at the top or bottom of the projector and on the stage screen, for 30 s to "until I clear it". **Shift+M** clears it.
- **Follow the worship leader:** if instant leader mode is set up in GH Song Book, tick "The projector follows the worship leader" and the projector moves with the leader's Lead mode.
- The first time, Windows asks whether GH Show may use the network: click **Allow** (private networks).

## Built so far

Everything from the plan: operator window, projector, stage screen with chords, GH Song Book sync and set lists, backgrounds and moving backgrounds, shortcuts you can change, practice mode, crash recovery, local and Google Drive backups, FreeShow import and export, Bibles (KJV, ASV, BSB, ADB, ASND and MBBTAG built in; more with an API.Bible key), slides and countdown, media with cue-first, folders, filters and a day's queue, Canva designs, PowerPoint, PDF and Word files, set list editing, text styles and templates, themes, logo, OBS links, phone remotes and quick messages.

## For developers

```
npm install
npm run speech   # once: the voice command's models
npm test
npm start
```
Built-in backgrounds are generated by `scripts/` during the GitHub build.
