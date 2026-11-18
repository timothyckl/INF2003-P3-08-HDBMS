[CmdletBinding()]
param(
    [string]$OutputDirectory = "output/submission"
)

$ErrorActionPreference = "Stop"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$destination = Join-Path $repositoryRoot $OutputDirectory
$archive = Join-Path $destination "P3-08-HDBMS-source.zip"

Push-Location $repositoryRoot
try {
    $changes = git status --porcelain
    if ($changes) {
        throw "The worktree is not clean. Commit or remove changes before packaging."
    }

    $packagePaths = @(
        ".env.example",
        ".flake8",
        "README.md",
        "compose.yaml",
        "pyproject.toml",
        "requirements.txt",
        "datasets",
        "docs",
        "frontend",
        "src"
    )

    foreach ($path in $packagePaths) {
        if (-not (Test-Path -LiteralPath $path)) {
            throw "Required package path is missing: $path"
        }
    }

    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    git archive --format=zip --prefix="HDBMS/" --output=$archive HEAD -- $packagePaths
    if ($LASTEXITCODE -ne 0) {
        throw "git archive failed with exit code $LASTEXITCODE."
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($archive)
    try {
        $names = $zip.Entries.FullName
        $forbidden = $names | Where-Object {
            $_ -match '(^|/)(\.env|\.git|\.venv|node_modules|__pycache__|dist)(/|$)'
        }
        if ($forbidden) {
            throw "The archive contains excluded content: $($forbidden -join ', ')"
        }

        foreach ($required in @(
            "HDBMS/README.md",
            "HDBMS/docs/user_manual.md",
            "HDBMS/src/hdbms/cli.py",
            "HDBMS/frontend/package.json"
        )) {
            if ($names -notcontains $required) {
                throw "The archive is missing: $required"
            }
        }
    }
    finally {
        $zip.Dispose()
    }

    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $archive
    [pscustomobject]@{
        Archive = $archive
        SizeMiB = [math]::Round((Get-Item -LiteralPath $archive).Length / 1MB, 2)
        SHA256 = $hash.Hash
    }
}
finally {
    Pop-Location
}
