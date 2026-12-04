$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifestPath = Join-Path $root "photo-manifest.json"
$tournamentPath = Join-Path $root "tournament.json"
$playersDir = Join-Path $root "players"
$reportPath = Join-Path $root "photo-download-report.txt"

function Get-SafeBaseName([string]$Value) {
  $name = [string]$Value
  $name = $name.Normalize([Text.NormalizationForm]::FormD)
  $name = [regex]::Replace($name, '\p{Mn}', '')
  $name = $name -replace '[đĐ]', 'd'
  $name = $name.ToLowerInvariant() -replace '[^a-z0-9]+', '-'
  $name = $name.Trim('-')
  if ([string]::IsNullOrWhiteSpace($name)) { return 'player' }
  return $name
}

function Get-ImageExtension([byte[]]$Bytes, [string]$ContentType) {
  if ($Bytes.Length -ge 8 -and $Bytes[0] -eq 0x89 -and $Bytes[1] -eq 0x50 -and $Bytes[2] -eq 0x4E -and $Bytes[3] -eq 0x47 -and $Bytes[4] -eq 0x0D -and $Bytes[5] -eq 0x0A -and $Bytes[6] -eq 0x1A -and $Bytes[7] -eq 0x0A) { return 'png' }
  if ($Bytes.Length -ge 3 -and $Bytes[0] -eq 0xFF -and $Bytes[1] -eq 0xD8 -and $Bytes[2] -eq 0xFF) { return 'jpg' }
  if ($Bytes.Length -ge 6) {
    $sig = [Text.Encoding]::ASCII.GetString($Bytes, 0, 6)
    if ($sig -eq 'GIF87a' -or $sig -eq 'GIF89a') { return 'gif' }
  }
  if ($Bytes.Length -ge 12) {
    $riff = [Text.Encoding]::ASCII.GetString($Bytes, 0, 4)
    $webp = [Text.Encoding]::ASCII.GetString($Bytes, 8, 4)
    if ($riff -eq 'RIFF' -and $webp -eq 'WEBP') { return 'webp' }
  }
  throw "CDN response is not a supported image (Content-Type: $ContentType; bytes: $($Bytes.Length))."
}

function Download-Image([string]$Url, [string]$FileBase, [string[]]$AllowedHosts) {
  $uri = [Uri]$Url
  if ($uri.Scheme -ne 'https') { throw 'Only HTTPS image URLs are allowed.' }
  $hostName = $uri.DnsSafeHost.ToLowerInvariant()
  $hostAllowed = $false
  foreach ($allowed in $AllowedHosts) {
    if ($hostName -eq ([string]$allowed).ToLowerInvariant()) { $hostAllowed = $true; break }
  }
  if (-not $hostAllowed -and -not $hostName.EndsWith('.r2.dev')) {
    throw "CDN host is not in the export allow-list: $hostName"
  }

  $lastError = $null
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    $response = $null
    $memory = $null
    try {
      $request = [Net.HttpWebRequest]::Create($uri)
      $request.Method = 'GET'
      $request.UserAgent = 'TruechipBroadcastPlayerDownloader/1.0'
      $request.Timeout = 60000
      $request.ReadWriteTimeout = 60000
      $request.AllowAutoRedirect = $true
      $request.MaximumAutomaticRedirections = 5
      $response = $request.GetResponse()
      $contentType = [string]$response.ContentType
      $stream = $response.GetResponseStream()
      $memory = New-Object IO.MemoryStream
      $stream.CopyTo($memory)
      $bytes = $memory.ToArray()
      $stream.Dispose()
      if ($bytes.Length -lt 16) { throw "Image response is too small ($($bytes.Length) bytes)." }
      $extension = Get-ImageExtension -Bytes $bytes -ContentType $contentType
      $fileName = "$FileBase.$extension"
      $target = Join-Path $playersDir $fileName
      [IO.File]::WriteAllBytes($target, $bytes)
      return "players/$fileName"
    }
    catch {
      $lastError = $_.Exception.Message
      if ($attempt -lt 3) { Start-Sleep -Seconds (1 + $attempt) }
    }
    finally {
      if ($memory) { $memory.Dispose() }
      if ($response) { $response.Dispose() }
    }
  }
  throw $lastError
}

try {
  if (-not (Test-Path -LiteralPath $manifestPath)) { throw 'Missing photo-manifest.json. Extract the complete ZIP before running this file.' }
  if (-not (Test-Path -LiteralPath $tournamentPath)) { throw 'Missing tournament.json.' }
  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $tournament = Get-Content -LiteralPath $tournamentPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if (-not (Test-Path -LiteralPath $playersDir)) { New-Item -ItemType Directory -Path $playersDir | Out-Null }

  $allowedHosts = @($manifest.allowed_hosts | Where-Object { $_ })
  $downloaded = @{}
  $failures = New-Object System.Collections.Generic.List[string]
  $photos = @($manifest.photos)
  $total = $photos.Count
  $index = 0

  Write-Host ''
  Write-Host 'TRUECHIP - PLAYER PHOTO DOWNLOADER' -ForegroundColor Cyan
  Write-Host "Found $total public photo URL(s)." -ForegroundColor Gray
  Write-Host ''

  foreach ($photo in $photos) {
    $index++
    $playerId = [string]$photo.player_id
    $playerName = [string]$photo.player_name
    $fileBase = Get-SafeBaseName $playerId
    if ([string]::IsNullOrWhiteSpace($playerId)) { $fileBase = Get-SafeBaseName $photo.file_base }
    Write-Progress -Activity 'Downloading player photos' -Status "$index / $total - $playerName" -PercentComplete ([int](100 * $index / [Math]::Max(1, $total)))
    try {
      $relativePath = Download-Image -Url ([string]$photo.url) -FileBase $fileBase -AllowedHosts $allowedHosts
      $downloaded[$playerId] = $relativePath
      Write-Host "[OK] $playerName -> $relativePath" -ForegroundColor Green
    }
    catch {
      $message = "[FAILED] $playerName ($playerId): $($_.Exception.Message)"
      $failures.Add($message)
      Write-Host $message -ForegroundColor Red
    }
  }
  Write-Progress -Activity 'Downloading player photos' -Completed

  foreach ($team in @($tournament.teams)) {
    foreach ($player in @($team.players)) {
      $id = [string]$player.id
      if ($downloaded.ContainsKey($id)) { $player.photo_file = $downloaded[$id] }
      else { $player.photo_file = $null }
    }
  }

  $json = ConvertTo-Json -InputObject $tournament -Depth 100
  $utf8NoBom = New-Object System.Text.UTF8Encoding -ArgumentList $false
  [IO.File]::WriteAllText($tournamentPath, $json, $utf8NoBom)

  $missing = @($manifest.missing_photos)
  foreach ($item in $missing) {
    $failures.Add("[NO URL] $($item.name): $($item.error)")
  }
  $report = @(
    'TRUECHIP PLAYER PHOTO DOWNLOAD REPORT',
    "Downloaded: $($downloaded.Count) / $total",
    "Failed or missing URL: $($failures.Count)",
    "Updated: tournament.json",
    ''
  ) + @($failures)
  [IO.File]::WriteAllLines($reportPath, [string[]]$report, $utf8NoBom)

  Write-Host ''
  Write-Host "Finished: $($downloaded.Count) / $total image(s) downloaded." -ForegroundColor Cyan
  Write-Host 'tournament.json has been updated with local photo_file paths.' -ForegroundColor Green
  if ($failures.Count -gt 0) {
    Write-Host "Some images could not be downloaded. See photo-download-report.txt ($($failures.Count) issue(s))." -ForegroundColor Yellow
  }
  Write-Host "Output folder: $playersDir" -ForegroundColor Gray
  if ($failures.Count -gt 0) { exit 2 }
  exit 0
}
catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}