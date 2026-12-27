!ifndef BUILD_UNINSTALLER
Var chezProcess
Var chezDesktop
Var chezUI
Var chezOriginalDir

!macro preInit
  ; NSIS parses a final /D=... including spaces. The multi-user page then
  ; reads the argument again via StdUtils, which cuts it at the first space.
  StrCpy $chezOriginalDir $INSTDIR
!macroend

; Only the interactive installer uses WPF. /S, --updated and uninstall use
; electron-builder's own install and shortcut logic without an extra window.
!macro customInit
  ${If} $chezOriginalDir != ""
    ${StdUtils.GetParameter} $0 "D" ""
    ${If} $0 != ""
      StrLen $1 $0
      StrCpy $2 $chezOriginalDir $1
      ${If} $2 == $0
        StrCpy $INSTDIR $chezOriginalDir
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ${StdUtils.TestParameter} $chezDesktop "no-desktop-shortcut"
  !undef isNoDesktopShortcut
  !define isNoDesktopShortcut '$chezDesktop == "true"'

  ${If} ${isUpdated}
    SetSilent silent
  ${EndIf}
  ${IfNot} ${Silent}
    StrCpy $2 "user"
    ${If} ${UAC_IsInnerInstance}
    ${OrIf} ${isForAllUsers}
    ${OrIf} $installMode == "all"
      ${IfNot} ${UAC_IsAdmin}
        !insertmacro UAC_RunElevated
        Quit
      ${EndIf}
      !insertmacro setInstallModePerAllUsers
      StrCpy $2 "all"
    ${ElseIf} ${isForCurrentUser}
      StrCpy $2 "locked"
    ${EndIf}

    InitPluginsDir
    File /oname=$PLUGINSDIR\Chinazes.Setup.exe "${BUILD_RESOURCES_DIR}\chez\Chinazes.Setup.exe"
    chezRetryAdmin:
    FileOpen $0 "$PLUGINSDIR\initial.txt" w
    FileWriteUTF16LE $0 "$INSTDIR"
    FileClose $0
    System::Call 'kernel32::GetCurrentProcessId() i.r1'
    ${StdUtils.ExecShellWaitEx} $0 $chezProcess "$PLUGINSDIR\Chinazes.Setup.exe" "open" '$1 ${VERSION} $2 $chezDesktop "${APP_FILENAME}" "${APP_EXECUTABLE_FILENAME}" ${APP_64_UNPACKED_SIZE}'
    ; If the runtime is unavailable keep the built-in NSIS wizard.
    ${If} $0 == "ok"
      ; StdUtils formats its token as hProc:XXXXXXXX. Kernel32 needs the
      ; numeric HANDLE, while WaitForProcEx must receive the original token.
      StrCpy $3 $chezProcess "" 6
      StrCpy $3 "0x$3"
      ${Do}
        System::Call 'kernel32::WaitForSingleObject(p r3, i 100) i.r0'
        ${If} $0 == -1
          Abort
        ${ElseIf} $0 == 0
          ${StdUtils.WaitForProcEx} $0 $chezProcess
          ${If} $0 == 20
            ; Never pass a user-selected folder to the elevated instance.
            ${If} ${UAC_IsAdmin}
              !insertmacro setInstallModePerAllUsers
              StrCpy $2 "all"
              Goto chezRetryAdmin
            ${EndIf}
            !insertmacro UAC_RunElevated
            Quit
          ${ElseIf} $0 == 1
            SetErrorLevel 1
            Quit
          ${EndIf}
          ${ExitDo}
        ${EndIf}
        ${If} ${FileExists} "$PLUGINSDIR\choice.ini"
          ReadINIStr $0 "$PLUGINSDIR\choice.ini" "Setup" "Path"
          ReadINIStr $1 "$PLUGINSDIR\choice.ini" "Setup" "Desktop"
          ${If} $0 == ""
          ${OrIf} $1 == ""
            Abort
          ${EndIf}
          StrCpy $INSTDIR $0
          ${If} $1 == "no"
            StrCpy $chezDesktop "true"
          ${Else}
            StrCpy $chezDesktop "false"
          ${EndIf}
          StrCpy $chezUI "active"
          SetSilent silent
          ${ExitDo}
        ${EndIf}
      ${Loop}
    ${EndIf}
  ${EndIf}
!macroend

!macro customInstall
  ${If} $chezUI == "active"
    ClearErrors
    FileOpen $0 "$PLUGINSDIR\complete" w
    ${If} ${Errors}
      Abort
    ${EndIf}
    FileClose $0
    ${StdUtils.WaitForProcEx} $0 $chezProcess
    ${If} $0 == 21
    ${AndIfNot} ${isForceRun}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    ${EndIf}
  ${EndIf}
!macroend
!endif
