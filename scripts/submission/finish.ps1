# Finishes the benchmark after the owner's review of the eight final tasks. Run it from the repository root:
#
#   powershell -ExecutionPolicy Bypass -File scripts\submission\finish.ps1
#
# It writes the final freeze, runs the credential-free dry run, sends the eight tasks to each of the four models once per
# trial (TRIALS in scripts\gate5\metrics.ts; 8 x 4 x TRIALS paid API requests in all, GPT-6 Astra first in every trial),
# writes and freezes the results, and fills in docs\submission.md. It can be run again after a stop: finished runs are
# skipped and an unfinished run resumes. It stops at the first failure. Keys come from the DIELINEBENCH_*_API_KEY user
# environment variables and are never printed.

$ErrorActionPreference = 'Stop'
$models = 'astra', 'anthropic', 'openai', 'google'

function Step([string]$Name, [string[]]$PnpmArgs) {
  Write-Host "`n== $Name"
  & pnpm -s @PnpmArgs
  if ($LASTEXITCODE -ne 0) { throw "$Name failed (exit $LASTEXITCODE). Nothing later was run." }
}

foreach ($v in 'DIELINEBENCH_ANTHROPIC_API_KEY', 'DIELINEBENCH_OPENAI_API_KEY', 'DIELINEBENCH_GEMINI_API_KEY') {
  $value = [Environment]::GetEnvironmentVariable($v, 'User')
  if (-not $value) { throw "$v is not set for this user." }
  Set-Item -Path "Env:$v" -Value $value
}

if (Test-Path 'benchmark\heldout\final-benchmark-freeze.json') {
  Step 'Verify the final freeze' @('gate5:freeze', '--check')
} else {
  Step 'Write the final freeze (refuses unless all 8 tasks are confirmed)' @('gate5:freeze')
}
Step 'Dry run: build and audit every request, send nothing' @('gate5:run')

$trials = [int](Select-String -Path 'scripts\gate5\metrics.ts' -Pattern 'export const TRIALS = (\d+)').Matches[0].Groups[1].Value
foreach ($t in 1..$trials) {
  $dir = if ($t -eq 1) { 'benchmark\heldout\final\results' } else { "benchmark\heldout\final\results\trial-$t" }
  foreach ($m in $models) {
    $done = $false
    if (Test-Path "$dir\primary-runs.json") {
      $id = (Get-Content "$dir\primary-runs.json" -Raw | ConvertFrom-Json).$m
      if ($id -and (Test-Path "$dir\runs\$id\run-manifest.json")) { $done = $true }
    }
    if ($done) { Write-Host "`n== $m trial $t is already complete; skipped"; continue }
    Step "Live run: $m, trial $t of $trials (8 requests)" @('submission:run', '--model', $m, '--trial', "$t")
  }
}

Step 'Write the results' @('gate5:results')
Step 'Freeze the results' @('gate5:results', '--freeze')
Step 'Fill in the submission text' @('submission:fill')
Write-Host "`nDone. Results: benchmark\heldout\final\final-results.md. Submission text: docs\submission.md."
