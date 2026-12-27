@echo off
"C:\Program Files\nodejs\node.exe" --use-system-ca "%~dp0servidor.cjs" --chrome
if errorlevel 1 pause
