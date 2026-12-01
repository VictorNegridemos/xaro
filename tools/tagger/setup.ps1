# Word-linking tagger setup (docs/word-linking/03-plan.md §2.2). PowerShell 5.1, idempotent.
#   powershell -ExecutionPolicy Bypass -File tools/tagger/setup.ps1 [-Force]
# Creates tools/tagger/.venv (Python 3.13), installs CPU-only PyTorch and Stanza (pinned), downloads the bg and en
# Stanza models into tools/tagger/models and runs the worker self-test. Nothing is installed globally; .venv/ and
# models/ are git-ignored. -Force recreates the venv (models are kept).
param([switch]$Force)
$ErrorActionPreference = 'Stop'

$root   = Split-Path -Parent $MyInvocation.MyCommand.Path
$venv   = Join-Path $root '.venv'
$py     = Join-Path $venv 'Scripts\python.exe'
$models = Join-Path $root 'models'
$lock   = Join-Path $root 'requirements.lock.txt'
$req    = Join-Path $root 'requirements.txt'
$worker = Join-Path $root 'worker.py'

function Assert-Exit([string]$what) {
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" }
}

if ($Force -and (Test-Path $venv)) { Remove-Item -Recurse -Force $venv }

if (-not (Test-Path $py)) {
  # py launcher first; otherwise "python" on PATH, accepted only if it is 3.13.
  $base = if (Get-Command py -ErrorAction SilentlyContinue) { @('py', '-3.13') } else { @('python') }
  $baseArgs = @($base | Select-Object -Skip 1)
  & $base[0] @baseArgs -c "import sys; sys.exit(0 if sys.version_info[:2] == (3, 13) else 1)"
  if ($LASTEXITCODE -ne 0) { throw 'Python 3.13 not found (py -3.13 or python)' }
  & $base[0] @baseArgs -m venv $venv
  Assert-Exit 'python -m venv'
}

& $py -m pip install --disable-pip-version-check --upgrade pip
Assert-Exit 'pip upgrade'

if (Test-Path $lock) {
  & $py -m pip install --disable-pip-version-check --index-url https://pypi.org/simple --extra-index-url https://download.pytorch.org/whl/cpu -r $lock
  Assert-Exit 'pip install -r requirements.lock.txt'
} else {
  & $py -m pip install --disable-pip-version-check --index-url https://download.pytorch.org/whl/cpu 'torch==2.15.0+cpu'
  Assert-Exit 'pip install torch (CPU)'
  & $py -m pip install --disable-pip-version-check -r $req
  Assert-Exit 'pip install -r requirements.txt'
  $frozen = & $py -m pip freeze --disable-pip-version-check
  Assert-Exit 'pip freeze'
  if (-not ($frozen -contains 'torch==2.15.0+cpu')) { throw 'pip freeze does not list torch==2.15.0+cpu' }
  [IO.File]::WriteAllLines($lock, [string[]]$frozen, (New-Object Text.UTF8Encoding $false))   # UTF-8 without BOM
}

# CPU-only PyTorch, never CUDA.
& $py -I -c "import torch; assert '+cpu' in torch.__version__ and not torch.cuda.is_available(), torch.__version__"
Assert-Exit 'CPU-only torch check'

& $py -I -X utf8 $worker --download --models $models
Assert-Exit 'model download'
& $py -I -X utf8 $worker --selftest --models $models
Assert-Exit 'worker self-test'

$venvMb   = (Get-ChildItem -Recurse -Force $venv | Measure-Object Length -Sum).Sum / 1MB
$modelsMb = (Get-ChildItem -Recurse -Force $models | Measure-Object Length -Sum).Sum / 1MB
"venv: {0:N0} MB, models: {1:N0} MB" -f $venvMb, $modelsMb
'Tagger ready.'
