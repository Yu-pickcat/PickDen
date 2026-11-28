# 走 GitHub contents API 提交文件（本机 git push 到 443 不通时的替代方案）
$ErrorActionPreference = 'Stop'
$root = 'D:\pickcat\PickDen'
$repo = 'Yu-pickcat/PickDen'
Set-Location $root

$files = git ls-files
$ok = 0; $fail = @()
foreach ($f in $files) {
  $full = Join-Path $root ($f -replace '/', '\')
  $bytes = [IO.File]::ReadAllBytes($full)
  $b64 = [Convert]::ToBase64String($bytes)
  $body = @{ message = "Add $f"; content = $b64 } | ConvertTo-Json -Compress
  $tmp = Join-Path $env:TEMP ('pd-body-' + [guid]::NewGuid().ToString('N') + '.json')
  [IO.File]::WriteAllText($tmp, $body, (New-Object Text.UTF8Encoding $false))
  $enc = ($f -split '/' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  $out = gh api -X PUT "repos/$repo/contents/$enc" --input $tmp 2>&1
  Remove-Item $tmp -Force
  if ($LASTEXITCODE -eq 0) { $ok++; Write-Output "OK   $f" }
  else { $fail += $f; Write-Output "FAIL $f :: $($out | Select-Object -Last 2)" }
}
Write-Output "完成：成功 $ok / 失败 $($fail.Count)"
if ($fail.Count) { $fail | ForEach-Object { "未传：$_" } }
