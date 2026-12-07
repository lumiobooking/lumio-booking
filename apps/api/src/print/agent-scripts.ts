import { createHash } from 'crypto';

/*
 * The two PowerShell scripts of the one-touch printer setup, served by the API
 * (so every shop runs the version that matches the server, and the agent
 * updates itself when this file changes).
 *
 * Rules for editing: ASCII only (Windows PowerShell 5.1 reads files in the
 * machine's code page), no backticks and no dollar-brace (this is a JS
 * template string). Windows ships PowerShell 5.1 and System.Drawing, so a shop
 * needs nothing installed.
 */

const AGENT = String.raw`# Lumio Print agent (installed by the one-line setup; updates itself).
$Version = '__VERSION__'
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch {}
# Windows allows 2 open connections per server by default; a reply never closed used one up for good.
try { [Net.ServicePointManager]::DefaultConnectionLimit = 16 } catch {}
$Dir = Split-Path -Parent $PSCommandPath
$Cfg = Get-Content -Raw -Path (Join-Path $Dir 'config.json') | ConvertFrom-Json
$Api = [string]$Cfg.api
$Headers = @{ 'X-Lumio-Device' = [string]$Cfg.token }
Add-Type -AssemblyName System.Drawing
$Mutex = New-Object System.Threading.Mutex($false, 'Local\LumioPrintAgent')
# A copy that was stopped by force leaves the lock "abandoned": that is ours to take, not a reason to quit.
$got = $false
try { $got = $Mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { exit }
$LogFile = Join-Path $Dir 'agent.log'
$BeatFile = Join-Path $Dir 'heartbeat.txt'
$script:FontName = 'Consolas'
try {
  $fams = (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }
  if ($fams -notcontains 'Consolas') { $script:FontName = 'Courier New' }
} catch {}

function Write-Log([string]$m) {
  try {
    if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 1048576)) { Remove-Item $LogFile -Force }
    Add-Content -Path $LogFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $m)
  } catch {}
}

# Every call to the server: a hard time limit on connecting AND on reading,
# no kept-alive connections, and the reply always closed. Invoke-RestMethod
# (Windows PowerShell 5.1) could wait forever on a connection that died (Wi-Fi
# dropped, the PC slept) and leaked connections until none were left: the
# agent looked alive but never printed again until the PC was restarted.
function Invoke-Api([string]$method, [string]$path, [string]$json, [int]$timeoutSec) {
  $req = [System.Net.HttpWebRequest]::Create($Api + $path)
  $req.Method = $method
  $req.Timeout = $timeoutSec * 1000
  $req.ReadWriteTimeout = $timeoutSec * 1000
  $req.KeepAlive = $false
  $req.Headers.Add('X-Lumio-Device', [string]$Cfg.token)
  if ($json) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    $req.ContentType = 'application/json; charset=utf-8'
    $req.ContentLength = $bytes.Length
    $rs = $req.GetRequestStream()
    try { $rs.Write($bytes, 0, $bytes.Length) } finally { $rs.Close() }
  }
  $resp = $null
  $body = ''
  try {
    $resp = $req.GetResponse()
    $rd = New-Object System.IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
    try { $body = $rd.ReadToEnd() } finally { $rd.Close() }
  } finally { if ($resp) { $resp.Close() } }
  if (-not $body) { return $null }
  return ($body | ConvertFrom-Json)
}

function Send-Json([string]$path, $obj) {
  $json = $obj | ConvertTo-Json -Compress -Depth 5
  return Invoke-Api 'POST' $path $json 20
}

# The HTTP status of a failed call (0 = no answer at all).
function Get-StatusCode($err) {
  $ex = $err.Exception
  while ($ex) {
    try { if ($ex.Response) { return [int]$ex.Response.StatusCode } } catch {}
    $ex = $ex.InnerException
  }
  return 0
}

# "I am alive" for the watchdog: written on every round of the loop.
function Write-Beat {
  try { [IO.File]::WriteAllText($BeatFile, (Get-Date -Format 'o')) } catch {}
}

# The watchdog: Windows Task Scheduler runs a tiny script every 2 minutes and
# at sign-in. If this agent has not written its heartbeat for 4 minutes (hung,
# crashed, or the PC woke from sleep) it is stopped and started again - no
# restart of the PC, no reinstall. A .vbs, so no window ever flashes.
$WatchdogVbs = @'
' Lumio Print watchdog - restarts the print agent when it stops answering.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
agent = dir & "\agent.ps1"
If Not fso.FileExists(agent) Then WScript.Quit
If Not fso.FileExists(dir & "\config.json") Then WScript.Quit
beat = dir & "\heartbeat.txt"
If fso.FileExists(beat) Then
  If DateDiff("s", fso.GetFile(beat).DateLastModified, Now) < 240 Then WScript.Quit
End If
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
For Each p In wmi.ExecQuery("SELECT * FROM Win32_Process WHERE Name='powershell.exe'")
  If Not IsNull(p.CommandLine) Then
    If InStr(1, p.CommandLine, "LumioPrint\agent.ps1", 1) > 0 Then p.Terminate
  End If
Next
WScript.Sleep 1500
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & agent & """", 0, False
'@

function Ensure-Watchdog {
  try {
    $vbs = Join-Path $Dir 'watchdog.vbs'
    Set-Content -Path $vbs -Value $WatchdogVbs -Encoding ASCII
    $svc = New-Object -ComObject Schedule.Service
    $svc.Connect()
    $td = $svc.NewTask(0)
    $td.RegistrationInfo.Description = 'Lumio Print - keeps the print agent running'
    $td.Settings.Enabled = $true
    $td.Settings.Hidden = $true
    $td.Settings.StartWhenAvailable = $true
    $td.Settings.DisallowStartIfOnBatteries = $false
    $td.Settings.StopIfGoingOnBatteries = $false
    $td.Settings.ExecutionTimeLimit = 'PT5M'
    $td.Settings.MultipleInstances = 2
    $td.Principal.LogonType = 3
    $tt = $td.Triggers.Create(1)
    $tt.StartBoundary = (Get-Date).AddMinutes(1).ToString('yyyy-MM-ddTHH:mm:ss')
    $tt.Repetition.Interval = 'PT2M'
    $tl = $td.Triggers.Create(9)
    $tl.UserId = [Environment]::UserDomainName + '\' + [Environment]::UserName
    $tl.Delay = 'PT1M'
    $act = $td.Actions.Create(0)
    $act.Path = 'wscript.exe'
    $act.Arguments = '//B //Nologo "' + $vbs + '"'
    [void]$svc.GetFolder('\').RegisterTaskDefinition('LumioPrintWatchdog', $td, 6, $null, $null, 3)
    Write-Log 'watchdog ready'
  } catch { Write-Log ('watchdog: ' + $_) }
}

function Get-PrinterInfo {
  $list = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ })
  $def = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
  return @{ name = $env:COMPUTERNAME; printers = $list; defaultPrinter = [string]$def; version = $Version }
}

function Pick-Font([string]$name) {
  try {
    $fams = (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }
    foreach ($f in @($name, 'Arial', 'Segoe UI', 'Microsoft Sans Serif')) { if ($f -and ($fams -contains $f)) { return $f } }
  } catch {}
  return 'Arial'
}

# rt352: words into lines no wider than $w (a word longer than $w keeps a line of its own).
function Wrap-Greedy($g, $words, $font, [single]$w) {
  $out = New-Object System.Collections.ArrayList
  $cur = ''
  foreach ($wd in $words) {
    if ($cur.Length -eq 0) { $cur = [string]$wd; continue }
    $nx = $cur + ' ' + $wd
    if ($g.MeasureString($nx, $font).Width -le $w) { $cur = $nx } else { [void]$out.Add($cur); $cur = [string]$wd }
  }
  if ($cur.Length -gt 0) { [void]$out.Add($cur) }
  return ,($out.ToArray())
}

# rt352: a dish name that does not fit its cell is broken into even lines
# ("Mat ca ngu dai duong / ham thuoc bac"), never one word left alone below.
function Balance-Lines($g, [string]$s, $font, [single]$w) {
  $s = $s.Trim()
  if ($s.Length -eq 0 -or $g.MeasureString($s, $font).Width -le $w) { return $s }
  $words = @($s -split '\s+')
  $lines = Wrap-Greedy $g $words $font $w
  $n = $lines.Count
  if ($n -lt 2) { return $s }
  $total = [single]$g.MeasureString($s, $font).Width
  $best = $lines
  $target = [single][Math]::Min($w, ($total / $n) * 1.02)
  while ($target -lt $w) {
    $try = Wrap-Greedy $g $words $font $target
    if ($try.Count -le $n) { $best = $try; break }
    $target = [single]($target + $w * 0.04)
  }
  # One short word left alone on the last line takes the word before it down.
  $arr = New-Object System.Collections.ArrayList
  foreach ($bl in $best) { [void]$arr.Add([string]$bl) }
  $k = $arr.Count - 1
  if ($k -ge 1 -and ([string]$arr[$k]) -notmatch ' ') {
    $pw = @(([string]$arr[$k - 1]) -split ' ')
    if ($pw.Count -ge 2) {
      $cand = [string]$pw[$pw.Count - 1] + ' ' + [string]$arr[$k]
      if ($g.MeasureString($cand, $font).Width -le $w) {
        $arr[$k - 1] = ($pw[0..($pw.Count - 2)] -join ' ')
        $arr[$k] = $cand
      }
    }
  }
  return ($arr.ToArray() -join [string][char]10)
}

# Draws one ticket like the bill designer's preview: a normal font, the shop
# name and title large, rules as dashed lines, centred lines centred, amounts
# pinned to the right edge, the total bold, the table huge on kitchen tickets.
#
# The paper is cut to the ticket's own length: many thermal drivers default
# to a very long page (e.g. 80 x 3276 mm), and the printer then feeds the
# whole page - a metre of blank paper after a short bill (Nau Chill, 10/11).
# So the ticket is measured first and the page made exactly that long.
# NOTE: PowerShell variable names ignore case. The page limit used to be $H,
# the same variable as a line's height $h: after the first line the "page" was
# one line tall, so every line became its own page (one cut per line) and the
# receipt-picture print stopped after the first line. It is $Limit now.
function Layout-Ticket($g, [single]$W, [single]$Limit, [bool]$draw) {
  $fam = $script:PsFamily
  $sz = [single]$script:PsSize
  $fN = New-Object System.Drawing.Font($fam, $sz)
  $fB = New-Object System.Drawing.Font($fam, [single]($sz * 1.15), [System.Drawing.FontStyle]::Bold)
  $fT = New-Object System.Drawing.Font($fam, [single]($sz * 1.5), [System.Drawing.FontStyle]::Bold)
  $fH = New-Object System.Drawing.Font($fam, [single]($sz * 2.1), [System.Drawing.FontStyle]::Bold)
  $fG = New-Object System.Drawing.Font($fam, [single]($sz * 0.82))
  $fGB = New-Object System.Drawing.Font($fam, [single]($sz * 0.82), [System.Drawing.FontStyle]::Bold)
  $gws = $null
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, [single]1)
  $pen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
  $ink = [System.Drawing.Brushes]::Black
  $gap = [single]($fN.GetHeight($g) * 0.15)
  $y = [single]0
  # Every font, pen and string format is given back to Windows: they were not,
  # and after a few hundred tickets Windows refused to draw any more
  # ("A generic error occurred in GDI+") until the PC was restarted.
  $sfs = New-Object System.Collections.ArrayList
  try {
  while ($script:PsIndex -lt $script:PsRows.Count) {
    $row = $script:PsRows[$script:PsIndex]
    $role = [string]$row.r
    $text = ([string]$row.t).TrimEnd()
    if ($role -ceq 'q') {
      $qm = @($row.m)
      $qn = $qm.Count
      # rt295: the transfer details beside the QR (80 mm), or under it (58 mm).
      $qt = @()
      if ($row.x) { $qt = @($row.x) }
      $beside = ($qt.Count -gt 0) -and ($W -ge 230)
      $th = [single]($fN.GetHeight($g) * $qt.Count)
      if ($qn -gt 0) {
        $side = [single][Math]::Min($W * 0.62, 170)
        if ($beside) { $side = [single][Math]::Min($W * 0.4, 120) }
        $cell = [single]($side / $qn)
        $x0 = [single](($W - $side) / 2)
        if ($beside) { $x0 = [single]2 }
        $h = [single]($side + $gap * 4)
        if (-not $beside) { $h = [single]($h + $th) }
        if ($y -gt 0 -and ($y + $h) -gt $Limit) { return @{ y = $y; more = $true } }
        $top = [single]($y + $gap * 2)
        if ($draw) {
          for ($qy = 0; $qy -lt $qn; $qy++) {
            $line = [string]$qm[$qy]
            $qx = 0
            while ($qx -lt $line.Length) {
              if ($line[$qx] -ne '1') { $qx++; continue }
              $qe = $qx
              while ($qe -lt $line.Length -and $line[$qe] -eq '1') { $qe++ }
              $g.FillRectangle($ink, [single]($x0 + $qx * $cell), [single]($top + $qy * $cell), [single](($qe - $qx) * $cell + 0.3), [single]($cell + 0.3))
              $qx = $qe
            }
          }
          $tx = [single]0
          $tw = $W
          $ty = [single]($top + $side + $gap)
          $sfq = New-Object System.Drawing.StringFormat
          [void]$sfs.Add($sfq)
          $sfq.Alignment = [System.Drawing.StringAlignment]::Center
          if ($beside) {
            $tx = [single]($side + 12)
            $tw = [single]($W - $tx)
            $ty = [single]($top + ($side - $th) / 2)
            $sfq.Alignment = [System.Drawing.StringAlignment]::Near
          }
          for ($qi = 0; $qi -lt $qt.Count; $qi++) {
            $qf = $fN
            if ($qi -eq 0) { $qf = $fB }
            $g.DrawString([string]$qt[$qi], $qf, $ink, (New-Object System.Drawing.RectangleF($tx, $ty, $tw, $qf.GetHeight($g))), $sfq)
            $ty = [single]($ty + $fN.GetHeight($g))
          }
        }
        $y = [single]($y + $h)
      }
      $script:PsIndex = $script:PsIndex + 1
      continue
    }
    # rt295: the head of a bill - the table in a box, the title and bill
    # number beside it (80 mm), or under it (58 mm).
    if ($row.x) {
      $xs = @($row.x)
      $bt = $text.Trim()
      $bw = [single]($g.MeasureString($bt, $fT).Width + 14)
      $bh = [single]($fT.GetHeight($g) + 8)
      $rh = [single]0
      for ($xi = 0; $xi -lt $xs.Count; $xi++) {
        if ($xi -eq 0) { $rh = [single]($rh + $fB.GetHeight($g)) } else { $rh = [single]($rh + $fN.GetHeight($g)) }
      }
      $narrow = ($W -lt 230)
      if ($narrow) { $h = [single]($bh + $rh + $gap * 3) } else { $h = [single]([Math]::Max($bh, $rh) + $gap * 2) }
      if ($y -gt 0 -and ($y + $h) -gt $Limit) { return @{ y = $y; more = $true } }
      if ($draw) {
        $bx = [single]1
        $by = [single]($y + ($h - $bh) / 2)
        $rx = [single]($bw + 10)
        $ty = [single]($y + ($h - $rh) / 2)
        if ($narrow) { $bx = [single](($W - $bw) / 2); $by = [single]($y + $gap); $rx = [single]0; $ty = [single]($by + $bh + $gap) }
        $rw = [single]($W - $rx)
        $bpen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, [single]1.5)
        [void]$sfs.Add($bpen)
        $g.DrawRectangle($bpen, $bx, $by, $bw, $bh)
        $sfc = New-Object System.Drawing.StringFormat
        [void]$sfs.Add($sfc)
        $sfc.Alignment = [System.Drawing.StringAlignment]::Center
        $sfc.LineAlignment = [System.Drawing.StringAlignment]::Center
        $g.DrawString($bt, $fT, $ink, (New-Object System.Drawing.RectangleF($bx, $by, $bw, $bh)), $sfc)
        $sfx = New-Object System.Drawing.StringFormat
        [void]$sfs.Add($sfx)
        $sfx.Alignment = [System.Drawing.StringAlignment]::Center
        for ($xi = 0; $xi -lt $xs.Count; $xi++) {
          $xf = $fN
          if ($xi -eq 0) { $xf = $fB }
          $g.DrawString([string]$xs[$xi], $xf, $ink, (New-Object System.Drawing.RectangleF($rx, $ty, $rw, $xf.GetHeight($g))), $sfx)
          $ty = [single]($ty + $xf.GetHeight($g))
        }
      }
      $y = [single]($y + $h)
      $script:PsIndex = $script:PsIndex + 1
      continue
    }
    if ($role -ceq 's') {
      $h = [single]($fN.GetHeight($g) * 0.8)
      if ($y -gt 0 -and ($y + $h) -gt $Limit) { return @{ y = $y; more = $true } }
      $mid = [single]($y + $h / 2)
      if ($draw) {
        # rt352c: a row of dots is a dotted rule between the sections of a bill.
        if ($text.Trim().StartsWith('.')) {
          $dpen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, [single]([Math]::Max(1, $fN.GetHeight($g) / 13)))
          [void]$sfs.Add($dpen)
          $dpen.DashPattern = [single[]]@(1.2, 2.2)
          $g.DrawLine($dpen, [single]0, $mid, $W, $mid)
        } else { $g.DrawLine($pen, [single]0, $mid, $W, $mid) }
      }
      $y = [single]($y + $h)
      $script:PsIndex = $script:PsIndex + 1
      continue
    }
    $font = $fN
    if ($role -ceq 'b') { $font = $fB }
    if ($role -ceq 't') { $font = $fT }
    if ($role -ceq 'h') { $font = $fH }
    # rt352: a title keeps to one line: the shop name (1.5x) or a smaller title
    # (row.z) is made a little smaller until it fits, instead of breaking.
    if ($role -ceq 't') {
      $tz = [single]1.5
      if ($row.z) { $tz = [single]$row.z }
      $tsz = [single]($sz * $tz)
      $tmin = [single]($tsz * 0.66)
      $tt = $text.Trim()
      $font = New-Object System.Drawing.Font($fam, $tsz, [System.Drawing.FontStyle]::Bold)
      [void]$sfs.Add($font)
      while ($row.c -and $tsz -gt $tmin -and $g.MeasureString($tt, $font).Width -gt ($W - 2)) {
        $tsz = [single]($tsz * 0.94)
        $font = New-Object System.Drawing.Font($fam, $tsz, [System.Drawing.FontStyle]::Bold)
        [void]$sfs.Add($font)
      }
    }
    # rt352: a dish in a ruled table - Mat hang | SL | DVT | Gia | T tien,
    # every cell boxed, the name wrapping (centred) inside its own cell; the
    # header row bold and centred. On a narrow roll the unit column is left out.
    if ($row.g) {
      $gv = @($row.g)
      $hdr = ($role -ceq 'b')
      $gfont = $fG
      if ($hdr) { $gfont = $fGB }
      $pad = [single]([Math]::Max(2, $fN.GetHeight($g) * 0.12))
      # The number columns are as wide as the widest value in them on this
      # ticket (measured once), so the dish name keeps as much room as it can.
      if ($null -eq $gws) {
        $gws = @([single]0, [single]0, [single]0, [single]0)
        foreach ($gr in $script:PsRows) {
          if (-not $gr.g) { continue }
          $gf2 = $fG
          if ([string]$gr.r -ceq 'b') { $gf2 = $fGB }
          $ga = @($gr.g)
          for ($gi = 0; $gi -lt 4; $gi++) {
            $cv = ''
            if ($gi -lt $ga.Count) { $cv = [string]$ga[$gi] }
            $mw = [single]($g.MeasureString($cv, $gf2).Width + $pad * 2)
            if ($mw -gt $gws[$gi]) { $gws[$gi] = $mw }
          }
        }
        # A narrow roll: the unit column goes first, then the unit price.
        if (($W - $gws[0] - $gws[1] - $gws[2] - $gws[3]) -lt ($W * 0.28)) { $gws[1] = [single]0 }
        if (($W - $gws[0] - $gws[1] - $gws[2] - $gws[3]) -lt ($W * 0.28)) { $gws[2] = [single]0 }
      }
      $gnw = [single]($W - $gws[0] - $gws[1] - $gws[2] - $gws[3])
      if ($gnw -lt 30) { $gnw = [single]30 }
      $sfg = New-Object System.Drawing.StringFormat
      [void]$sfs.Add($sfg)
      $sfg.Alignment = [System.Drawing.StringAlignment]::Center
      $sfg.LineAlignment = [System.Drawing.StringAlignment]::Center
      $sfr2 = New-Object System.Drawing.StringFormat
      [void]$sfs.Add($sfr2)
      $sfr2.Alignment = [System.Drawing.StringAlignment]::Far
      $sfr2.LineAlignment = [System.Drawing.StringAlignment]::Center
      $sfr2.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
      $text = Balance-Lines $g $text $gfont ([single]($gnw - $pad * 2 - 3))
      $measure = $text
      if ($measure.Length -eq 0) { $measure = ' ' }
      $gbox = New-Object System.Drawing.SizeF([single]($gnw - $pad * 2), [single]100000)
      $gh = [single]([Math]::Max($g.MeasureString($measure, $gfont, $gbox, $sfg).Height, $gfont.GetHeight($g)) + $pad * 2)
      # A little air above the table.
      $gtop = [single]0
      if ($hdr) { $gtop = [single]($pad * 2) }
      if ($y -gt 0 -and ($y + $gtop + $gh) -gt $Limit) { return @{ y = $y; more = $true } }
      $y = [single]($y + $gtop)
      if ($draw) {
        $lw = [single]([Math]::Max(1, $fN.GetHeight($g) / 14))
        $gpen = New-Object System.Drawing.Pen([System.Drawing.Color]::Black, $lw)
        [void]$sfs.Add($gpen)
        $gright = [single]($W - $lw / 2)
        if ($hdr) { $g.DrawLine($gpen, [single]0, $y, $gright, $y) }
        $g.DrawLine($gpen, [single]0, [single]($y + $gh), $gright, [single]($y + $gh))
        $g.DrawLine($gpen, [single]($lw / 2), $y, [single]($lw / 2), [single]($y + $gh))
        $g.DrawString($text, $gfont, $ink, (New-Object System.Drawing.RectangleF($pad, $y, [single]($gnw - $pad * 2), $gh)), $sfg)
        $gx = $gnw
        for ($gi = 0; $gi -lt 4; $gi++) {
          if ($gws[$gi] -le 0) { continue }
          $g.DrawLine($gpen, $gx, $y, $gx, [single]($y + $gh))
          $cv = ''
          if ($gi -lt $gv.Count) { $cv = [string]$gv[$gi] }
          $cf = $sfg
          if ((-not $hdr) -and $gi -ge 2) { $cf = $sfr2 }
          $g.DrawString($cv, $gfont, $ink, (New-Object System.Drawing.RectangleF([single]($gx + $pad), $y, [single]($gws[$gi] - $pad * 2), $gh)), $cf)
          $gx = [single]($gx + $gws[$gi])
        }
        $g.DrawLine($gpen, $gright, $y, $gright, [single]($y + $gh))
      }
      $y = [single]($y + $gh)
      $script:PsIndex = $script:PsIndex + 1
      continue
    }
    # rt293: a bill line in columns - name | price | qty | amount. The name
    # wraps inside its own column; the numbers sit right-aligned in theirs, so
    # every price and amount lines up (the way restaurant bills are read).
    # On a narrow roll the name takes the whole line and the numbers go under it.
    if ($row.k) {
      $kc = @($row.k)
      $cws = @([single]($g.MeasureString('000.000', $fB).Width + 10), [single]($g.MeasureString('000', $fB).Width + 8), [single]($g.MeasureString('0.000.000', $fB).Width + 6))
      $nameW = [single]($W - $cws[0] - $cws[1] - $cws[2])
      $stack = ($nameW -lt ($W * 0.3)) -and ($role -cne 'b')
      $sfl = New-Object System.Drawing.StringFormat
      [void]$sfs.Add($sfl)
      $sfn = New-Object System.Drawing.StringFormat
      [void]$sfs.Add($sfn)
      $sfn.Alignment = [System.Drawing.StringAlignment]::Far
      $measure = $text
      if ($measure.Length -eq 0) { $measure = ' ' }
      $nw = $nameW
      if ($stack) { $nw = $W }
      if ($nw -lt 30) { $nw = [single]30 }
      $box = New-Object System.Drawing.SizeF([single]($nw - 2), [single]100000)
      $nh = [single]([Math]::Max($g.MeasureString($measure, $font, $box, $sfl).Height, $font.GetHeight($g)))
      $lh = [single]$font.GetHeight($g)
      $h = [single]($nh + $gap)
      if ($stack) { $h = [single]($nh + $lh + $gap) }
      if ($y -gt 0 -and ($y + $h) -gt $Limit) { return @{ y = $y; more = $true } }
      if ($draw) {
        $g.DrawString($text, $font, $ink, (New-Object System.Drawing.RectangleF([single]0, $y, [single]($nw - 2), $nh)), $sfl)
        $ny = $y
        if ($stack) { $ny = [single]($y + $nh) }
        $cx = [single]($W - $cws[0] - $cws[1] - $cws[2])
        for ($ci = 0; $ci -lt 3; $ci++) {
          $cv = ''
          if ($ci -lt $kc.Count) { $cv = [string]$kc[$ci] }
          $g.DrawString($cv, $font, $ink, (New-Object System.Drawing.RectangleF($cx, $ny, $cws[$ci], $lh)), $sfn)
          $cx = [single]($cx + $cws[$ci])
        }
      }
      $y = [single]($y + $h)
      $script:PsIndex = $script:PsIndex + 1
      continue
    }
    $sf = New-Object System.Drawing.StringFormat
    [void]$sfs.Add($sf)
    $right = ''
    if ($row.c) { $text = $text.Trim(); $sf.Alignment = [System.Drawing.StringAlignment]::Center }
    elseif ($row.a) {
      $right = [string]$row.a
      if ($text.EndsWith($right)) { $text = $text.Substring(0, $text.Length - $right.Length).TrimEnd() }
    }
    $leftW = $W
    if ($right) { $leftW = [single][Math]::Max(40, $W - $g.MeasureString($right, $font).Width - 4) }
    $measure = $text
    if ($measure.Length -eq 0) { $measure = ' ' }
    $box = New-Object System.Drawing.SizeF($leftW, [single]100000)
    $h = [single]([Math]::Max($g.MeasureString($measure, $font, $box, $sf).Height, $font.GetHeight($g)) + $gap)
    if ($y -gt 0 -and ($y + $h) -gt $Limit) { return @{ y = $y; more = $true } }
    if ($draw) {
      $g.DrawString($text, $font, $ink, (New-Object System.Drawing.RectangleF([single]0, $y, $leftW, $h)), $sf)
      if ($right) {
        $sfr = New-Object System.Drawing.StringFormat
        [void]$sfs.Add($sfr)
        $sfr.Alignment = [System.Drawing.StringAlignment]::Far
        $g.DrawString($right, $font, $ink, (New-Object System.Drawing.RectangleF([single]0, $y, $W, $h)), $sfr)
      }
    }
    $y = [single]($y + $h)
    $script:PsIndex = $script:PsIndex + 1
  }
  return @{ y = $y; more = $false }
  } finally {
    foreach ($o in $sfs) { try { $o.Dispose() } catch {} }
    foreach ($o in @($fN, $fB, $fT, $fH, $fG, $fGB, $pen)) { try { $o.Dispose() } catch {} }
  }
}

# The width the ticket is drawn on, in 1/100 inch.
function Ticket-Width([single]$W) {
  if ($script:PsMaxW -gt 50 -and $W -gt $script:PsMaxW) { $W = [single]$script:PsMaxW }
  return [single]($W - 6)
}

function Invoke-GdiPrint($rows, [string]$printer, [int]$maxWidth, [string]$fontName, [double]$baseSize) {
  $script:PsRows = @($rows)
  $script:PsIndex = 0
  $script:PsMaxW = $maxWidth
  $script:PsFamily = Pick-Font $fontName
  $script:PsSize = $baseSize
  if ($script:PsSize -lt 6) { $script:PsSize = 10 }
  $doc = New-Object System.Drawing.Printing.PrintDocument
  $doc.DocumentName = 'Lumio'
  if ($printer) { $doc.PrinterSettings.PrinterName = $printer }
  if (-not $doc.PrinterSettings.IsValid) { throw ('Khong thay may in: ' + $printer) }
  $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
  $doc.OriginAtMargins = $false
  # Measure the whole ticket, then make the page exactly that long (plus room
  # for the cutter). A driver that ignores custom sizes prints as before.
  try {
    $mg = $doc.PrinterSettings.CreateMeasurementGraphics($doc.DefaultPageSettings)
    try {
      $pw = [single]$doc.DefaultPageSettings.PrintableArea.Width
      if ($pw -lt 50) { $pw = [single]$doc.DefaultPageSettings.PaperSize.Width }
      $script:PsIndex = 0
      $m = Layout-Ticket $mg (Ticket-Width $pw) ([single]1000000) $false
      $script:PsIndex = 0
      $paperW = [int]$doc.DefaultPageSettings.PaperSize.Width
      if ($paperW -lt 100) { $paperW = 315 }
      $paperH = [int][Math]::Ceiling([double]$m.y + 60)
      if ($paperH -lt 150) { $paperH = 150 }
      $doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('Lumio', $paperW, $paperH)
    } finally { $mg.Dispose() }
  } catch { Write-Log ('measure: ' + $_); $script:PsIndex = 0 }
  $doc.add_PrintPage({
    param($src, $e)
    $g = $e.Graphics
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $area = $e.PageSettings.PrintableArea
    $W = [single]$area.Width
    if ($W -lt 50) { $W = [single]$e.PageBounds.Width }
    $vis = [single]$g.VisibleClipBounds.Width
    if ($vis -gt 50 -and $vis -lt $W) { $W = $vis }
    # Some drivers (Xprinter XP-80C, 16/11) report a printable area one line
    # tall on a custom paper: every line then became its own page and the
    # cutter cut after each one. The page itself is the real limit.
    $H = [single]$area.Height
    if ($H -lt 50) { $H = [single]$e.PageBounds.Height }
    $script:PsPage = ('gdi page ' + [int]$W + 'x' + [int]$H)
    if ($script:PsIndex -eq 0) { Write-Log ('page ' + $W + 'x' + $H + ' area ' + $area.Width + 'x' + $area.Height + ' bounds ' + $e.PageBounds.Width + 'x' + $e.PageBounds.Height) }
    $r = Layout-Ticket $g (Ticket-Width $W) $H $true
    $e.HasMorePages = [bool]$r.more
  })
  try { $doc.Print() } finally { $doc.Dispose() }
}

# Raw bytes to a Windows printer (the cash drawer pulse goes through the
# printer it is plugged into). Compiled once; without it only the drawer stays shut.
$RawSrc = @'
using System;
using System.Runtime.InteropServices;
public static class LumioRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);
  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("OpenPrinter " + Marshal.GetLastWin32Error());
    try {
      DocInfo di = new DocInfo();
      di.pDocName = "Lumio";
      di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("StartDocPrinter " + Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(h);
        int written;
        if (!WritePrinter(h, data, data.Length, out written)) throw new Exception("WritePrinter " + Marshal.GetLastWin32Error());
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
'@
$script:RawReady = $false
try { Add-Type -TypeDefinition $RawSrc -Language CSharp; $script:RawReady = $true } catch { Write-Log ('raw printing unavailable: ' + $_) }

# Thermal receipt printers (Xprinter, Epson TM, POS-58/80...): the whole ticket
# is drawn as ONE picture and sent straight to the printer (ESC/POS raster),
# then one cut. The driver's page size cannot split it, and accents stay
# because Windows draws the letters. Any failure falls back to normal printing.
$RasterSrc = @'
using System;
using System.IO;
using System.Drawing;
public static class LumioRaster {
  static bool Dark(Bitmap bmp, int x, int y, int h) {
    if (x >= bmp.Width || y >= h) return false;
    Color c = bmp.GetPixel(x, y);
    return c.A > 0 && (c.R + c.G + c.B) / 3 < 140;
  }
  // ESC * 33: 24-dot stripes, one line at a time - every cheap receipt printer
  // understands it (a big GS v 0 block was dropped after its first part).
  public static byte[] Build(Bitmap bmp, int height) {
    int w = bmp.Width;
    MemoryStream ms = new MemoryStream();
    ms.Write(new byte[] { 0x1B, 0x40, 0x1B, 0x33, 24 }, 0, 5);
    for (int y0 = 0; y0 < height; y0 += 24) {
      ms.Write(new byte[] { 0x1B, 0x2A, 33, (byte)(w & 0xFF), (byte)(w >> 8) }, 0, 5);
      for (int x = 0; x < w; x++) {
        for (int k = 0; k < 3; k++) {
          int b = 0;
          for (int bit = 0; bit < 8; bit++) {
            if (Dark(bmp, x, y0 + k * 8 + bit, height)) b |= (0x80 >> bit);
          }
          ms.WriteByte((byte)b);
        }
      }
      ms.WriteByte(0x0A);
    }
    ms.Write(new byte[] { 0x1B, 0x32, 0x1B, 0x64, 0x04, 0x1D, 0x56, 0x42, 0x00 }, 0, 9);
    return ms.ToArray();
  }
}
'@
$script:RasterReady = $false
$script:RasterWhy = ''
try { Add-Type -TypeDefinition $RasterSrc -Language CSharp -ReferencedAssemblies ([System.Drawing.Bitmap].Assembly.Location); $script:RasterReady = $true } catch { $script:RasterWhy = [string]$_; Write-Log ('raster printing unavailable: ' + $_) }

# A receipt printer by its name: these speak ESC/POS.
function Is-ThermalPrinter([string]$name) {
  if (-not $name) { $name = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
  return ($name -match '(?i)(^XP-|xprinter|POS-?5|POS-?8|POS80|POS58|80C|58C|^TM-|TM-T|EPSON TM|RP-?80|RP-?58|thermal|receipt|GP-|Gprinter|BIXOLON|SRP-|Rongta|HPRT|Sewoo|XP80|XP58)')
}

function Invoke-RasterPrint($rows, [string]$printer, [int]$maxWidth, [string]$fontName, [double]$baseSize) {
  if (-not $script:RawReady -or -not $script:RasterReady) { throw 'raster not available' }
  $name = $printer
  if (-not $name) { $name = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
  # 80 mm paper = 576 dots, 58 mm = 384 (203 dpi). The paper width comes as 1/100 inch.
  $dots = 576
  if ($maxWidth -gt 50 -and $maxWidth -lt 260) { $dots = 384 }
  $script:PsRows = @($rows)
  $script:PsFamily = Pick-Font $fontName
  $script:PsSize = $baseSize
  if ($script:PsSize -lt 6) { $script:PsSize = 10 }
  # rt351: many 80 mm printers (XP-80C) cannot reach the first dots of the paper -
  # the first letter of every line came out cut ("au mo hanh" for "Rau mo
  # hanh"). Start the text 28 dots in on 80 mm paper (8 on 58 mm).
  $left = 8
  if ($dots -eq 576) { $left = 28 }
  $W = [single]($dots - $left - 8)
  # Measure on a small picture, then draw on one exactly as tall as the ticket.
  $probe = New-Object System.Drawing.Bitmap(8, 8)
  $probe.SetResolution(203, 203)
  $pg = [System.Drawing.Graphics]::FromImage($probe)
  $pg.PageUnit = [System.Drawing.GraphicsUnit]::Pixel
  $script:PsIndex = 0
  try { $m = Layout-Ticket $pg $W ([single]1000000) $false } finally { $pg.Dispose(); $probe.Dispose() }
  $hgt = [int][Math]::Ceiling([double]$m.y) + 24
  if ($hgt -lt 40) { $hgt = 40 }
  if ($hgt -gt 30000) { $hgt = 30000 }
  $bmp = New-Object System.Drawing.Bitmap($dots, $hgt)
  try {
    $bmp.SetResolution(203, 203)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.PageUnit = [System.Drawing.GraphicsUnit]::Pixel
      $g.Clear([System.Drawing.Color]::White)
      $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::SingleBitPerPixelGridFit
      $g.TranslateTransform([single]$left, [single]8)
      $script:PsIndex = 0
      [void](Layout-Ticket $g $W ([single]1000000) $true)
    } finally { $g.Dispose() }
    $bytes = [LumioRaster]::Build($bmp, $hgt)
  } finally { $bmp.Dispose() }
  [LumioRaw]::Send($name, $bytes)
  $script:PsPage = ('raster ' + $dots + 'x' + $hgt + ' ' + $bytes.Length + 'B')
  # rt307: let the printer finish this ticket before the next one arrives. A
  # small thermal printer (XP-80C) dropped copy 2 sent while copy 1 was still
  # printing. About 1 ms per dot row (~120 mm/s), at most 8 s.
  $wait = [Math]::Min(8000, 500 + $hgt)
  Start-Sleep -Milliseconds $wait
}

function Send-Kick([string]$printer) {
  if (-not $script:RawReady) { throw 'Khong mo duoc ket tien (thieu RAW)' }
  $name = $printer
  if (-not $name) { $name = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
  [LumioRaw]::Send($name, [byte[]](27, 112, 0, 25, 250, 27, 112, 1, 25, 250))
}

function Invoke-TextPrint([string]$text, [string]$printer) {
  if ($printer) { $text | Out-Printer -Name $printer } else { $text | Out-Printer }
}

function Send-Raw([string]$hostName, [int]$port, [string]$b64) {
  $bytes = [Convert]::FromBase64String($b64)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $ar = $client.BeginConnect($hostName, $port, $null, $null)
    if (-not $ar.AsyncWaitHandle.WaitOne(6000)) { throw ('May in mang ' + $hostName + ' khong tra loi') }
    $client.EndConnect($ar)
    $stream = $client.GetStream()
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush()
    Start-Sleep -Milliseconds 300
  } finally { $client.Close() }
}

function Remove-Autostart {
  try { Remove-Item -Force -ErrorAction SilentlyContinue -Path (Join-Path ([Environment]::GetFolderPath('Startup')) 'Lumio Print.lnk') } catch {}
  try { $svc = New-Object -ComObject Schedule.Service; $svc.Connect(); $svc.GetFolder('\').DeleteTask('LumioPrintWatchdog', 0) } catch {}
  try { Remove-Item -Force -ErrorAction SilentlyContinue -Path $BeatFile } catch {}
}

function Update-Self {
  try {
    $req = [System.Net.HttpWebRequest]::Create($Api + '/print-agent/agent.ps1')
    $req.Timeout = 30000
    $req.ReadWriteTimeout = 30000
    $req.KeepAlive = $false
    $resp = $req.GetResponse()
    try { $rd = New-Object System.IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8); $new = $rd.ReadToEnd(); $rd.Close() } finally { $resp.Close() }
    if ($new -notmatch 'Lumio Print agent') { return }
    Set-Content -Path $PSCommandPath -Value $new -Encoding UTF8
    Write-Log 'updated, restarting'
    $Mutex.ReleaseMutex()
    Start-Process -FilePath 'powershell.exe' -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $PSCommandPath + '"') -WindowStyle Hidden
    exit
  } catch { Write-Log ('update failed: ' + $_) }
}

Write-Log ('start ' + $Version)
Write-Beat
Ensure-Watchdog
$lastHello = [DateTime]::MinValue
$gone = 0
while ($true) {
  Write-Beat
  try {
    if (((Get-Date) - $lastHello).TotalMinutes -ge 2) { [void](Send-Json '/print-agent/hello' (Get-PrinterInfo)); $lastHello = Get-Date }
    $asked = Get-Date
    # Long poll: the server answers the moment a ticket arrives (or after 25 s with nothing).
    $r = Invoke-Api 'GET' '/print-agent/jobs?wait=25' '' 45
    $gone = 0
    if (-not $r) { Start-Sleep -Seconds 2; continue }
    $jobs = @($r.jobs)
    foreach ($j in $jobs) {
      if (-not $j) { continue }
      $ok = $true
      $err = ''
      $note = ''
      try {
        if ($j.drawerOnly) {
          if ($j.raw) { Send-Raw ([string]$j.host) ([int]$j.port) ([string]$j.raw) } else { Send-Kick ([string]$j.printer) }
        } else {
          # Cash sale: open the drawer first, the cashier counts the change while the bill prints.
          if ($j.kick -and -not $j.raw) { try { Send-Kick ([string]$j.printer) } catch { Write-Log ('drawer: ' + $_) } }
          $n = [Math]::Max(1, [int]$j.copies)
          for ($k = 0; $k -lt $n; $k++) {
            if ($j.raw) { Send-Raw ([string]$j.host) ([int]$j.port) ([string]$j.raw) }
            else {
              $done = $false
              $script:PsPage = ''
              if (Is-ThermalPrinter ([string]$j.printer)) {
                if ($script:RasterReady) {
                  try { Invoke-RasterPrint $j.rows ([string]$j.printer) ([int]$j.maxWidth) ([string]$j.font) ([double]$j.size); $done = $true }
                  catch { $note = 'raster failed: ' + [string]$_; Write-Log $note }
                } else { $note = 'raster unavailable: ' + $script:RasterWhy }
              }
              if (-not $done) {
                try { Invoke-GdiPrint $j.rows ([string]$j.printer) ([int]$j.maxWidth) ([string]$j.font) ([double]$j.size) }
                catch { Write-Log ('gdi: ' + $_); Invoke-TextPrint ([string]$j.text) ([string]$j.printer) }
              }
            }
          }
        }
      } catch { $ok = $false; $err = [string]$_; Write-Log ('job ' + $j.id + ': ' + $err) }
      # What really happened (raster or the Windows page, and why), so a problem can be read from Lumio.
      $info = (@($script:PsPage, $note) | Where-Object { $_ }) -join ' | '
      if ($info.Length -gt 380) { $info = $info.Substring(0, 380) }
      try { [void](Send-Json ('/print-agent/jobs/' + $j.id + '/result') @{ ok = $ok; error = $err; note = $info }) } catch {}
      Write-Beat
    }
    if ($r.version -and ($r.version -ne $Version)) { Update-Self }
    # An old server answers at once: do not spin.
    if ($jobs.Count -eq 0 -and ((Get-Date) - $asked).TotalSeconds -lt 2) { Start-Sleep -Seconds 2 }
  } catch {
    $code = Get-StatusCode $_
    # Removed in Lumio (or reconnected with a new code): stop for good - but
    # only after three refusals in a row, never on one odd answer.
    if ($code -eq 401) { $gone++ } else { $gone = 0 }
    if ($gone -ge 3) { Write-Log 'this computer was removed in Lumio; stopping'; Remove-Autostart; exit }
    Write-Log ('poll: ' + $code + ' ' + $_)
    Start-Sleep -Seconds 5
  }
}
`;

const INSTALL = String.raw`# Lumio Print setup (one time, one shop).
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch {}
$Api = '__API__'
$Code = '__CODE__'
Write-Host ''
Write-Host '  Lumio Print - dang cai dat...' -ForegroundColor Cyan
Add-Type -AssemblyName System.Drawing
$printers = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ })
$default = [string](New-Object System.Drawing.Printing.PrinterSettings).PrinterName
$body = @{ code = $Code; name = $env:COMPUTERNAME; printers = $printers; defaultPrinter = $default } | ConvertTo-Json -Compress
try {
  $r = Invoke-RestMethod -Method Post -Uri ($Api + '/print-agent/pair') -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 30
} catch {
  Write-Host ''
  Write-Host '  Ma cai dat da het han hoac da dung roi.' -ForegroundColor Red
  Write-Host '  Vao Lumio > Cai dat > Hoa don in > May in, bam "Them may tinh" de lay lenh moi.'
  Read-Host '  Bam Enter de dong'
  exit 1
}
$dir = Join-Path $env:LOCALAPPDATA 'LumioPrint'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
try {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*LumioPrint*agent.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}
@{ api = $Api; token = [string]$r.token } | ConvertTo-Json | Set-Content -Path (Join-Path $dir 'config.json') -Encoding UTF8
$wc = New-Object Net.WebClient
$wc.Encoding = [Text.Encoding]::UTF8
$agent = $wc.DownloadString($Api + '/print-agent/agent.ps1')
Set-Content -Path (Join-Path $dir 'agent.ps1') -Value $agent -Encoding UTF8
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$runArgs = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $dir 'agent.ps1') + '"'
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Lumio Print.lnk'))
$lnk.TargetPath = $ps
$lnk.Arguments = $runArgs
$lnk.WindowStyle = 7
$lnk.Description = 'Lumio Print'
$lnk.Save()
# rt296: some security software refuses to start powershell.exe from PowerShell
# ("Access is denied"). Then start it the way a double-click does (through
# Explorer); and if that is refused too, it starts by itself at the next sign-in.
$started = $false
try { Start-Process -FilePath $ps -ArgumentList $runArgs -WindowStyle Hidden; $started = $true } catch {}
if (-not $started) {
  try { (New-Object -ComObject Shell.Application).ShellExecute($ps, $runArgs, '', 'open', 0); $started = $true } catch {}
}
Write-Host ''
Write-Host ('  Da cai xong! May tinh: ' + $env:COMPUTERNAME) -ForegroundColor Green
if (-not $started) { Write-Host '  Phan mem bao ve tren may chan Lumio Print tu chay. Khoi dong lai may tinh (hoac dang xuat roi vao lai) de Lumio Print bat dau.' -ForegroundColor Yellow }
if ($printers.Count -gt 0) { Write-Host ('  May in tim thay: ' + ($printers -join ', ')) }
else { Write-Host '  Chua thay may in nao. Hay cai driver may in, Lumio se tu thay sau vai phut.' -ForegroundColor Yellow }
Write-Host '  Lumio Print chay ngam va tu bat moi khi mo may. Ban co the dong cua so nay.'
Write-Host ''
Read-Host '  Bam Enter de dong'
`;

const GONE = String.raw`Write-Host ''
Write-Host '  Lenh cai dat nay da het han hoac da dung roi.' -ForegroundColor Red
Write-Host '  Vao Lumio > Cai dat > Hoa don in > May in, bam "Them may tinh" de lay lenh moi.'
Write-Host ''
Read-Host '  Bam Enter de dong'
`;

/** Changes whenever the agent script changes; a running agent that sees a new one updates itself. */
export const AGENT_VERSION = createHash('sha256').update(AGENT).digest('hex').slice(0, 12);

export function agentScript(): string {
  return AGENT.replace('__VERSION__', AGENT_VERSION);
}

/** The setup script for one code. Only the API address and the code are filled in, both checked. */
export function installScript(api: string, code: string): string {
  if (!/^https?:\/\/[A-Za-z0-9.:-]+(\/[A-Za-z0-9._-]+)*$/.test(api)) throw new Error('bad api base');
  if (!/^[A-Z0-9]{8}$/.test(code)) throw new Error('bad code');
  return INSTALL.replace('__API__', api).replace('__CODE__', code);
}

export function goneScript(): string {
  return GONE;
}
