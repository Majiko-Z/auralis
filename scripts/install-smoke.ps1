param(
  [ValidateSet("msi", "nsis", "both")]
  [string]$Kind = "both",
  [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$artifacts = Join-Path $root "artifacts"
$uiArtifacts = Join-Path $artifacts "ui"
$installerArtifacts = Join-Path $artifacts "installers"
$reportPath = Join-Path $uiArtifacts "install-uninstall-check.json"
New-Item -ItemType Directory -Path $uiArtifacts, $installerArtifacts -Force | Out-Null

@{
  generatedAt = (Get-Date).ToString("o")
  cycles = @()
  failures = @()
} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath -Encoding utf8
$report = Get-Content -LiteralPath $reportPath -Raw -Encoding utf8 | ConvertFrom-Json
$failures = [System.Collections.Generic.List[string]]::new()
if ($report.failures) { $report.failures | ForEach-Object { $failures.Add([string]$_) } }

function Find-Installer([string]$pattern) {
  $targetBundle = if ($env:CARGO_TARGET_DIR) {
    Join-Path $env:CARGO_TARGET_DIR "release\bundle"
  } else {
    Join-Path $root "src-tauri\target\release\bundle"
  }
  $roots = @(
    $targetBundle,
    (Join-Path $root "artifacts\installers")
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique
  foreach ($searchRoot in $roots) {
    $found = Get-ChildItem -Path $searchRoot -Recurse -Filter $pattern -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending |
      Select-Object -First 1
    if ($found) { return $found }
  }
  return $null
}

function Data-State {
  $dataRoot = Join-Path $env:LOCALAPPDATA "Auralis"
  $webviewRoot = Join-Path $env:LOCALAPPDATA "com.auralis.desktop"
  $appDataRoot = Join-Path $env:APPDATA "com.auralis.desktop"
  $meta = Join-Path $dataRoot "uninstall-meta.json"
  $children = @()
  if (Test-Path $dataRoot) {
    $children = Get-ChildItem -LiteralPath $dataRoot -Force | Select-Object -ExpandProperty Name
  }
  [pscustomobject]@{
    dataRootExists = Test-Path $dataRoot
    children = @($children)
    uninstallMetaExists = Test-Path $meta
    webviewRootExists = Test-Path $webviewRoot
    appDataRootExists = Test-Path $appDataRoot
  }
}

function Wait-NoProcess([string]$name, [int]$timeoutSeconds = 25) {
  $deadline = (Get-Date).AddSeconds($timeoutSeconds)
  while ((Get-Process -Name $name -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 300
  }
}

function Install-Msi([string]$path) {
  $log = Join-Path $installerArtifacts "msi-install.log"
  $proc = Start-Process msiexec.exe -ArgumentList @("/i", "`"$path`"", "/qn", "/norestart", "/l*v", "`"$log`"") -Wait -PassThru
  return $proc.ExitCode
}

function Uninstall-Msi([string]$path) {
  $log = Join-Path $installerArtifacts "msi-uninstall.log"
  $proc = Start-Process msiexec.exe -ArgumentList @("/x", "`"$path`"", "/qn", "/norestart", "/l*v", "`"$log`"") -Wait -PassThru
  return $proc.ExitCode
}

function Install-Nsis([string]$path) {
  $log = Join-Path $installerArtifacts "nsis-install.log"
  $proc = Start-Process -FilePath $path -ArgumentList @("/S") -Wait -PassThru
  return $proc.ExitCode
}

function Uninstall-Nsis {
  $uninstaller = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA "Programs") -Recurse -Filter "*uninstall*.exe" -File -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match "Auralis" } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $uninstaller) { return 1603 }
  $proc = Start-Process -FilePath $uninstaller.FullName -ArgumentList @("/S") -Wait -PassThru
  return $proc.ExitCode
}

function Run-Cycle([string]$kind, [string]$installerPath, [int]$index) {
  $label = "$kind cycle $index"
  Write-Output "=== $label ==="
  $installExit = if ($kind -eq "msi") { Install-Msi $installerPath } else { Install-Nsis $installerPath }
  Start-Sleep -Seconds 2
  # Launch once so the app writes install metadata and a SQLite database.
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Auralis\Auralis.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Auralis\auralis.exe"),
    (Join-Path $env:ProgramFiles "Auralis\Auralis.exe"),
    (Join-Path $env:ProgramFiles "Auralis\auralis.exe")
  )
  $exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  $installDir = if ($exe) { Split-Path -Parent $exe } else { $null }
  if (-not $exe) { $failures.Add("$label installed executable not found") }
  if ($exe) {
    $app = Start-Process -FilePath $exe -PassThru
    $deadline = (Get-Date).AddSeconds(15)
    while (-not $app.HasExited -and $app.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 300
      $app.Refresh()
    }
    Start-Sleep -Seconds 4
    try { $app.CloseMainWindow() | Out-Null } catch {}
    Start-Sleep -Seconds 1
    if (-not $app.HasExited) { Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue }
    Wait-NoProcess "Auralis"
  }

  $before = Data-State
  $uninstallExit = if ($kind -eq "msi") { Uninstall-Msi $installerPath } else { Uninstall-Nsis }
  Wait-NoProcess "Auralis"
  # WebView2 child processes can release the install directory a moment after the
  # uninstaller exits; poll briefly before treating a remaining directory as failure.
  if ($installDir) {
    $removeDeadline = (Get-Date).AddSeconds(8)
    while ((Test-Path $installDir) -and (Get-Date) -lt $removeDeadline) {
      Start-Sleep -Milliseconds 250
    }
  }
  Start-Sleep -Seconds 1
  $after = Data-State
  $metaValid = $false
  if ($after.uninstallMetaExists) {
    try {
      $meta = Get-Content -LiteralPath (Join-Path $env:LOCALAPPDATA "Auralis\uninstall-meta.json") -Raw -Encoding utf8 | ConvertFrom-Json
      $metaValid = [bool]$meta.installId -and [bool]$meta.schemaVersion -and [bool]$meta.retained
    } catch { $metaValid = $false }
  }
  $cycle = [pscustomobject]@{
    kind = $kind
    cycle = $index
    installDir = $installDir
    installExit = $installExit
    uninstallExit = $uninstallExit
    installDirExistsAfterUninstall = if ($installDir) { Test-Path $installDir } else { $false }
    uninstallMetaValid = $metaValid
    beforeUninstall = $before
    afterUninstall = $after
  }
  Write-Output ($cycle | ConvertTo-Json -Depth 8)

  if ($installExit -ne 0) { $failures.Add("$label install exit $installExit") }
  if ($uninstallExit -ne 0) { $failures.Add("$label uninstall exit $uninstallExit") }
  if (-not $after.dataRootExists) { $failures.Add("$label removed the data root instead of leaving metadata") }
  if (-not $after.uninstallMetaExists) { $failures.Add("$label did not leave uninstall-meta.json") }
  if (-not $metaValid) { $failures.Add("$label left an invalid uninstall-meta.json") }
  if ($cycle.installDirExistsAfterUninstall) { $failures.Add("$label left the install directory: $installDir") }
  if ($after.webviewRootExists) { $failures.Add("$label left WebView2 data") }
  if ($after.appDataRootExists) { $failures.Add("$label left roaming app data") }
  $nonMeta = @($after.children | Where-Object { $_ -ne "uninstall-meta.json" })
  if ($nonMeta.Count -gt 0) { $failures.Add("$label left extra data: $($nonMeta -join ', ')") }
  if (Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "auralis" }) {
    $failures.Add("$label registered a service")
  }
  if (Get-CimInstance Win32_SystemDriver -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "auralis" }) {
    $failures.Add("$label registered a driver")
  }

  $report.cycles += $cycle
}

if (-not $SkipInstall) {
  $msi = Find-Installer "Auralis*.msi"
  $nsis = Find-Installer "Auralis*setup.exe"
  if ($Kind -in @("msi", "both") -and $msi) {
    Copy-Item $msi.FullName $installerArtifacts -Force
    Run-Cycle "msi" $msi.FullName 1
    Run-Cycle "msi" $msi.FullName 2
  } elseif ($Kind -in @("msi", "both")) {
    $failures.Add("MSI installer not found under src-tauri/target/release/bundle")
  }
  if ($Kind -in @("nsis", "both") -and $nsis) {
    Copy-Item $nsis.FullName $installerArtifacts -Force
    Run-Cycle "nsis" $nsis.FullName 1
    Run-Cycle "nsis" $nsis.FullName 2
  } elseif ($Kind -in @("nsis", "both")) {
    $failures.Add("NSIS installer not found under src-tauri/target/release/bundle")
  }
}

$report.generatedAt = (Get-Date).ToString("o")
$report.failures = @($failures)
$report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath -Encoding utf8
if ($failures.Count -gt 0) {
  $failures | ForEach-Object { Write-Error $_ }
  exit 1
}
Write-Output "Install/uninstall checks passed. Report: $reportPath"



