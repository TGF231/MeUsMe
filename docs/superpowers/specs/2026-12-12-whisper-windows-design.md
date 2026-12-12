# Microfone com Whisper no app Windows — design

Decidido em 2026-12-12. Base: o projeto MegSpeachTT (repo privado TGF231/MegSpeachTT, antes "transcritor-whisper"),
descrito pela sessão MegSpeachTT.

## Por quê

O microfone da captura deve transformar a fala em tarefa na hora, em qualquer aparelho (já feito no lado web: o texto
falado vai direto para `organizar`, e fala de 10 s ou mais passa por `dividirFala`). No app Windows não há de onde
tirar o texto: o WebView2 não tem Web Speech API, e o reconhecimento de voz do Windows (Windows.Media.SpeechRecognition,
tentado na branch `voz-windows`) não funciona em português no Windows 10.

## Decisões

- **Motor:** whisper.cpp, o `whisper-server.exe` oficial (build x64, CPU), como no MegSpeachTT.
- **Modelo:** `ggml-small.bin` cheio (f16, ~465 MB), de Hugging Face `ggerganov/whisper.cpp`. Escolha do usuário.
- **Só Windows nesta etapa.** Android e iPhone continuam com o ditado do sistema (entende português) e o mesmo caminho
  direto para o motor. Whisper no celular (whisper.cpp por JNI no Android, WASM no iPhone) fica para depois, se o
  ditado do sistema errar muito.

## Como funciona

1. **Download opcional, decidido pelo usuário:** nada é baixado sozinho. Em Ajustes → Voz há "Baixar modelo de voz
   (465 MB)", com progresso, cancelar e "Remover" depois de baixado (libera o espaço). O app baixa o servidor (zip da
   release do whisper.cpp, versão fixa, conferido por SHA-256) e o modelo para a pasta de dados do app. Depois disso
   funciona sem internet.
   - Sem o modelo, o microfone no Windows continua aparecendo; tocar nele explica que o ditado no computador precisa
     do modelo de voz e leva a Ajustes → Voz (não baixa nada sem o usuário confirmar ali).
   - Alternativa equivalente para o servidor (poucos MB): vir no instalador pela release do GitHub Actions; o modelo
     continua opcional.
2. **Servidor:** o lado Rust sobe `whisper-server.exe -m ggml-small.bin -l pt -t min(8, núcleos) -nt --host 127.0.0.1
   --port <livre>` como processo filho, uma vez, e o mantém vivo enquanto o app roda (modelo carregado entre ditados).
   Pronto quando qualquer `GET /` responde. Fecha junto com o app.
3. **Gravação:** no webview, `getUserMedia` + `AudioContext`, reamostrado para 16 kHz mono PCM s16. Toque começa;
   para sozinho depois de ~1,2 s de silêncio que segue a fala, ou com outro toque. Mostra "Ouvindo…" (já existe).
4. **Filtros (do MegSpeachTT):** menos de 0,4 s de fala ou pico abaixo do limiar = descarta, com aviso.
5. **Transcrição:** WAV em memória → comando Tauri → `POST /inference` (multipart: `file`, `response_format=json`,
   `temperature=0.0`) feito pelo Rust (evita CORS do webview). Resposta `{"text": …}`.
6. **Limpeza:** tira `[…]`, `(…)`, `*…*` (marcas de não-fala) e junta espaços.
7. **Saída:** o texto segue o caminho que já existe: `organizar` (ou `guardarVarios` com `dividirFala` se a fala durou
   10 s ou mais), aviso com o texto entendido, Trocar e Desfazer.

## Código que já existe e muda

- Branch `voz-windows`: manter a mudança do lado web (microfone sempre guarda direto; `BotaoVoz` sem a instrução de
  Win+H). Trocar `src-tauri/src/voz.rs` (reconhecimento do Windows) pelo cliente do whisper-server, e tirar as
  features `Globalization`/`Media_SpeechRecognition` do `Cargo.toml`.
- `src/nativo/voz.ts`: no desktop, `ditar()` grava, monta o WAV e chama o comando Tauri; mensagens de erro para
  download falhou, sem microfone, servidor não subiu.

## Restrições

- Texto em português, sem termos médicos; nada de cor ou medida à mão.
- Download conferido por SHA-256; nada executado sem conferir.
- Testes em node para o que é puro: limpeza do texto, montagem do WAV, filtro de duração/pico.
- O teste com microfone de verdade fica com o usuário.

## Deixado para o construtor

- Versão exata do whisper.cpp e os hashes (a release v1.9.6 consultada não listou assets; conferir a mais recente que
  tenha `whisper-bin-x64.zip`).
- Download no primeiro uso pelo app vs. empacotar o servidor no instalador pela CI.
