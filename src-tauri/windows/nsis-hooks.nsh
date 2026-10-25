; Auralis NSIS hooks.
;
; The uninstaller calls the installed app's cleanup mode before removing any
; program files. The helper stops the app first (if it is running), deletes
; app-owned caches/settings/WebView2 data, and leaves exactly one metadata file.

!macro NSIS_HOOK_PREUNINSTALL
  ; Do not erase user data while an updater is replacing files.
  ${If} $UpdateMode != 1
    nsExec::ExecToLog 'taskkill /F /T /IM "${MAINBINARYNAME}.exe"'
    Pop $0
    Sleep 350
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --uninstall-cleanup'
  ${EndIf}
!macroend
