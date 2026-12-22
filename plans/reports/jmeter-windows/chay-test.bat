@echo off
rem  chay-test.bat                      Chay theo users, duration trong cau-hinh.properties
rem  chay-test.bat kiem-tra             Mo thu tung link 1 lan
rem  chay-test.bat 50 300               50 user trong 300 giay
rem  chay-test.bat 500 600 tang-dan     Tang dan toi 500 user de tim gioi han
setlocal
cd /d "%~dp0"
set "JMETER=apache-jmeter-5.6.3\bin\jmeter.bat"
if not exist "%JMETER%" goto thieu_jmeter
if not exist links.txt goto thieu_link
if "%~1"=="" goto theo_cau_hinh
if /i "%~1"=="kiem-tra" goto kiem_tra

set "USERS=%~1"
set "DURATION=%~2"
if "%DURATION%"=="" set "DURATION=60"
set /a RAMPUP=DURATION/4
if /i "%~3"=="tang-dan" set /a RAMPUP=DURATION*9/10
set "RUN=ket-qua-%USERS%user-%RANDOM%"
mkdir "%RUN%"
call "%JMETER%" -n -t load-test.jmx -q cau-hinh.properties -Jusers=%USERS% -Jrampup=%RAMPUP% -Jduration=%DURATION% -JoutDir=%RUN% -l "%RUN%\ket-qua.csv" -j "%RUN%\jmeter.log" -e -o "%RUN%\bao-cao"
if exist "%RUN%\bao-cao\index.html" start "" "%RUN%\bao-cao\index.html"
goto het

:theo_cau_hinh
set "RUN=ket-qua-%RANDOM%"
mkdir "%RUN%"
call "%JMETER%" -n -t load-test.jmx -q cau-hinh.properties -JoutDir=%RUN% -l "%RUN%\ket-qua.csv" -j "%RUN%\jmeter.log" -e -o "%RUN%\bao-cao"
if exist "%RUN%\bao-cao\index.html" start "" "%RUN%\bao-cao\index.html"
goto het

:kiem_tra
set "RUN=kiem-tra-%RANDOM%"
mkdir "%RUN%"
call "%JMETER%" -n -t load-test.jmx -q cau-hinh.properties -JkiemTra=true -Jusers=1 -Jrampup=1 -Jduration=600 -JnghiItNhat=0 -JnghiNhieuNhat=0 -JoutDir=%RUN% -l "%RUN%\ket-qua.csv" -j "%RUN%\jmeter.log"
echo.
if exist "%RUN%\kiem-tra.txt" type "%RUN%\kiem-tra.txt"
if exist "%RUN%\link-bo-qua.txt" echo Co link bi bo qua, xem "%RUN%\link-bo-qua.txt"
goto het

:thieu_jmeter
echo Khong thay %JMETER%
echo Hay giai nen apache-jmeter-5.6.3.zip vao cung thu muc voi file nay.
goto het

:thieu_link
echo # Dan link vao day, moi dong 1 link> links.txt
echo Chua co links.txt. Da tao file, hay dan link vao, luu lai roi chay lai.
notepad links.txt
goto het

:het
endlocal
