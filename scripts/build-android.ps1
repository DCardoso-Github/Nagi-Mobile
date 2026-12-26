param([string]$Sdk = "$PSScriptRoot\..\.tools\android", [string]$SigningDirectory = $env:NAGI_SIGNING_DIR)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  $Sdk = (Resolve-Path -LiteralPath $Sdk).Path
  $env:JAVA_HOME = "$Sdk\jdk"
  $env:Path = "$env:JAVA_HOME\bin;$env:Path"
  $env:GRADLE_USER_HOME = "$Sdk\gradle-cache"
  $env:ANDROID_USER_HOME = "$Sdk\android-user"
  $env:ANDROID_HOME = $Sdk
  $env:ANDROID_SDK_ROOT = $Sdk
  $gradle = "$Sdk\gradle-8.11.1\bin\gradle.bat"
  if (!(Test-Path -LiteralPath $gradle)) {
    $zip = "$Sdk\gradle-8.11.1-bin.zip"
    Invoke-WebRequest -UseBasicParsing -Uri 'https://services.gradle.org/distributions/gradle-8.11.1-bin.zip' -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip).Hash -ne 'f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6') {
      throw 'O arquivo do Gradle não passou na verificação.'
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $Sdk -Force
  }
  # Accept the original portable SDK layout and the standard one.
  if (!(Test-Path "$Sdk\platforms\android-35\android.jar")) {
    New-Item -ItemType Directory -Force "$Sdk\platforms" | Out-Null
    Copy-Item -LiteralPath "$Sdk\platform" -Destination "$Sdk\platforms\android-35" -Recurse
  }
  if (!(Test-Path "$Sdk\build-tools\35.0.0\aapt2.exe")) {
    New-Item -ItemType Directory -Force "$Sdk\build-tools" | Out-Null
    Copy-Item -LiteralPath "$Sdk\tools" -Destination "$Sdk\build-tools\35.0.0" -Recurse
  }
  $tools = "$Sdk\build-tools\35.0.0"
  $build = "$Sdk\build"
  $target = "$pwd\release\Nagi-Android-$((Get-Content -Raw package.json | ConvertFrom-Json).version).apk"
  function Invoke-AndroidBuildTool([string]$tool, [string[]]$params) {
    & $tool @params
    if ($LASTEXITCODE -ne 0){ throw "Falha em $tool" }
  }
  New-Item -ItemType Directory -Force $build, "$build\assets","$pwd\release" | Out-Null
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
  # Keep the new release independent of previously opened DEX files on Windows.
  $output = Join-Path "$pwd\build" ([IO.Path]::GetFileNameWithoutExtension($target))
  Invoke-AndroidBuildTool $gradle @('--console=plain',"-PnagiAssets=$build\assets","-PnagiOutput=$output",'testReleaseUnitTest','assembleRelease')
  $unsigned = "$output\outputs\apk\release\NagiMobile-release-unsigned.apk"
  if (!(Test-Path -LiteralPath $unsigned)) {throw 'O APK de distribuição não foi gerado.'}
  if (!$SigningDirectory) { $SigningDirectory=$Sdk }
  New-Item -ItemType Directory -Force -Path $SigningDirectory | Out-Null
  $key=Join-Path $SigningDirectory 'nagi.keystore'
  $secret=Join-Path $SigningDirectory 'signing.txt'
  if ((Test-Path -LiteralPath $key) -ne (Test-Path -LiteralPath $secret)) { throw 'Assinatura incompleta. Restaure os dois arquivos.' }
  if(!(Test-Path -LiteralPath $key)) {
    if ($SigningDirectory -ne $Sdk) { throw 'Assinatura de distribuição ausente. Confira NAGI_SIGNING_DIR.' }
    $env:NAGI_SIGN_PASS = [Guid]::NewGuid().ToString("N")
    Set-Content -NoNewline -LiteralPath $secret -Encoding ascii -Value $env:NAGI_SIGN_PASS
    Invoke-AndroidBuildTool keytool.exe @('-genkeypair','-keystore',$key,'-alias','nagi','-keyalg','RSA','-keysize','3072','-validity','12000','-storepass:env','NAGI_SIGN_PASS','-dname','CN=Nagi Local')
  }else{
    $env:NAGI_SIGN_PASS=Get-Content -Raw -LiteralPath $secret
  }
  Invoke-AndroidBuildTool java.exe @('-jar',"$tools\lib\apksigner.jar",'sign','--ks',$key,'--ks-pass','env:NAGI_SIGN_PASS','--out',$target,$unsigned)
  Invoke-AndroidBuildTool java.exe @('-jar',"$tools\lib\apksigner.jar",'verify','--verbose',$target)
  Invoke-AndroidBuildTool "$tools\zipalign.exe" @('-c','4',$target)
  if ($SigningDirectory -ne $Sdk) {
    $cert = & java.exe -jar "$tools\lib\apksigner.jar" verify --print-certs $target
    if ($LASTEXITCODE -ne 0 -or !($cert -match 'SHA-1 digest: 7aeb1139277eef71ad1493968698b72a1a733324$')) {
      throw 'A assinatura de distribuição difere da registrada para o Google Drive.'
    }
  }
  $hash = [System.Security.Cryptography.SHA256]::Create()
  try {
    [BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes($target))).Replace('-', '') | Set-Content -Encoding ascii -LiteralPath "$target.sha256"
  } finally { $hash.Dispose() }
  Get-Item -LiteralPath $target |Select-Object Name,Length
}finally{
  Remove-Item -LiteralPath Env:NAGI_SIGN_PASS -ErrorAction SilentlyContinue
  Pop-Location
}
