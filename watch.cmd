@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
node cli.mjs replay --in example-replay.json --seat 2 --round 6
popd
pause
