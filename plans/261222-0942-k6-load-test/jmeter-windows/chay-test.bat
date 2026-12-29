@echo off
rem Cach dung: chay-test.bat [so user] [so giay]     vi du: chay-test.bat 50 300
cd /d "%~dp0"
set USERS=%1
set DURATION=%2
if "%USERS%"=="" set USERS=1
if "%DURATION%"=="" set DURATION=30
set /a RAMPUP=DURATION/4
set JMETER=apache-jmeter-5.6.3\bin\jmeter.bat
if not exist "%JMETER%" (
  echo Khong thay %JMETER% - hay giai nen JMeter vao cung thu muc nay
  pause
  exit /b 1
)
set RUN=ket-qua-%USERS%user-%RANDOM%
mkdir "%RUN%"
call "%JMETER%" -n -t ai-hub-load-test.jmx -q may-chu.properties -Jusers=%USERS% -Jrampup=%RAMPUP% -Jduration=%DURATION% -l "%RUN%\ket-qua.csv" -j "%RUN%\jmeter.log" -e -o "%RUN%\bao-cao"
if exist "%RUN%\bao-cao\index.html" start "" "%RUN%\bao-cao\index.html"
pause
