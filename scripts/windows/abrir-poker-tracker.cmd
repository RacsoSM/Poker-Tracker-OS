@echo off
rem Junta las manos descargadas de WPT Global en Descargas\WPT y abre Poker Tracker.
rem Usalo al terminar de jugar. No lee la mesa ni toca el programa de WPT:
rem solo mueve los archivos ID_*.png que WPT ya guardo en Descargas.

rem Las capturas anteriores a esta fecha (AAAAMMDD) se quedan donde estan.
set "DESDE=20261231"
set "ORIGEN=%USERPROFILE%\Downloads"
set "DESTINO=%ORIGEN%\WPT"
set "APP=https://pokertrackeros.netlify.app/"

if not exist "%DESTINO%" mkdir "%DESTINO%"
robocopy "%ORIGEN%" "%DESTINO%" ID_*.png /MOV /MAXAGE:%DESDE% /R:2 /W:1 /NP /NDL /NJH
rem robocopy devuelve 8 o mas solo si algo fallo.
if errorlevel 8 (
  echo.
  echo No se pudieron mover algunas capturas. Mira el mensaje de arriba.
  pause
  exit /b 1
)
start "" "%APP%"
