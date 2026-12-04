$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'The installer drill requires a disposable Windows Actions runner.'
}
$installers = @(Get-ChildItem -Path out/make -Filter '*Setup.exe' -Recurse)
if ($installers.Count -ne 1) { throw 'Expected one Squirrel installer.' }
$setup = Start-Process -FilePath $installers[0].FullName -ArgumentList '--silent' -PassThru
if (-not $setup.WaitForExit(120000) -or $setup.ExitCode -ne 0) { throw 'Silent installer failed.' }
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$installed = Join-Path $env:LOCALAPPDATA "ResearchOS/app-$version/ResearchOS.exe"
if (-not (Test-Path -LiteralPath $installed -PathType Leaf)) { throw 'Installed executable is missing.' }
$env:R01_INSTALLED_SMOKE = '1'
$rule = 'ResearchOS-Offline-' + [guid]::NewGuid().ToString('N')
New-NetFirewallRule -Name $rule -DisplayName $rule -Program $installed -Direction Outbound -Action Block -Profile Any | Out-Null
try {
  $active = @(Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne 'Disconnected' -or $_.IPv6Connectivity -ne 'Disconnected' })
  if ($active.Count -eq 0) { throw 'Cannot verify the active Windows network profile.' }
  foreach ($connection in $active) {
    $category = $connection.NetworkCategory.ToString().Replace('DomainAuthenticated', 'Domain')
    if ((Get-NetFirewallProfile -PolicyStore ActiveStore -Name $category).Enabled -ne 'True') { throw 'The active Windows firewall is disabled.' }
  }
  $effective = Get-NetFirewallRule -PolicyStore ActiveStore -Name $rule
  if ($effective.Enabled -ne 'True' -or $effective.Action -ne 'Block') { throw 'The outbound block was not applied.' }
  $native = Start-Process -FilePath $installed -PassThru
  try {
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    do {
      Start-Sleep -Milliseconds 200
      $native.Refresh()
    } until ($native.HasExited -or $native.MainWindowTitle -eq 'Home · ResearchOS' -or [DateTime]::UtcNow -gt $deadline)
    if ($native.HasExited -or $native.MainWindowTitle -ne 'Home · ResearchOS') { throw 'Direct installed launch did not reach Home.' }
    if (-not $native.CloseMainWindow() -or -not $native.WaitForExit(15000) -or $native.ExitCode -ne 0) { throw 'Direct installed launch did not close cleanly.' }
  } finally { if (-not $native.HasExited) { $native.Kill() } }
  npm run test:package
  if ($LASTEXITCODE -ne 0) { throw 'Installed offline package checks failed.' }
  $programs = [Environment]::GetFolderPath('Programs')
  $links = @(Get-ChildItem -LiteralPath $programs -Recurse -Filter 'ResearchOS.lnk')
  if ($links.Count -ne 1) { throw 'Expected one installed ResearchOS Start menu shortcut.' }
  Start-Process -FilePath $links[0].FullName
  $deadline = [DateTime]::UtcNow.AddSeconds(30)
  do {
    Start-Sleep -Milliseconds 250
    $window = @(Get-Process -Name ResearchOS -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $installed -and $_.MainWindowTitle -eq 'Home · ResearchOS' })
  } until ($window.Count -eq 1 -or [DateTime]::UtcNow -gt $deadline)
  if ($window.Count -ne 1) { throw 'The installed Start menu shortcut did not reopen Home offline.' }
  # Get-Process discovers an existing PID. Hold its native handle before requesting exit
  # so Windows can still return the exit status after the last window closes.
  $shortcutProcess = [System.Diagnostics.Process]::GetProcessById($window[0].Id)
  try {
    $null = $shortcutProcess.Handle
    if (-not $shortcutProcess.CloseMainWindow()) { throw 'The shortcut-launched Home window refused the close request.' }
    if (-not $shortcutProcess.WaitForExit(15000)) { throw 'The shortcut-launched process timed out during shutdown.' }
    $shortcutExit = $shortcutProcess.ExitCode
    if ($null -eq $shortcutExit -or $shortcutExit -ne 0) { throw "The shortcut-launched process returned exit status [$shortcutExit]." }
  } finally { $shortcutProcess.Dispose() }
  Write-Output 'ResearchOS reopened on Home from its Windows Start menu shortcut under the outbound firewall block.'
  Write-Output 'Installed executable passed under its outbound Windows Firewall block.'
} finally {
  Remove-NetFirewallRule -Name $rule
}
