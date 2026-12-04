/* Truechip Football — OBS export package builder.
   Exports only season teams/rosters, fixtures and a local CDN image downloader.
   Player portraits are downloaded by PowerShell after extracting the ZIP, so
   browser CORS and the optional Cloudflare Worker proxy are not involved. */
(() => {
  const config = () => window.TFC_MEDIA_CONFIG || {};
  const safeName = value => String(value || "season")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "season";

  function pathFromValue(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    let pathname = raw;
    try {
      if (/^https?:\/\//i.test(raw)) pathname = new URL(raw).pathname;
    } catch (_) { return ""; }
    const marker = pathname.indexOf("/players/");
    if (marker >= 0) pathname = pathname.slice(marker + 1);
    pathname = pathname.replace(/^\/+/, "").split(/[?#]/)[0];
    try { pathname = pathname.split("/").map(part => decodeURIComponent(part)).join("/"); }
    catch (_) {}
    return pathname.startsWith("players/") && !pathname.includes("..") && !pathname.includes("\\")
      ? pathname : "";
  }

  function publicBase() {
    return String(config().publicBase || "").trim().replace(/\/+$/, "");
  }

  function photoUrlFor(player) {
    const direct = String(player?.photo_url || "").trim();
    if (/^https:\/\//i.test(direct)) return direct;
    const path = pathFromValue(player?.photo_path) || pathFromValue(direct);
    const base = publicBase();
    if (!path || !/^https:\/\//i.test(base)) return "";
    const encoded = path.split("/").map(segment => encodeURIComponent(segment)).join("/");
    return `${base}/${encoded}`;
  }

  function normalizeExportData(input) {
    const season = input.season || {};
    const teams = (input.teams || []).map((team, index) => ({
      id: String(team.id ?? team.team_id ?? team.key ?? `team-${index + 1}`),
      name: String(team.name ?? team.team_name ?? `Team ${index + 1}`),
      group_name: team.group_name || team.groupName || null,
      players: (team.players || []).map(player => ({
        id: String(player.id ?? player.player_id ?? ""),
        name: String(player.name ?? player.player_name ?? player.display_name ?? ""),
        photo_url: player.photo_url || null,
        photo_path: player.photo_path || null
      }))
    }));

    const teamById = new Map(teams.map(team => [team.id, team]));
    const matches = (input.matches || []).map((match, index) => {
      const homeId = match.home_team_id ?? match.homeKey ?? null;
      const awayId = match.away_team_id ?? match.awayKey ?? null;
      const homeTeam = teamById.get(String(homeId)) || match.homeTeam || null;
      const awayTeam = teamById.get(String(awayId)) || match.awayTeam || null;
      return {
        match_number: Number(match.match_number ?? match.matchNumber ?? index + 1),
        round_name: match.round_name || match.roundName || null,
        stage_type: match.stage_type || match.stageType || null,
        group_name: match.group_name || match.groupName || null,
        round_number: match.round_number ?? match.roundNumber ?? null,
        match_date: match.match_date || null,
        home_team_id: homeId == null ? null : String(homeId),
        home_team: homeTeam?.name || homeTeam?.team_name || match.home_team_name || null,
        home_qualifier: match.home_qualifier || match.homeQualifierCode || match.homeQualifier || null,
        home_qualifier_label: match.homeQualifier || null,
        away_team_id: awayId == null ? null : String(awayId),
        away_team: awayTeam?.name || awayTeam?.team_name || match.away_team_name || null,
        away_qualifier: match.away_qualifier || match.awayQualifierCode || match.awayQualifier || null,
        away_qualifier_label: match.awayQualifier || null
      };
    });

    return {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      season: {
        id: season.id || null,
        title: season.title || season.name || "Truechip Football",
        season_number: season.season_number ?? null
      },
      teams,
      matches
    };
  }

  async function download(input, options = {}) {
    if (!window.JSZip) throw new Error("Không tải được thư viện tạo ZIP. Hãy tải lại trang khi có Internet.");
    const data = normalizeExportData(input);
    if (data.teams.length < 2) throw new Error("Cần ít nhất 2 đội để xuất dữ liệu.");
    if (!data.matches.length) throw new Error("Chưa có lịch thi đấu để xuất.");
    const players = data.teams.flatMap(team => team.players);
    if (!players.length) throw new Error("Danh sách đội chưa có thành viên.");

    const profileMap = new Map();
    players.forEach(player => {
      if (player.id && !profileMap.has(player.id)) profileMap.set(player.id, player);
    });
    const uniquePlayers = [...profileMap.values()];
    const manifestPhotos = [];
    const missingPhotos = [];
    const allowedHosts = new Set();
    const base = publicBase();
    try { if (base) allowedHosts.add(new URL(base).hostname.toLowerCase()); } catch (_) {}

    uniquePlayers.forEach((player, index) => {
      const url = photoUrlFor(player);
      if (url) {
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== "https:") throw new Error("Chỉ chấp nhận URL HTTPS.");
          manifestPhotos.push({
            player_id: player.id,
            player_name: player.name || player.id,
            file_base: safeName(player.id || player.name || `player-${index + 1}`),
            url,
            photo_path: pathFromValue(player.photo_path) || pathFromValue(player.photo_url) || null
          });
        } catch (error) {
          missingPhotos.push({ name: player.name || player.id, error: error.message || "URL ảnh không hợp lệ." });
        }
      } else {
        missingPhotos.push({ name: player.name || player.id, error: "Không có URL ảnh công khai hoặc photo_path hợp lệ." });
      }
      options.onProgress?.({ completed: index + 1, total: uniquePlayers.length, name: player.name, phase: "manifest" });
    });

    // Images are intentionally not fetched in the browser. This avoids CORS and
    // Worker availability problems; the included PowerShell script downloads
    // the public R2 URLs directly on the user's Windows machine.
    data.teams.forEach(team => team.players.forEach(player => { player.photo_file = null; }));

    const manifest = {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      season_title: data.season.title,
      allowed_hosts: [...allowedHosts],
      photos: manifestPhotos,
      missing_photos: missingPhotos
    };

    const zip = new JSZip();
    zip.file("tournament.json", JSON.stringify({ teams: data.teams, matches: data.matches }, null, 2));
    zip.file("photo-manifest.json", JSON.stringify(manifest, null, 2));
    zip.file("DOWNLOAD_IMAGES.bat", BAT_SCRIPT);
    zip.file("download-players.ps1", POWERSHELL_SCRIPT);
    zip.file("README_IMAGES.txt", IMAGE_README);

    const blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });
    const seasonName = safeName(data.season.title);
    const fileName = `truechip-obs-${seasonName}.zip`;
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = fileName;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);

    return {
      fileName,
      teamCount: data.teams.length,
      matchCount: data.matches.length,
      playerCount: players.length,
      photoCount: manifestPhotos.length,
      missingPhotos,
      failedPhotos: missingPhotos,
      downloadMethod: "local-powershell"
    };
  }

  const BAT_SCRIPT = `@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\necho.\r\necho TRUECHIP - PLAYER PHOTO DOWNLOADER\r\necho ----------------------------------\r\necho This downloads public player photos from the CDN into .\\players\\.\r\necho.\r\npowershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0download-players.ps1"\r\nset "EXITCODE=%ERRORLEVEL%"\r\necho.\r\nif not "%EXITCODE%"=="0" (\r\n  echo Download finished with errors. Read photo-download-report.txt for details.\r\n) else (\r\n  echo All available player photos have been processed.\r\n)\r\necho.\r\npause\r\nexit /b %EXITCODE%\r\n`;

  const POWERSHELL_SCRIPT = String.raw`$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifestPath = Join-Path $root "photo-manifest.json"
$tournamentPath = Join-Path $root "tournament.json"
$playersDir = Join-Path $root "players"
$reportPath = Join-Path $root "photo-download-report.txt"

function Get-SafeBaseName([string]$Value) {
  $name = [string]$Value
  # Keep this script ASCII-only for Windows PowerShell 5.1 compatibility.
  # Player IDs are used as file names, so Vietnamese transliteration is unnecessary.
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
`;

  const IMAGE_README = `TRUECHIP OBS - PLAYER PHOTO DOWNLOAD\n===================================\n\n1. Extract the entire ZIP into a normal Windows folder.\n2. Make sure tournament.json, photo-manifest.json, DOWNLOAD_IMAGES.bat and\n   download-players.ps1 are in the same folder.\n3. Double-click DOWNLOAD_IMAGES.bat. Keep the internet connection active.\n4. Wait until the PowerShell window says Finished.\n5. The script creates players\\ and updates tournament.json with local photo_file paths.\n6. Copy the completed tournament.json and players\\ folder into your Truechip\n   Broadcast data/package folder as instructed by the OBS Broadcast version.\n\nThe downloader uses public HTTPS image URLs from the CDN directly. It does not\nneed Cloudflare credentials, a Worker URL, a browser CORS workaround or Node.js.\nIt retries failed downloads up to three times and writes photo-download-report.txt.\nRun DOWNLOAD_IMAGES.bat again to retry; successfully downloaded images are fetched\nagain and tournament.json is refreshed.\n\nOnly public player portrait URLs included in photo-manifest.json are requested.\n`;

  window.TFCBroadcastExport = { download };
})();
