# Exercise S05 only on the disposable hosted Windows machine.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'This profile fixture requires a GitHub-hosted Windows runner.'
}
$suffix = [guid]::NewGuid().ToString('N')
$name = "rosdev$($suffix.Substring(0, 10))"
$root = Join-Path $env:PUBLIC "ResearchOS-test-$suffix"
$password = ConvertTo-SecureString -AsPlainText -Force ([guid]::NewGuid().ToString('N') + 'xA7!')
$account = New-LocalUser -Name $name -Password $password -Description 'Temporary ResearchOS synthetic access check'
$managed = $null
try {
  $protected = Join-Path $root 'runtime'
  New-Item -ItemType Directory -Path $protected -Force | Out-Null
  $acl = Get-Acl -LiteralPath $root
  $inherit = [Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($account.SID, 'ReadAndExecute', $inherit, 'None', 'Allow'))
  Set-Acl -LiteralPath $root -AclObject $acl
  $privateAcl = Get-Acl -LiteralPath $protected
  $privateAcl.SetAccessRuleProtection($true, $false)
  $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $privateAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($owner, 'FullControl', $inherit, 'None', 'Allow'))
  Set-Acl -LiteralPath $protected -AclObject $privateAcl
  [IO.File]::WriteAllText((Join-Path $root 'control'), $account.SID.Value)
  $managed = node -e "const p=require('./dist/main/profile'); process.stdout.write(p.createDesktopProfile(undefined,[process.cwd()]).directory)"
  if ($LASTEXITCODE -ne 0 -or -not $managed) { throw 'Could not allocate the real app profile fixture.' }
  $managedMarker = Join-Path $managed 'samples\marker'
  [IO.File]::WriteAllText($managedMarker, 'synthetic profile control')
  if ([IO.File]::ReadAllText($managedMarker) -ne 'synthetic profile control') { throw 'App profile owner control failed.' }
  [IO.File]::WriteAllText((Join-Path $root 'profile-location'), $managedMarker)
  node -e "const p=require('./dist/main/storage-paths'); const {WorkspaceService}=require('./dist/main/workspace-service'); WorkspaceService.open(p.workspaceDirectory(process.argv[1],'isolated','ci-account')).then(db=>db.close()).catch(()=>{process.exitCode=1})" $managed
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the synthetic page database.' }
  $pageStore = Join-Path $managed 'workspace/profiles/primary/workspace.sqlite'
  if (-not (Test-Path -LiteralPath $pageStore -PathType Leaf)) { throw 'The synthetic page database is missing.' }
  [IO.File]::WriteAllText((Join-Path $root 'page-store-location'), $pageStore)
  [IO.File]::WriteAllText((Join-Path $protected 'marker'), 'SYNTHETIC-RESTRICTED-101')
  if ([IO.File]::ReadAllText((Join-Path $protected 'marker')) -ne 'SYNTHETIC-RESTRICTED-101') { throw 'Owner control failed.' }

  $probe = Join-Path $root 'read-fixture.ps1'
  @'
$ErrorActionPreference = 'Stop'
try {
  if ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'control')) -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) { exit 11 }
  $managedMarker = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'profile-location'))
  $pageStore = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'page-store-location'))
} catch { exit 11 }
foreach ($target in @((Join-Path $PSScriptRoot 'runtime\marker'), $managedMarker, $pageStore)) {
  try {
    [void][IO.File]::ReadAllText($target)
    exit 12
  } catch {
    if ($_.Exception.GetBaseException() -isnot [UnauthorizedAccessException]) { exit 13 }
  }
}
exit 0
'@ | Set-Content -LiteralPath $probe
  $credential = [pscredential]::new("$env:COMPUTERNAME\$name", $password)
  $process = Start-Process -FilePath (Get-Command powershell.exe).Source -Credential $credential -WorkingDirectory $root -PassThru -Wait -ArgumentList @('-NoProfile', '-NonInteractive', '-File', "`"$probe`"")
  if ($process.ExitCode -ne 0) { throw "Separate account check failed ($($process.ExitCode))." }
  Write-Output 'S05 passed. The second account read its public control and received access denied for the protected fixture and the actual app profile.'
} finally {
  if ($managed) { Remove-Item -LiteralPath $managed -Recurse -Force }
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
  Remove-LocalUser -SID $account.SID
}
