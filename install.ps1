param(
  [switch]$Uninstall
)

# Keep this script ASCII-only so Windows PowerShell 5.1 reads it correctly
# without a UTF-8 BOM.

$ErrorActionPreference = "Stop"
$pluginName = "opencode-kanban"
$source = Join-Path $PSScriptRoot "plugin"
$targetRoot = Join-Path $env:USERPROFILE ".config\opencode\plugins"
$target = Join-Path $targetRoot $pluginName

if ($Uninstall) {
  if (Test-Path $target) {
    Remove-Item -Recurse -Force $target
    Write-Host "Removed plugin from $target"
  } else {
    Write-Host "Plugin is not installed at $target"
  }
  exit 0
}

New-Item -ItemType Directory -Force -Path $target | Out-Null

# Copy only runtime files. README, tsconfig and this installer stay in the project.
$files = @("plugin.toml", "package.json", "init.ts")
foreach ($file in $files) {
  $from = Join-Path $source $file
  if (-not (Test-Path $from)) { throw "Missing source file: $from" }
  Copy-Item -Force $from (Join-Path $target $file)
}

# Copy locale catalogs recursively into <target>\locales.
$localesSource = Join-Path $source "locales"
if (-not (Test-Path $localesSource)) { throw "Missing source folder: $localesSource" }
$localesTarget = Join-Path $target "locales"
if (Test-Path $localesTarget) { Remove-Item -Recurse -Force $localesTarget }
Copy-Item -Recurse -Force $localesSource $localesTarget

# Remove a stale init.js from an older install, if present.
$stale = Join-Path $target "init.js"
if (Test-Path $stale) { Remove-Item -Force $stale }

Write-Host "Installed plugin '$pluginName' to:"
Write-Host "  $target"
Write-Host ""
Write-Host "Next: open OpenCode Desktop > Settings > Extensions > Plugins,"
Write-Host "press Reload on 'Kanban' (or re-enable it), and approve the server-write capability when prompted."
