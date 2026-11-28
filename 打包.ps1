# 一键把 pickden 文件夹压成可直接分发的 zip
# 用法：在项目根目录运行  .\打包.ps1   或   .\打包.ps1 -Version 1.0.1

param([string]$Version = '1.0.0')

$root = $PSScriptRoot
$src = Join-Path $root 'pickden'
$zip = Join-Path $root ("PickDen-v$Version.zip")

if (-not (Test-Path $src)) { throw "找不到 $src" }

# 先按 manifest 里写的文件逐个点一遍，缺一个就别打
$manifest = Get-Content (Join-Path $src 'manifest.json') -Raw | ConvertFrom-Json
$need = @('background.js', 'popup.html', 'options.html', 'site-skin.css') + $manifest.content_scripts[0].js + $manifest.content_scripts[0].css
$missing = $need | Where-Object { -not (Test-Path (Join-Path $src $_)) }
if ($missing) { throw ("manifest 里写了但文件不存在：" + ($missing -join ', ')) }

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $src -DestinationPath $zip -CompressionLevel Optimal
$size = [math]::Round((Get-Item $zip).Length / 1KB, 0)
Write-Output "打包完成：$zip（${size} KB，版本 v$Version）"
