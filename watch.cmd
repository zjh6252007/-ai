@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
node cli.mjs replay --in example-replay.json --quilboars
if errorlevel 1 goto finish
node cli.mjs golem-demo
:finish
pause
popd
