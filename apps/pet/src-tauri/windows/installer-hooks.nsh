; Keep definitions during an in-place upgrade. A full uninstall removes only our entries.
!macro NSIS_HOOK_PREUNINSTALL
  ClearErrors
  ${GetOptions} $CMDLINE "/UPDATE" $R0
  ${If} ${Errors}
    IfFileExists "$INSTDIR\code-musume-hook.exe" 0 cleanup_done
    nsExec::ExecToLog '"$INSTDIR\code-musume-hook.exe" cleanup-installs --runtime release'
    Pop $R0
    ${If} $R0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "Hook cleanup failed. Please remove the connections in Code Musume settings before uninstalling." /SD IDOK
      Abort
    ${EndIf}
    cleanup_done:
    ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CodeMusume"
    ${If} $R0 == '$\"$INSTDIR\${MAINBINARYNAME}.exe$\"'
    ${OrIf} $R0 == "$INSTDIR\${MAINBINARYNAME}.exe"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CodeMusume"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ClearErrors
    ${GetOptions} $CMDLINE "/MUSUME_PURGE" $R0
    ${IfNot} ${Errors}
      ReadRegStr $R0 HKCU "${MANUPRODUCTKEY}" ""
      ${If} $R0 == "$INSTDIR"
        DeleteRegValue HKCU "${MANUPRODUCTKEY}" ""
        DeleteRegValue HKCU "${MANUPRODUCTKEY}" "Installer Language"
        DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
        DeleteRegKey /ifempty HKCU "${MANUKEY}"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
