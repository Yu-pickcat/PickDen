# 续传：只补还没进仓库的文件（中文名用 quotepath=false 取原始路径）
$ErrorActionPreference = 'Stop'
$root = 'D:\pickcat\PickDen'
$repo = 'Yu-pickcat/PickDen'
Set-Location $root
git config --local core.quotepath false

$remote = (gh api "repos/$repo/git/trees/main?recursive=1" | ConvertFrom-Json).tree | Where-Object { $_.type -eq 'blob' } | ForEach-Object { $_.path }
$local = git ls-files
"远程已有: $($remote.Count) 本地: $($local.Count)"

foreach ($f in $local) {
  if ($remote -contains $f) { continue }
  $full = Join-Path $root ($f -replace '/', '\')
  if (-not (Test-Path -LiteralPath $full)) { Write-Output "SKIP(缺失) $f"; continue }
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($full))
  $body = @{ message = "Add $f"; content = $b64 } | ConvertTo-Json -Compress
  $tmp = Join-Path $env:TEMP ('pd-body-' + [guid]::NewGuid().ToString('N') + '.json')
  [IO.File]::WriteAllText($tmp, $body, (New-Object Text.UTF8Encoding $false))
  $enc = ($f -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  $out = gh api -X PUT "repos/$repo/contents/$enc" --input $tmp 2>&1
  Remove-Item $tmp -Force
  if ($LASTEXITCODE -eq 0) { Write-Output "OK   $f" } else { Write-Output "FAIL $f :: $($out | Select-Object -Last 1)" }
}
Write-Output '--- 最终远程文件数 ---'
gh api "repos/$repo/git/trees/main?recursive=1" | ConvertFrom-Json | ForEach-Object { $_.tree.Count }
