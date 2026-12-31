@echo off
rem Junta las manos descargadas de WPT Global en Descargas\WPT y abre Poker Tracker.
rem Usalo al terminar de jugar. No lee la mesa ni toca el programa de WPT:
rem solo mueve los archivos ID_*.png que WPT ya guardo en Descargas, y las
rem capturas de My stats que guardes ahi con el nombre stats.

rem Las capturas anteriores a esta fecha (AAAAMMDD) se quedan donde estan.
set "DESDE=20261231"
set "ORIGEN=%USERPROFILE%\Downloads"
set "DESTINO=%ORIGEN%\WPT"
rem Aqui queda apuntado lo que hizo la ultima vez, por si algo no entra.
set "REGISTRO=%DESTINO%\registro.txt"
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
>"%REGISTRO%" echo Version 3 - %DATE% %TIME%
for %%E in (png jpg jpeg) do (
  call :mover "%ORIGEN%\stats.%%E"
  for /l %%I in (1,1,9) do call :mover "%ORIGEN%\stats (%%I).%%E"
)
start "" "%APP%"
exit /b 0

:mover
if not exist "%~1" exit /b 0
set /a N=1
:buscar
if not exist "%DESTINO%\stats-%N%.*" goto libre
set /a N+=1
goto buscar
:libre
move "%~1" "%DESTINO%\stats-%N%%~x1"
if errorlevel 1 (
  >>"%REGISTRO%" echo No se pudo mover %~nx1
  echo No se pudo mover la captura de My stats. Mira el mensaje de arriba.
  pause
  exit /b 1
)
>>"%REGISTRO%" echo %~nx1 paso a stats-%N%%~x1
exit /b 0
