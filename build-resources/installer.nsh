!macro customInstall
  ; Create app data directory
  CreateDirectory "$APPDATA\Omniclaw"
  
  ; Create log directory
  CreateDirectory "$APPDATA\Omniclaw\logs"
  
  ; Write installation path to registry for updates
  WriteRegStr HKCU "Software\Omniclaw" "InstallPath" "$INSTDIR"
!macroend

!macro customUnInstall
  ; Remove app data on uninstall (optional - ask user)
  MessageBox MB_YESNO "Do you want to remove all application data?" IDNO SkipDataRemoval
  RMDir /r "$APPDATA\Omniclaw"
  SkipDataRemoval:
  
  ; Clean up registry
  DeleteRegKey HKCU "Software\Omniclaw"
!macroend

!macro customInit
  ; Check if app is already running
  FindWindow $0 "Omniclaw"
  StrCmp $0 0 continueInstall
  MessageBox MB_OK "Omniclaw is currently running. Please close it before continuing."
  Abort
  continueInstall:
!macroend
