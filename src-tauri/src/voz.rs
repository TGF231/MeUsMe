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
const SERVIDOR_BYTES: u64 = 9_168_428;
const MODELO_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin";
const MODELO_SHA256: &str = "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const MODELO_BYTES: u64 = 487_601_967;
const MODELO: &str = "ggml-small.bin";
const SERVIDOR: &str = "whisper-server.exe";
/// Gravado só depois que o servidor e as DLLs saíram inteiros do zip: sem ele, a extração é refeita.
const MARCA_SERVIDOR: &str = "servidor.ok";
/// Carregar o small leva alguns segundos; passou disso, o servidor não vai subir.
const ESPERA_SERVIDOR: Duration = Duration::from_secs(60);

struct Servidor {
    filho: Child,
    porta: u16,
}

/// Servidor em execução, o pedido de cancelar o download e o Job Object que derruba o servidor junto com o app.
#[derive(Default)]
pub struct Voz {
    servidor: Mutex<Option<Servidor>>,
    cancelar: AtomicBool,
    baixando: AtomicBool,
    #[cfg(windows)]
    trabalho: Mutex<Option<isize>>,
}

/// Encerra o servidor (saída do app e Remover).
fn parar_servidor(voz: &Voz) {
    if let Some(mut s) = voz.servidor.lock().ok().and_then(|mut s| s.take()) {
        let _ = s.filho.kill();
        let _ = s.filho.wait();
    }
}

/// Chamado no RunEvent::Exit (o estado gerenciado não é liberado na saída do Tauri).
pub fn encerrar(app: &AppHandle) {
    parar_servidor(&app.state::<Voz>());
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

/// Cliente HTTP com o TLS do Windows. Na internet, com limites de conexão e de resposta; para o servidor local,
/// sem proxy (um HTTP_PROXY da empresa não pode desviar 127.0.0.1) e com teto total.
fn cliente(local: Option<Duration>) -> ureq::Agent {
    use ureq::tls::{TlsConfig, TlsProvider};
    let base = ureq::Agent::config_builder().tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).build());
    match local {
        Some(teto) => base.proxy(None).timeout_global(Some(teto)).build().into(),
        None => base
            .timeout_connect(Some(Duration::from_secs(20)))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            .build()
            .into(),
    }
}

fn pasta(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|_| "pasta")?.join("voz"))
}

fn servidor_ok(p: &Path) -> bool {
    p.join(MARCA_SERVIDOR).is_file() && p.join(SERVIDOR).is_file()
}

fn pronto(p: &Path) -> bool {
    servidor_ok(p) && p.join(MODELO).metadata().map(|m| m.len() == MODELO_BYTES).unwrap_or(false)
}

fn tamanho(p: &Path) -> u64 {
    fs::read_dir(p).map(|d| d.flatten().filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum()).unwrap_or(0)
}

#[tauri::command(async)]
pub fn voz_estado(app: AppHandle, voz: tauri::State<Voz>) -> Result<EstadoVoz, String> {
    let p = pasta(&app)?;
    Ok(EstadoVoz { pronto: pronto(&p), baixando: voz.baixando.load(Ordering::SeqCst), bytes: tamanho(&p) })
}

/// Apaga o arquivo parcial em qualquer saída que não seja o sucesso (erro de rede, disco, cancelar, conferência).
struct Parcial(PathBuf, bool);
impl Drop for Parcial {
    fn drop(&mut self) {
        if !self.1 {
            let _ = fs::remove_file(&self.0);
        }
    }
}

/// Baixa `url` para `destino` conferindo o SHA-256; avisa o progresso somando `base` ao que já foi baixado.
fn baixar(app: &AppHandle, voz: &Voz, url: &str, sha: &str, destino: &Path, base: u64, total: u64) -> Result<(), String> {
    let mut parcial = Parcial(destino.with_extension("parcial"), false);
    let resposta = cliente(None).get(url).call().map_err(|_| "rede")?;
    let mut leitor = resposta.into_body().into_reader();
    let mut arquivo = fs::File::create(&parcial.0).map_err(|_| "disco")?;
    let mut hash = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    let (mut feito, mut avisado) = (0u64, Instant::now());
    loop {
        if voz.cancelar.load(Ordering::SeqCst) {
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
        return Err("conferencia".into());
    }
    fs::rename(&parcial.0, destino).map_err(|_| "disco")?;
    parcial.1 = true;
    Ok(())
}

/// Tira do zip da release só o servidor e as DLLs, sem as pastas de dentro; a marca só é gravada no fim.
fn extrair_servidor(zip: &Path, p: &Path) -> Result<(), String> {
    let _ = fs::remove_file(p.join(MARCA_SERVIDOR));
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
    if !p.join(SERVIDOR).is_file() {
        return Err("conferencia".into());
    }
    fs::write(p.join(MARCA_SERVIDOR), SERVIDOR_SHA256).map_err(|_| "disco")?;
    Ok(())
}

/// Download opcional, iniciado pelo usuário em Ajustes → Voz: servidor (~9 MB) e modelo (~465 MB). Avisa o fim por
/// "voz-fim" (deu certo ou não), para qualquer tela aberta se atualizar.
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
            let total = MODELO_BYTES + SERVIDOR_BYTES;
            if !servidor_ok(&p) {
                let zip = p.join("servidor.zip");
                baixar(&app, &voz, SERVIDOR_URL, SERVIDOR_SHA256, &zip, 0, total)?;
                let extraido = extrair_servidor(&zip, &p);
                let _ = fs::remove_file(&zip);
                extraido?;
            }
            if !pronto(&p) {
                baixar(&app, &voz, MODELO_URL, MODELO_SHA256, &p.join(MODELO), SERVIDOR_BYTES, total)?;
            }
            Ok(())
        })();
        voz.baixando.store(false, Ordering::SeqCst);
        let _ = app.emit("voz-fim", ());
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
#[tauri::command(async)]
pub fn voz_remover(app: AppHandle, voz: tauri::State<Voz>) -> Result<(), String> {
    if voz.baixando.load(Ordering::SeqCst) {
        return Err("baixando".into());
    }
    parar_servidor(&voz);
    let p = pasta(&app)?;
    if p.exists() {
        fs::remove_dir_all(&p).map_err(|_| "disco")?;
    }
    Ok(())
}

fn porta_livre() -> Result<u16, String> {
    Ok(TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map_err(|_| "servidor")?.port())
}

/// Põe o servidor num Job Object que mata os processos quando o app termina, até numa queda.
#[cfg(windows)]
fn amarrar_ao_app(voz: &Voz, filho: &Child) {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    let Ok(mut trabalho) = voz.trabalho.lock() else { return };
    if trabalho.is_none() {
        // SAFETY: chamadas Win32 com estruturas locais; o handle do job fica aberto até o processo do app sair.
        unsafe {
            let Ok(job) = CreateJobObjectW(None, None) else { return };
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let _ = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const std::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            *trabalho = Some(job.0 as isize);
        }
    }
    if let Some(job) = *trabalho {
        // SAFETY: o handle do filho é válido enquanto `filho` existe.
        unsafe {
            let _ = AssignProcessToJobObject(HANDLE(job as *mut _), HANDLE(filho.as_raw_handle()));
        }
    }
}

/// Sobe o servidor (se ainda não está no ar) e espera ficar pronto. O cadeado só guarda o processo: a espera roda
/// fora dele, para Remover e o estado não travarem enquanto o modelo carrega.
fn garantir_servidor(app: &AppHandle, voz: &Voz) -> Result<u16, String> {
    let porta = {
        let mut atual = voz.servidor.lock().map_err(|_| "falhou")?;
        let vivo = atual.as_mut().map(|s| s.filho.try_wait().ok().flatten().is_none()).unwrap_or(false);
        if vivo {
            atual.as_ref().map(|s| s.porta).unwrap_or_default()
        } else {
            let p = pasta(app)?;
            if !pronto(&p) {
                return Err("sem-modelo".into());
            }
            let porta = porta_livre()?;
            let threads = std::thread::available_parallelism().map(|n| n.get().min(8)).unwrap_or(4);
            let mut comando = Command::new(p.join(SERVIDOR));
            comando.current_dir(&p).args([
                "-m", MODELO, "-l", "pt", "-t", &threads.to_string(), "-nt", "--host", "127.0.0.1", "--port", &porta.to_string(),
            ]);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                // Sem janela de console piscando.
                comando.creation_flags(0x0800_0000);
            }
            let filho = comando.spawn().map_err(|_| "servidor")?;
            #[cfg(windows)]
            amarrar_ao_app(voz, &filho);
            *atual = Some(Servidor { filho, porta });
            porta
        }
    };
    // Pronto quando qualquer GET / responde (até um 404 conta). Se o processo morrer no caminho, falha na hora.
    let limite = Instant::now() + ESPERA_SERVIDOR;
    let sonda = cliente(Some(Duration::from_secs(1)));
    while Instant::now() < limite {
        match sonda.get(&format!("http://127.0.0.1:{porta}/")).call() {
            Ok(_) | Err(ureq::Error::StatusCode(_)) => return Ok(porta),
            Err(_) => {}
        }
        let morreu = voz
            .servidor
            .lock()
            .map(|mut s| s.as_mut().map(|s| s.filho.try_wait().ok().flatten().is_some()).unwrap_or(true))
            .unwrap_or(true);
        if morreu {
            parar_servidor(voz);
            return Err("servidor".into());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    parar_servidor(voz);
    Err("servidor".into())
}

/// Começa a carregar o modelo enquanto a pessoa ainda fala (o primeiro ditado não espera o servidor depois).
#[tauri::command]
pub async fn voz_preparar(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let _ = garantir_servidor(&app, &app.state::<Voz>());
    })
    .await;
}

/// Transcreve um WAV (16 kHz, mono, s16), recebido como bytes crus, e devolve o texto; a limpeza fica no lado web.
#[tauri::command]
pub async fn ditar_wav(app: AppHandle, pedido: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(wav) = pedido.body() else { return Err("falhou".into()) };
    let wav = wav.clone();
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
        let resposta = cliente(Some(Duration::from_secs(120)))
            .post(&format!("http://127.0.0.1:{porta}/inference"))
            .header("Content-Type", &format!("multipart/form-data; boundary={limite}"))
            .send(&corpo[..])
            .map_err(|_| "servidor")?;
        let json: serde_json::Value = resposta.into_body().read_json().map_err(|_| "servidor")?;
        Ok(json.get("text").and_then(|t| t.as_str()).unwrap_or_default().to_string())
    })
    .await
    .map_err(|_| "falhou".to_string())?
}
