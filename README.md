<img align="right" src="android/res/drawable/nagi.png" width="72" alt="">

# Nagi Mobile

Revisão espaçada, leitura e criação de cartões de japonês no celular e no tablet. Android 8 ou superior com WebView atualizado.

**[Baixar APK assinado 0.22.0](https://github.com/DCardoso-Github/Nagi-Mobile/releases/download/v0.22.0/Nagi-Mobile-0.22.0.apk)** · [Desktop](https://github.com/DCardoso-Github/Nagi-Desktop) · [Extensão do Edge](https://github.com/DCardoso-Github/Nagi-Web)

<p><img src="docs/decks.png" alt="Baralhos no Android" width="29%"> <img src="docs/review.png" alt="Revisão" width="29%"> <img src="docs/reader.png" alt="Leitura" width="29%"></p>

## Instalar e parear

1. Baixe o APK pelo celular, abra o arquivo e autorize a instalação por esse aplicativo se o Android solicitar. O [release](https://github.com/DCardoso-Github/Nagi-Mobile/releases/tag/v0.22.0) inclui o SHA-256.
2. Conecte o dispositivo e o PC à mesma rede local. No Desktop, abra **Revisar → Transferir dados** e selecione os baralhos, as obras e os recursos desejados.
3. Use **Enviar ao Android**. Em **Transferir** no celular, informe o endereço com porta e o código exibidos no computador. Mantenha o computador ligado até terminar.
4. Revise e crie cartões offline. Para devolver alterações, escolha **Receber do Android** no PC e use o novo código no celular. Envie as alterações antes de substituir a coleção local.

A transferência é iniciada pelo usuário, com TLS e código temporário de uso único. Cada dispositivo precisa de espaço para os arquivos recebidos. OCR, transcrição e alinhamento ficam no Desktop. Os formatos de vídeo e áudio disponíveis dependem do Android e do WebView.

## Compilar no Windows

Execute `npm ci`. O script `scripts/build-android.ps1` recebe `-Sdk` com o caminho de uma pasta que contém o JDK em `jdk`, o android.jar da API 35 em `platform` e o conteúdo do Android Build Tools em `tools`. Por padrão usa `.tools/android`. Execute `npm run build` e consulte `release`. Guarde a chave local para assinar suas próximas versões. Uma compilação com outra chave não atualiza o APK publicado.

O código da interface fica em `android/app.js` e a ponte nativa em `android/src`. Use `npm test` com o Edge instalado para os testes da interface. O empacotamento usa [fflate](THIRD_PARTY/fflate.txt).
