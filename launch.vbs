' Comparo launcher: starts the local save helper (hidden) and opens the app window.
' If the helper is already running, the second copy just exits.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)

node = "C:\nvm4w\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
sh.Run """" & node & """ """ & dir & "\server.js""", 0, False
WScript.Sleep 700

edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
If Not fso.FileExists(edge) Then edge = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
sh.Run """" & edge & """ --app=http://127.0.0.1:5179/", 1, False
