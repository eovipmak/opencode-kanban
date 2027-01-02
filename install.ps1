param(
  [switch]$Uninstall
)

# Keep this script ASCII-only so Windows PowerShell 5.1 reads it correctly
# without a UTF-8 BOM.

$ErrorActionPreference = "Stop"
$pluginName = "opencode-kanban"
$source = Join-Path $PSScriptRoot "plugin"
if (-not $env:USERPROFILE) { throw "USERPROFILE is not set; cannot locate the OpenCode plugins folder." }
$targetRoot = Join-Path $env:USERPROFILE ".config\opencode\plugins"
$target = Join-Path $targetRoot $pluginName
$staging = Join-Path $targetRoot ($pluginName + ".staging")
$backup = Join-Path $targetRoot ($pluginName + ".old")

if ($Uninstall) {
  $removed = $false
  if (Test-Path $target) {
    Remove-Item -Recurse -Force $target
    $removed = $true
  }
  if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
  if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }
  if ($removed) {
    Write-Host "Removed plugin from $target"
  } else {
    Write-Host "Plugin is not installed at $target"
  }
  exit 0
}

if (-not (Test-Path $source -PathType Container)) { throw "Missing source folder: $source" }

# Validate the runtime tree before touching an existing install.
$required = @(
  "plugin.toml",
  "package.json",
  "init.ts",
  "lib\core.js",
  "lib\paths.js",
  "lib\text.js",
  "lib\models.js",
  "lib\tasks.js",
  "lib\schema.js",
  "lib\settings.js",
  "lib\prefs.js",
  "lib\format.js",
  "lib\http.js",
  "lib\session-api.js",
  "lib\catalog-api.js",
  "lib\catalog.js",
  "lib\native-pick.js",
  "lib\ui-kit.js",
  "lib\ui-home.js",
  "lib\ui-board.js",
  "lib\ui-compose.js",
  "lib\ui-modals.js",
  "locales\en.json",
  "locales\vi.json"
)
foreach ($file in $required) {
  $from = Join-Path $source $file
  if (-not (Test-Path $from -PathType Leaf)) { throw "Missing source file: $from" }
}

New-Item -ItemType Directory -Force -Path $targetRoot | Out-Null

# Stage the whole plugin/ folder (init.ts, plugin.toml, package.json, lib/, locales/
# and anything else under plugin/), then swap it in wholesale. Replacing the target
# instead of merging removes stale files from older installs (for example init.js,
# or files dropped from lib/ and locales/).
if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }
New-Item -ItemType Directory -Force -Path $staging | Out-Null
try {
  Get-ChildItem -LiteralPath $source -Force | Copy-Item -Destination $staging -Recurse -Force
} catch {
  if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
  throw
}

if (Test-Path $target) { Move-Item -LiteralPath $target -Destination $backup }
try {
  Move-Item -LiteralPath $staging -Destination $target
} catch {
  if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
  if ((Test-Path $backup) -and -not (Test-Path $target)) {
    Move-Item -LiteralPath $backup -Destination $target
  }
  throw
}
if (Test-Path $backup) { Remove-Item -Recurse -Force $backup }

Write-Host "Installed plugin '$pluginName' to:"
Write-Host "  $target"
Write-Host ""
Write-Host "Next: open OpenCode Desktop > Settings > Extensions > Plugins,"
Write-Host "press Reload on 'Kanban' (or re-enable it), and approve the server-write capability when prompted."
