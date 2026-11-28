# 把本地改动同步到 GitHub（仓库里已有的文件先取 sha 再覆盖）
$ErrorActionPreference = 'Stop'
$root = 'D:\pickcat\PickDen'
$repo = 'Yu-pickcat/PickDen'
Set-Location $root
git config --local core.quotepath false
git add -A | Out-Null

$files = git ls-files
$ok = 0; $fail = @()
foreach ($f in $files) {
  $full = Join-Path $root ($f -replace '/', '\')
  if (-not (Test-Path -LiteralPath $full)) { continue }
  $enc = ($f -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  $sha = gh api "repos/$repo/contents/$enc" --jq '.sha' 2>$null
  $doc = @{ message = "Update $f"; content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($full)) }
  if ($LASTEXITCODE -eq 0 -and $sha) { $doc.sha = $sha.Trim() }
  $tmp = Join-Path $env:TEMP ('pd-' + [guid]::NewGuid().ToString('N') + '.json')
  [IO.File]::WriteAllText($tmp, ($doc | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
  $out = gh api -X PUT "repos/$repo/contents/$enc" --input $tmp 2>&1
  Remove-Item $tmp -Force
  if ($LASTEXITCODE -eq 0) { $ok++ } else { $fail += "$f :: $($out | Select-Object -Last 1)" }
}
"同步完成：成功 $ok / 失败 $($fail.Count)"
if ($fail.Count) { $fail | ForEach-Object { "FAIL $_" } }
