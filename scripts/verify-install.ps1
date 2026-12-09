<#
.SYNOPSIS
  Sanity-checks a produced painda installer EXE.

.DESCRIPTION
  Verifies the file exists, has a plausible size, starts with a valid
  PE header, and reports the Authenticode signature status. Exit code 0
  on success, 1 on failure. Works in Windows PowerShell 5.1 and pwsh.

.PARAMETER Path
  Path to the installer EXE.

.PARAMETER MinSizeMB
  Minimum accepted size in MB. Default: 10.

.PARAMETER RequireSignature
  Fail when the EXE is not Authenticode-signed.

.EXAMPLE
  ./scripts/verify-install.ps1 -Path dist-installer/My-App-Setup-1.0.0.exe
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Path,

  [int]$MinSizeMB = 10,

  [switch]$RequireSignature
)

$ErrorActionPreference = 'Stop'

function Fail($message) {
  Write-Host "FAIL: $message" -ForegroundColor Red
  exit 1
}

if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
  Fail "file not found: $Path"
}

$item = Get-Item -LiteralPath $Path
$sizeMb = [math]::Round($item.Length / 1MB, 1)
Write-Host "file: $($item.FullName)"
Write-Host "size: $sizeMb MB"

if ($sizeMb -lt $MinSizeMB) {
  Fail "size $sizeMb MB is below the $MinSizeMB MB minimum"
}

try {
  $stream = [System.IO.File]::OpenRead($item.FullName)
  try {
    $reader = New-Object System.IO.BinaryReader($stream)
    $mz = $reader.ReadBytes(2)
    if ($mz.Length -ne 2 -or $mz[0] -ne 0x4D -or $mz[1] -ne 0x5A) {
      Fail "missing MZ header"
    }
    $stream.Seek(0x3C, [System.IO.SeekOrigin]::Begin) | Out-Null
    $peOffset = $reader.ReadInt32()
    if ($peOffset -le 0 -or $peOffset -ge $item.Length - 4) {
      Fail "invalid PE header offset: $peOffset"
    }
    $stream.Seek($peOffset, [System.IO.SeekOrigin]::Begin) | Out-Null
    $signature = $reader.ReadBytes(4)
    if ($signature.Length -ne 4 -or
        $signature[0] -ne 0x50 -or $signature[1] -ne 0x45 -or
        $signature[2] -ne 0x00 -or $signature[3] -ne 0x00) {
      Fail "missing PE signature"
    }
  } finally {
    $stream.Dispose()
  }
  Write-Host 'PE header: OK' -ForegroundColor Green
} catch {
  Fail "could not read PE header: $($_.Exception.Message)"
}

$signatureInfo = Get-AuthenticodeSignature -LiteralPath $item.FullName
Write-Host "signature: $($signatureInfo.Status)"
if ($signatureInfo.SignerCertificate) {
  Write-Host "signer:    $($signatureInfo.SignerCertificate.Subject)"
}
if ($RequireSignature -and $signatureInfo.Status -ne 'Valid') {
  Fail "Authenticode signature is not valid (status: $($signatureInfo.Status))"
}

Write-Host 'OK' -ForegroundColor Green
exit 0
