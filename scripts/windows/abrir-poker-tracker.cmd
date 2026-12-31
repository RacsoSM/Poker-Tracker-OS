@echo off
rem Junta las manos descargadas de WPT Global en Descargas\WPT y abre Poker Tracker.
rem Usalo al terminar de jugar. No lee la mesa ni toca el programa de WPT:
rem solo mueve los archivos ID_*.png que WPT ya guardo en Descargas, y las
rem capturas de My stats que guardes ahi con el nombre stats.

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

rem Cada captura de My stats recibe un numero libre, para no pisar la de otra sesion.
pushd "%ORIGEN%"
for /f "delims=" %%F in ('dir /b /a-d stats.* "stats (*).*" 2^>nul') do call :mover "%%F"
popd
start "" "%APP%"
exit /b 0

:mover
if /i not "%~x1"==".png" if /i not "%~x1"==".jpg" if /i not "%~x1"==".jpeg" exit /b 0
set /a N=1
:buscar
if exist "%DESTINO%\stats-%N%.*" (
  set /a N+=1
  goto buscar
)
move "%~1" "%DESTINO%\stats-%N%%~x1"
if errorlevel 1 pause
exit /b 0
