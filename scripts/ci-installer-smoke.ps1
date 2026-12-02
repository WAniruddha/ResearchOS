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
npm run test:package
exit $LASTEXITCODE
