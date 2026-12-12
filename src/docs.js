// GH Show — PowerPoint, PDF and Word files turned into pictures, one per slide or page, so they can be shown like slides.
// PDF: drawn page by page with pdf.js (in a hidden window, see main.js).
// PowerPoint: Microsoft PowerPoint exports each slide as a picture, if it is installed; otherwise LibreOffice makes a PDF first.
// Word: Microsoft Word or LibreOffice makes a PDF first.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const SLIDES = /\.(pptx?|pptm|ppsx?|ppsm|potx?|odp|key)$/i;
const WORDS = /\.(docx?|docm|odt|rtf)$/i;
const PDF = /\.pdf$/i;
const kindOf = (f) => (PDF.test(f) ? 'pdf' : SLIDES.test(f) ? 'slides' : WORDS.test(f) ? 'words' : null);
const LABEL = { pdf: 'PDF', slides: 'PowerPoint', words: 'Word' };
const EXTENSIONS = ['pdf', 'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'ppsm', 'pot', 'potx', 'odp', 'key', 'doc', 'docx', 'docm', 'odt', 'rtf'];

function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { err.stdout = String(stdout || ''); err.stderr = String(stderr || ''); reject(err); } else resolve(String(stdout || ''));
    });
  });
}

// PowerShell scripts for Microsoft Office. Office is only closed again if GH Show opened it,
// so a PowerPoint or Word someone already has open stays open.
const PS_SLIDES = String.raw`param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$pp = New-Object -ComObject PowerPoint.Application
$before = $pp.Presentations.Count
$pres = $pp.Presentations.Open($In, -1, 0, 0)
try {
  $w = 1920
  $h = [int][Math]::Round(1920 * $pres.PageSetup.SlideHeight / $pres.PageSetup.SlideWidth)
  $n = 0
  foreach ($s in $pres.Slides) {
    if ($s.SlideShowTransition.Hidden -eq -1) { continue }
    $n++
    $s.Export((Join-Path $Out ('p{0:D3}.png' -f $n)), 'PNG', $w, $h)
  }
  Write-Output "PAGES $n"
} finally {
  $pres.Close()
  if ($before -eq 0) { $pp.Quit() }
}
`;
const PS_WORDS = String.raw`param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$wd = New-Object -ComObject Word.Application
$before = $wd.Documents.Count
$wd.DisplayAlerts = 0
$doc = $wd.Documents.Open($In, $false, $true, $false)
try { $doc.ExportAsFixedFormat($Out, 17) } finally {
  $doc.Close(0)
  if ($before -eq 0) { $wd.Quit() }
}
Write-Output 'PDF OK'
`;

async function powershell(script, args, timeoutMs) {
  const f = path.join(os.tmpdir(), `ghshow-${process.pid}-${Date.now()}.ps1`);
  fs.writeFileSync(f, '\ufeff' + script, 'utf8');
  try { return await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f, ...args], timeoutMs); }
  finally { try { fs.unlinkSync(f); } catch (e) { /* gone */ } }
}

function findLibreOffice() {
  if (process.platform !== 'win32') return 'soffice';
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)']) {
    if (!base) continue;
    const f = path.join(base, 'LibreOffice', 'program', 'soffice.exe');
    if (fs.existsSync(f)) return f;
  }
  return null;
}
async function libreToPdf(file, tmp) {
  const lo = findLibreOffice();
  if (!lo) throw new Error('nolibre');
  const profile = 'file:///' + path.join(tmp, 'lo-profile').replace(/\\/g, '/').replace(/^\/+/, '');
  await run(lo, [`-env:UserInstallation=${profile}`, '--headless', '--convert-to', 'pdf', '--outdir', tmp, file], 3 * 60 * 1000);
  const pdf = fs.readdirSync(tmp).find((f) => /\.pdf$/i.test(f));
  if (!pdf) throw new Error('LibreOffice could not open this file.');
  return path.join(tmp, pdf);
}

const pngSize = (f) => { const b = Buffer.alloc(24); const fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

// file: the original; outDir: an empty folder for the pages; renderPdf(pdfPath, outDir) draws a PDF's pages there.
// Returns { pages: [{ name, w, h }], via } where name is the file name inside outDir.
async function convert(file, outDir, renderPdf, log = () => {}) {
  const kind = kindOf(file);
  if (!kind) throw new Error('GH Show can show PowerPoint, PDF and Word files here. Pictures and videos go in the Media tab.');
  fs.mkdirSync(outDir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghshow-doc-'));
  try {
    if (kind === 'pdf') return { pages: await renderPdf(file, outDir), via: 'pdf' };
    const win = process.platform === 'win32';
    if (kind === 'slides' && win && !/\.(odp|key)$/i.test(file)) {
      try {
        const out = await powershell(PS_SLIDES, ['-In', file, '-Out', outDir], 5 * 60 * 1000);
        const files = fs.readdirSync(outDir).filter((f) => /^p\d+\.png$/i.test(f)).sort();
        if (files.length) return { pages: files.map((name) => ({ name, ...pngSize(path.join(outDir, name)) })), via: 'powerpoint' };
        log('powerpoint export made no pages', out);
      } catch (e) { log('powerpoint', e.message, e.stderr); }
    }
    if (kind === 'words' && win && !/\.odt$/i.test(file)) {
      try {
        const pdf = path.join(tmp, 'doc.pdf');
        await powershell(PS_WORDS, ['-In', file, '-Out', pdf], 3 * 60 * 1000);
        if (fs.existsSync(pdf)) return { pages: await renderPdf(pdf, outDir), via: 'word' };
      } catch (e) { log('word', e.message, e.stderr); }
    }
    let pdf;
    try { pdf = await libreToPdf(file, tmp); }
    catch (e) {
      log('libreoffice', e.message, e.stderr);
      const app = kind === 'slides' ? 'PowerPoint' : 'Word';
      throw new Error(`To show this file, this computer needs Microsoft ${app} or the free LibreOffice. Or save it as a PDF (File → Save as → PDF) and add the PDF.`);
    }
    return { pages: await renderPdf(pdf, outDir), via: 'libreoffice' };
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* in use */ }
  }
}

module.exports = { convert, kindOf, LABEL, EXTENSIONS };
