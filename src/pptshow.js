// GH Show — plays a PowerPoint file in PowerPoint itself, over the projector screen, so its transitions,
// animations and videos are kept. A PowerShell helper stays running and holds PowerPoint; it takes one
// JSON command per line and answers with the slide it is on and that slide's words.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// what PowerPoint should be showing for what GH Show has on the projector (null: keep it out of sight)
const pptWant = (p) => (p && p.mode === 'lyrics' && p.doc && p.doc.ppt && !p.over ? { id: p.doc.ppt, n: p.doc.n } : null);

const SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class GH {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, IntPtr t);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
}
'@
# per-monitor, or the window lands off the projector when the screens are scaled differently
[void][GH]::SetProcessDpiAwarenessContext([IntPtr](-4))
$script:pp = $null; $script:pres = $null; $script:win = $null; $script:file = ''; $script:map = @(); $script:h = [IntPtr]::Zero; $script:ours = $false

# closes the file; PowerPoint itself stays for the next one unless -Quit
function Close-Show([switch]$Quit) {
  if ($script:win) { try { $script:win.View.Exit() } catch {} }
  if ($script:pres) { try { $script:pres.Saved = -1; $script:pres.Close() } catch {} }
  # PowerPoint is only closed if nobody else has a file open in it
  $script:pres = $null; $script:win = $null; $script:file = ''; $script:h = [IntPtr]::Zero
  if (-not $Quit) { return }
  if ($script:pp -and $script:ours) { try { if ($script:pp.Presentations.Count -eq 0) { $script:pp.Quit() } } catch {} }
  $script:pp = $null
}
# the window the operator is typing in gets the keyboard back after PowerPoint takes it
function Restore-Focus($fg) {
  if ([GH]::GetForegroundWindow() -ne $fg) { [GH]::keybd_event(0xE8, 0, 0, [IntPtr]::Zero); [GH]::keybd_event(0xE8, 0, 2, [IntPtr]::Zero); [void][GH]::SetForegroundWindow($fg) }
}
function Open-Show($c) {
  Close-Show
  if (-not $script:pp) {
    $script:ours = -not (Get-Process POWERPNT -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
    $script:pp = New-Object -ComObject PowerPoint.Application
  }
  $script:pres = $script:pp.Presentations.Open($c.file, -1, 0, 0)
  $script:map = @($script:pres.Slides | Where-Object { $_.SlideShowTransition.Hidden -ne -1 } | ForEach-Object { $_.SlideIndex })
  $set = $script:pres.SlideShowSettings
  $set.ShowPresenterView = 0
  $set.AdvanceMode = 1          # only when GH Show says so
  $script:win = $set.Run()
  for ($i = 0; $i -lt 100 -and $script:h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 50; $script:h = [GH]::FindWindow('screenClass', [IntPtr]::Zero) }
  if ($script:h -eq [IntPtr]::Zero) { throw "PowerPoint didn't start the slideshow." }
  $script:file = $c.file
}
function Get-Clicks { @($script:win.View.Slide.TimeLine.MainSequence | Where-Object { $_.Timing.TriggerType -eq 1 }).Count }
function Get-Page { $i = $script:win.View.Slide.SlideIndex; [Array]::IndexOf($script:map, $i) + 1 }
# the words for the lower third: what the last click brought in, else everything that can be seen
function Get-Words {
  $slide = $script:win.View.Slide
  $now = $script:win.View.GetClickIndex()
  $at = @{}; $n = 0   # shape:paragraph (0 = the whole shape) -> the click that brings it in
  foreach ($e in @($slide.TimeLine.MainSequence)) {
    if ($e.Timing.TriggerType -eq 1) { $n++ }
    if ($e.Exit -ne -1) { $k = "$($e.Shape.Id):$([int]$e.Paragraph)"; if (-not $at.ContainsKey($k)) { $at[$k] = $n } }
  }
  $seen = @(); $new = @()
  foreach ($s in $slide.Shapes) {
    if (-not ($s.HasTextFrame -and $s.TextFrame.HasText)) { continue }
    $r = $s.TextFrame.TextRange
    for ($p = 1; $p -le $r.Paragraphs().Count; $p++) {
      $g = $at["$($s.Id):$p"]; if ($null -eq $g) { $g = $at["$($s.Id):0"] }
      if ($null -ne $g -and $g -gt $now) { continue }
      $t = @($r.Paragraphs($p).Text -split '[\r\n\v]+' | Where-Object { $_.Trim() })
      $seen += $t
      if ($g -and $g -eq $now) { $new += $t }
    }
  }
  if ($new.Count) { $new } else { $seen }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $c = $line | ConvertFrom-Json
  $out = @{ id = $c.id }
  try {
    $fg = [GH]::GetForegroundWindow()
    if ($c.cmd -eq 'show') {
      if ($script:file -ne $c.file) { try { Open-Show $c } catch { Close-Show -Quit; Start-Sleep -Milliseconds 1500; Open-Show $c } }
      if ((Get-Page) -ne $c.n) { $script:win.View.GotoSlide($script:map[$c.n - 1]) }
    } elseif ($c.cmd -eq 'hide') {
      if ($script:h -ne [IntPtr]::Zero) { [void][GH]::ShowWindow($script:h, 0) }
    } elseif ($c.cmd -eq 'next' -or $c.cmd -eq 'prev') {
      $v = $script:win.View
      $p = Get-Page
      if ($c.cmd -eq 'next' -and $p -ge $script:map.Count -and $v.GetClickIndex() -ge (Get-Clicks)) { $out.end = $true }
      elseif ($c.cmd -eq 'prev' -and $p -le 1 -and $v.GetClickIndex() -le 0) { $out.end = $true }
      elseif ($c.cmd -eq 'next') { $v.Next() }
      else { $v.Previous() }
    } elseif ($c.cmd -eq 'close') { Close-Show -Quit }
    Restore-Focus $fg
    # after the keyboard is back: PowerPoint drops "on top" when it loses it, so it is set then, without activating,
    # and GH Show's projector window is put directly behind it
    if ($c.cmd -eq 'show' -and $script:h -ne [IntPtr]::Zero) {
      Start-Sleep -Milliseconds 100
      [void][GH]::SetWindowPos($script:h, [IntPtr](-1), $c.x, $c.y, $c.w, $c.h, 0x0050)
      [void][GH]::SetWindowPos([IntPtr][long]$c.under, $script:h, 0, 0, 0, 0, 0x0013)
    }
    if ($script:win) {
      $out.n = Get-Page
      $out.of = $script:map.Count
      try { $out.text = @(Get-Words | Select-Object -First 12) } catch { $out.text = @() }   # words never stop the show
    }
  } catch {
    $out.error = $_.Exception.Message
    Close-Show -Quit  # the next command starts afresh (someone may have closed the slideshow)
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress))
}
Close-Show -Quit
`;

class PptShow {
  constructor(log) { this.log = log || (() => {}); this.proc = null; this.waiting = new Map(); this.seq = 0; }
  start() {
    const file = path.join(os.tmpdir(), `ghshow-ppt-${process.pid}.ps1`);
    fs.writeFileSync(file, '\ufeff' + SCRIPT, 'utf8');
    const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
    let buf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        let msg = null;
        try { msg = JSON.parse(buf.slice(0, i)); } catch (e) { this.log('ppt', buf.slice(0, i)); }
        buf = buf.slice(i + 1);
        const done = msg && this.waiting.get(msg.id);
        if (done) { this.waiting.delete(msg.id); done(msg); }
      }
    });
    proc.stderr.on('data', (d) => this.log('ppt', String(d)));
    const gone = () => { if (this.proc === proc) this.proc = null; for (const done of this.waiting.values()) done({ error: 'PowerPoint helper stopped.' }); this.waiting.clear(); };
    proc.on('exit', gone); proc.on('error', gone);
    proc.stdin.on('error', () => {});
    this.proc = proc;
  }
  // cmd: { cmd: 'show', file, n, x, y, w, h, under: the projector window's handle } | { cmd: 'next' | 'prev' | 'hide' | 'close' }
  send(cmd) {
    if (!this.proc) { if (cmd.cmd === 'hide' || cmd.cmd === 'close') return Promise.resolve({}); this.start(); }
    const id = ++this.seq;
    return new Promise((resolve) => { this.waiting.set(id, resolve); this.proc.stdin.write(JSON.stringify({ ...cmd, id }) + '\n'); });
  }
  // closes the slideshow and ends the helper
  stop() {
    const proc = this.proc;
    if (!proc) return Promise.resolve();
    this.proc = null;
    return new Promise((resolve) => { proc.on('exit', resolve); setTimeout(resolve, 5000); proc.stdin.end(); });
  }
}

module.exports = { PptShow, pptWant };
