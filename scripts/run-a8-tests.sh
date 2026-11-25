#!/bin/sh
# Lab Assignment 8: runs the A8 test cases (and the full regression suite) and saves the results as evidence.
cd "$(dirname "$0")/.." || exit 1
OUT=docs/testing/assignment-08/results
mkdir -p "$OUT"
PG_BIN=/opt/homebrew/opt/postgresql@16/bin
if [ -x "$PG_BIN/pg_isready" ] && ! "$PG_BIN/pg_isready" -q; then brew services start postgresql@16 >/dev/null; sleep 2; fi
cd server
{ echo "Run at: $(date '+%d/%m/%Y %H:%M:%S %Z')"; node -v; } > "../$OUT/environment.txt"
npx vitest run src/routes/assignment8.int.test.ts --reporter=verbose --reporter=json --outputFile.json="../$OUT/a8-results.json" 2>&1 | tee "../$OUT/a8-run.txt"
npx vitest run --reporter=verbose 2>&1 | tee "../$OUT/full-suite-run.txt"
echo "Results saved in $OUT"
