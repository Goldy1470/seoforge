$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$pluginRoot = Join-Path $repoRoot 'connectors\wordpress\rankra-connector'
$output = Join-Path $repoRoot 'app\public\rankra-connector.zip'
Compress-Archive -Path $pluginRoot -DestinationPath $output -Force
Write-Output "Wrote $output"
