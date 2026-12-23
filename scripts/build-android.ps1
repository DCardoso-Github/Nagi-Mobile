param([string]$Sdk = "$PSScriptRoot\..\.tools\android", [string]$SigningDirectory = $env:NAGI_SIGNING_DIR)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  $Sdk = (Resolve-Path -LiteralPath $Sdk).Path
  $env:JAVA_HOME = "$Sdk\jdk"
  $env:Path = "$env:JAVA_HOME\bin;$env:Path"
  $jar = "$Sdk\platform\android.jar"
  $tools = "$Sdk\tools"
  $build = "$Sdk\build"
  $target = "$pwd\release\Nagi-Android-$((Get-Content -Raw package.json | ConvertFrom-Json).version).apk"
  function Invoke-AndroidBuildTool([string]$tool, [string[]]$params) {
    & $tool @params
    if ($LASTEXITCODE -ne 0){ throw "Falha em $tool" }
  }
  New-Item -ItemType Directory -Force $build, "$build\classes","$build\assets","$pwd\release" | Out-Null
  $msClient = if ($env:NAGI_MICROSOFT_CLIENT_ID) { [guid]$env:NAGI_MICROSOFT_CLIENT_ID } else { [guid]'8fa9e84d-fb14-4919-b1eb-f9922402c357' }
  [IO.File]::WriteAllText("$build\assets\microsoft.txt", $msClient.ToString())
  Copy-Item -LiteralPath android/dictionaries.json -Destination "$build\assets\dictionaries.json" -Force
  Copy-Item -Path android/assets/* -Destination "$build\assets" -Force
  Copy-Item -LiteralPath android/res/drawable/nagi.png -Destination "$build\assets\logo.png" -Force
  foreach($font in 'inter','manrope'){
    Copy-Item -LiteralPath "node_modules/@fontsource-variable/$font/files/$font-latin-wght-normal.woff2" -Destination "$build\assets\$font.woff2" -Force
  }
  Get-Content -Encoding UTF8 THIRD_PARTY/*.txt | Set-Content -LiteralPath "$build\assets\notices.txt" -Encoding UTF8
  Invoke-AndroidBuildTool '.\node_modules\.bin\esbuild.cmd' @('android/app.js','--bundle','--platform=browser','--target=chrome87','--loader:.txt=text','--minify',"--outfile=$build\assets\app.js")
  Invoke-AndroidBuildTool "$tools\aapt2.exe" @('compile','--dir','android/res','-o',"$build\res.zip")
  Invoke-AndroidBuildTool "$tools\aapt2.exe" @('link','-o',"$build\base.apk",'-I',$jar,'--manifest','android/AndroidManifest.xml','-A',"$build\assets","$build\res.zip")
  Invoke-AndroidBuildTool javac.exe @('-encoding','UTF-8','--release','8','-classpath',$jar,'-d',"$build\classes",'android/src/Pairing.java','android/src/WorkTransfer.java','android/src/Main.java','android/src/Drive.java','android/src/DriveAssets.java','android/src/AudioClip.java','android/src/Updates.java','android/src/UpdateResult.java','android/src/Cloud.java','android/src/Files.java','android/src/SeriesTitle.java','android/src/Lexicon.java','android/src/Speech.java')
  Invoke-AndroidBuildTool jar.exe @('cf',"$build\classes.jar",'-C',"$build\classes",'.')
  Invoke-AndroidBuildTool java.exe @('-cp',"$tools\lib\d8.jar",'com.android.tools.r8.D8','--release','--min-api','26','--lib',$jar,'--output',$build,"$build\classes.jar")
  Invoke-AndroidBuildTool jar.exe @('uf',"$build\base.apk",'-C',$build,'classes.dex')
  Invoke-AndroidBuildTool "$tools\zipalign.exe" @('-f','4',"$build\base.apk","$build\aligned.apk")
  if (!$SigningDirectory) { $SigningDirectory=$Sdk }
  New-Item -ItemType Directory -Force -Path $SigningDirectory | Out-Null
  $key=Join-Path $SigningDirectory 'nagi.keystore'
  $secret=Join-Path $SigningDirectory 'signing.txt'
  if ((Test-Path -LiteralPath $key) -ne (Test-Path -LiteralPath $secret)) { throw 'Assinatura incompleta. Restaure os dois arquivos.' }
  if(!(Test-Path -LiteralPath $key)) {
    $env:NAGI_SIGN_PASS = [Guid]::NewGuid().ToString("N")
    Set-Content -NoNewline -LiteralPath $secret -Encoding ascii -Value $env:NAGI_SIGN_PASS
    Invoke-AndroidBuildTool keytool.exe @('-genkeypair','-keystore',$key,'-alias','nagi','-keyalg','RSA','-keysize','3072','-validity','12000','-storepass:env','NAGI_SIGN_PASS','-dname','CN=Nagi Local')
  }else{
    $env:NAGI_SIGN_PASS=Get-Content -Raw -LiteralPath $secret
  }
  Invoke-AndroidBuildTool java.exe @('-jar',"$tools\lib\apksigner.jar",'sign','--ks',$key,'--ks-pass','env:NAGI_SIGN_PASS','--out',$target,"$build\aligned.apk")
  Invoke-AndroidBuildTool java.exe @('-jar',"$tools\lib\apksigner.jar",'verify','--verbose',$target)
  Invoke-AndroidBuildTool "$tools\zipalign.exe" @('-c','4',$target)
  (Get-FileHash -LiteralPath $target).Hash|Set-Content -Encoding ascii -LiteralPath "$target.sha256"
  Get-Item -LiteralPath $target |Select-Object Name,Length
}finally{
  Remove-Item -LiteralPath Env:NAGI_SIGN_PASS -ErrorAction SilentlyContinue
  Pop-Location
}
