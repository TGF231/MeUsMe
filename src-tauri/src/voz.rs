//! Ditado no app Windows com Whisper (docs/superpowers/specs/2026-12-12-whisper-windows-design.md). O WebView2 não tem
//! Web Speech API: o app grava, monta um WAV 16 kHz mono e manda para o whisper-server.exe (whisper.cpp) rodando em
//! 127.0.0.1, com o modelo ggml-small. Servidor e modelo são um download opcional, que o usuário inicia em Ajustes → Voz;
//! os dois são conferidos por SHA-256 antes de qualquer uso. Erros voltam como código curto (src/nativo/voz.ts).

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const SERVIDOR_URL: &str = "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip";
const SERVIDOR_SHA256: &str = "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b";
const MODELO_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin";
const MODELO_SHA256: &str = "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const MODELO_BYTES: u64 = 487_601_967;
const MODELO: &str = "ggml-small.bin";
const SERVIDOR: &str = "whisper-server.exe";

/// Servidor em execução (processo e porta) e o pedido de cancelar o download.
#[derive(Default)]
pub struct Voz {
    servidor: Mutex<Option<(Child, u16)>>,
    cancelar: AtomicBool,
    baixando: AtomicBool,
}

impl Drop for Voz {
    fn drop(&mut self) {
        if let Some((mut filho, _)) = self.servidor.lock().ok().and_then(|mut s| s.take()) {
            let _ = filho.kill();
        }
    }
}

#[derive(Serialize)]
pub struct EstadoVoz {
    pronto: bool,
    baixando: bool,
    bytes: u64,
}

#[derive(Serialize, Clone)]
struct Progresso {
    feito: u64,
    total: u64,
}

/// Cliente HTTP com o TLS do Windows.
fn cliente() -> ureq::Agent {
    use ureq::tls::{TlsConfig, TlsProvider};
    ureq::Agent::config_builder()
        .tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).build())
        .build()
        .into()
}

fn pasta(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|_| "pasta")?.join("voz"))
}

fn pronto(p: &Path) -> bool {
    p.join(SERVIDOR).is_file() && p.join(MODELO).metadata().map(|m| m.len() == MODELO_BYTES).unwrap_or(false)
}

fn tamanho(p: &Path) -> u64 {
    fs::read_dir(p).map(|d| d.flatten().filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum()).unwrap_or(0)
}

#[tauri::command]
pub fn voz_estado(app: AppHandle, voz: tauri::State<Voz>) -> Result<EstadoVoz, String> {
    let p = pasta(&app)?;
    Ok(EstadoVoz { pronto: pronto(&p), baixando: voz.baixando.load(Ordering::SeqCst), bytes: tamanho(&p) })
}

/// Baixa `url` para `destino` conferindo o SHA-256; avisa o progresso somando `base` ao que já foi baixado.
fn baixar(app: &AppHandle, voz: &Voz, url: &str, sha: &str, destino: &Path, base: u64, total: u64) -> Result<(), String> {
    let resposta = cliente().get(url).call().map_err(|_| "rede")?;
    let mut leitor = resposta.into_body().into_reader();
    let parcial = destino.with_extension("parcial");
    let mut arquivo = fs::File::create(&parcial).map_err(|_| "disco")?;
    let mut hash = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    let (mut feito, mut avisado) = (0u64, Instant::now());
    loop {
        if voz.cancelar.load(Ordering::SeqCst) {
            drop(arquivo);
            let _ = fs::remove_file(&parcial);
            return Err("cancelado".into());
        }
        let n = leitor.read(&mut buf).map_err(|_| "rede")?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
        arquivo.write_all(&buf[..n]).map_err(|_| "disco")?;
        feito += n as u64;
        if avisado.elapsed() > Duration::from_millis(250) {
            avisado = Instant::now();
            let _ = app.emit("voz-progresso", Progresso { feito: base + feito, total });
        }
    }
    drop(arquivo);
    let conferido = hash.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
    if conferido != sha {
        let _ = fs::remove_file(&parcial);
        return Err("conferencia".into());
    }
    fs::rename(&parcial, destino).map_err(|_| "disco")?;
    Ok(())
}

/// Tira do zip da release só o servidor e as DLLs, sem as pastas de dentro.
fn extrair_servidor(zip: &Path, p: &Path) -> Result<(), String> {
    let mut arquivo = zip::ZipArchive::new(fs::File::open(zip).map_err(|_| "disco")?).map_err(|_| "conferencia")?;
    for i in 0..arquivo.len() {
        let mut item = arquivo.by_index(i).map_err(|_| "conferencia")?;
        let nome = item.enclosed_name().and_then(|n| n.file_name().map(|f| f.to_string_lossy().to_string()));
        let Some(nome) = nome else { continue };
        if nome == SERVIDOR || nome.to_lowercase().ends_with(".dll") {
            let mut saida = fs::File::create(p.join(&nome)).map_err(|_| "disco")?;
            std::io::copy(&mut item, &mut saida).map_err(|_| "disco")?;
        }
    }
    if p.join(SERVIDOR).is_file() { Ok(()) } else { Err("conferencia".into()) }
}

/// Download opcional, iniciado pelo usuário em Ajustes → Voz: servidor (~9 MB) e modelo (~465 MB).
#[tauri::command]
pub async fn voz_baixar(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let voz = app.state::<Voz>();
        if voz.baixando.swap(true, Ordering::SeqCst) {
            return Err("baixando".to_string());
        }
        voz.cancelar.store(false, Ordering::SeqCst);
        let resultado = (|| {
            let p = pasta(&app)?;
            fs::create_dir_all(&p).map_err(|_| "disco")?;
            let total = MODELO_BYTES + 9_168_428;
            if !p.join(SERVIDOR).is_file() {
                let zip = p.join("servidor.zip");
                baixar(&app, &voz, SERVIDOR_URL, SERVIDOR_SHA256, &zip, 0, total)?;
                extrair_servidor(&zip, &p)?;
                let _ = fs::remove_file(&zip);
            }
            if !pronto(&p) {
                baixar(&app, &voz, MODELO_URL, MODELO_SHA256, &p.join(MODELO), 9_168_428, total)?;
            }
            let _ = app.emit("voz-progresso", Progresso { feito: total, total });
            Ok(())
        })();
        voz.baixando.store(false, Ordering::SeqCst);
        resultado
    })
    .await
    .map_err(|_| "falhou".to_string())?
}

#[tauri::command]
pub fn voz_cancelar(voz: tauri::State<Voz>) {
    voz.cancelar.store(true, Ordering::SeqCst);
}

/// Apaga servidor e modelo (libera o espaço); o microfone volta a pedir o download.
#[tauri::command]
pub fn voz_remover(app: AppHandle, voz: tauri::State<Voz>) -> Result<(), String> {
    if let Some((mut filho, _)) = voz.servidor.lock().map_err(|_| "falhou")?.take() {
        let _ = filho.kill();
        let _ = filho.wait();
    }
    let p = pasta(&app)?;
    if p.exists() {
        fs::remove_dir_all(&p).map_err(|_| "disco")?;
    }
    Ok(())
}

fn porta_livre() -> Result<u16, String> {
    Ok(TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map_err(|_| "servidor")?.port())
}

/// Sobe o servidor uma vez e o mantém vivo (modelo carregado entre ditados); devolve a porta.
fn garantir_servidor(app: &AppHandle, voz: &Voz) -> Result<u16, String> {
    let mut atual = voz.servidor.lock().map_err(|_| "falhou")?;
    if let Some((filho, porta)) = atual.as_mut() {
        if filho.try_wait().ok().flatten().is_none() {
            return Ok(*porta);
        }
    }
    let p = pasta(app)?;
    if !pronto(&p) {
        return Err("sem-modelo".into());
    }
    let porta = porta_livre()?;
    let threads = std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4);
    let mut comando = Command::new(p.join(SERVIDOR));
    comando
        .current_dir(&p)
        .args(["-m", MODELO, "-l", "pt", "-t", &threads.to_string(), "-nt", "--host", "127.0.0.1", "--port", &porta.to_string()]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Sem janela de console piscando.
        comando.creation_flags(0x0800_0000);
    }
    let filho = comando.spawn().map_err(|_| "servidor")?;
    *atual = Some((filho, porta));
    // Pronto quando qualquer GET / responde (até um 404 conta); carregar o small leva alguns segundos.
    let limite = Instant::now() + Duration::from_secs(60);
    while Instant::now() < limite {
        match cliente().get(&format!("http://127.0.0.1:{porta}/")).call() {
            Ok(_) | Err(ureq::Error::StatusCode(_)) => return Ok(porta),
            Err(_) => std::thread::sleep(Duration::from_millis(250)),
        }
    }
    Err("servidor".into())
}

/// Transcreve um WAV (16 kHz, mono, s16) e devolve o texto cru; a limpeza fica no lado web.
#[tauri::command]
pub async fn ditar_wav(app: AppHandle, wav: Vec<u8>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let voz = app.state::<Voz>();
        let porta = garantir_servidor(&app, &voz)?;
        let limite = "----meusme-voz";
        let mut corpo = Vec::with_capacity(wav.len() + 512);
        for (nome, valor) in [("response_format", "json"), ("temperature", "0.0")] {
            corpo.extend(format!("--{limite}\r\nContent-Disposition: form-data; name=\"{nome}\"\r\n\r\n{valor}\r\n").as_bytes());
        }
        corpo.extend(
            format!("--{limite}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"fala.wav\"\r\nContent-Type: audio/wav\r\n\r\n")
                .as_bytes(),
        );
        corpo.extend(&wav);
        corpo.extend(format!("\r\n--{limite}--\r\n").as_bytes());
        let resposta = cliente().post(&format!("http://127.0.0.1:{porta}/inference"))
            .header("Content-Type", &format!("multipart/form-data; boundary={limite}"))
            .send(&corpo[..])
            .map_err(|_| "servidor")?;
        let json: serde_json::Value = resposta.into_body().read_json().map_err(|_| "servidor")?;
        Ok(json.get("text").and_then(|t| t.as_str()).unwrap_or_default().to_string())
    })
    .await
    .map_err(|_| "falhou".to_string())?
}
