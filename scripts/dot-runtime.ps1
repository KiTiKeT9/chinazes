$ErrorActionPreference = 'Stop'
$runtime = Join-Path $PSScriptRoot '../resources/dot'
$archive = Join-Path ([System.IO.Path]::GetTempPath()) ("chez-dot-" + [guid]::NewGuid() + ".zip")
$release = 'https://github.com/openai/tunnel-client/releases/download/v0.0.23'
$digest = '8e3ec48552c29c9c5fe030c6217afbbf0c92550821ff56b06e1aa89157e983ad'
try {
    Invoke-WebRequest -UseBasicParsing -Uri "$release/tunnel-client-runtime-v0.0.23-windows-amd64.zip" -OutFile $archive -TimeoutSec 120
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $digest) {
        throw 'Unexpected checksum for OpenAI tunnel-client-runtime'
    }
    # Keep upstream LICENSE, NOTICE and third-party notices alongside the executable.
    Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
} finally {
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
}
