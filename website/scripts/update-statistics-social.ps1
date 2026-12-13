# Feed a JSON object with Buffer and/or Metricool rows on standard input.
# Only the fixed importer is passed as PHP code. Data travel separately on stdin.
$ErrorActionPreference = 'Stop'
$payload = ($input -join "`n").Trim()
if (!$payload.StartsWith('{') -or $payload.Length -gt 32768) { throw 'Tageswerte fehlen oder sind zu groß.' }
$source = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'import-statistics-social.php') -Raw -Encoding utf8
if (!$source.StartsWith('<?php')) { throw 'Importdatei fehlt.' }
$quoted = $source.Substring(5).Replace("`r", '').Replace("'", "'\''")
$remote = "/usr/bin/php8.4 -d display_errors=0 -d log_errors=0 -r '$quoted' -- --live"
$payload | ssh.exe -o BatchMode=yes -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o StrictHostKeyChecking=yes -o ConnectTimeout=15 carmaja-production-ionos $remote
if ($LASTEXITCODE -ne 0) { throw 'Tageswerte konnten nicht bestätigt werden.' }
