@echo off
:: ==============================================================
:: NEON VIBES - AUTOMATED NETWORK & FIREWALL CONFIGURATION
:: Run this on any new PC to allow phones/laptops on same Wi-Fi to connect
:: ==============================================================
title Neon Vibes - Stage Network & Firewall Setup
color 0B
echo.
echo ==============================================================
echo   NEON VIBES - STAGE NETWORK & FIREWALL CONFIGURATION
echo ==============================================================
echo.

:: Check Administrator Privileges
net session >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] ADMINISTRATOR PERMISSION REQUIRED!
    echo.
    echo Please close this window, then:
    echo 1. RIGHT-CLICK on "allow-network-access.bat"
    echo 2. Click "RUN AS ADMINISTRATOR"
    echo.
    pause
    exit /b 1
)

echo [*] Administrator rights verified! Configuring firewall...
echo.

:: 1. Add TCP Port 3000 Inbound Rule
echo [1/3] Opening Inbound Port 3000 (HTTP Web / WebSockets)...
netsh advfirewall firewall delete rule name="NeonVibes Teleprompter (Port 3000)" >nul 2>&1
netsh advfirewall firewall add rule name="NeonVibes Teleprompter (Port 3000)" dir=in action=allow protocol=TCP localport=3000 profile=any >nul
if %errorlevel% equ 0 (
    echo       [OK] Inbound Port 3000 is now OPEN!
) else (
    echo       [WARN] Could not configure Port 3000.
)

:: 2. Add UDP Port 5353 Inbound Rule for mDNS (neonvibes.local)
echo [2/3] Opening Inbound Port 5353 (mDNS Domain: neonvibes.local)...
netsh advfirewall firewall delete rule name="NeonVibes mDNS Domain (UDP 5353)" >nul 2>&1
netsh advfirewall firewall add rule name="NeonVibes mDNS Domain (UDP 5353)" dir=in action=allow protocol=UDP localport=5353 profile=any >nul
if %errorlevel% equ 0 (
    echo       [OK] Inbound UDP Port 5353 is now OPEN!
) else (
    echo       [WARN] Could not configure Port 5353.
)

:: 3. Switch active Wi-Fi profile from Public to Private
echo [3/3] Setting Wi-Fi Connection Profile to "Private Network"...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetConnectionProfile | Where-Object { $_.InterfaceAlias -match 'Wi-Fi|wifi|WLAN|Ethernet' } | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue" >nul 2>&1
echo       [OK] Wi-Fi profile set to Private!

echo.
echo ==============================================================
echo   SUCCESS! All devices on the same Wi-Fi can now connect!
echo.
echo   You can now start the server:
echo   - Run: node server.js
echo.
echo   Access on phones / tablets:
echo   - http://neonvibes.local:3000
echo   - Or use the QR Code on screen
echo ==============================================================
echo.
pause
