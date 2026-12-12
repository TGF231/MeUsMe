//! Ditado no app Windows: o WebView2 não tem Web Speech API, então o microfone usa o reconhecimento de voz do próprio
//! Windows (Windows.Media.SpeechRecognition). Ouve uma frase, para no silêncio e devolve o texto. O erro volta como um
//! código curto, que o lado web transforma em frase (src/nativo/voz.ts).

#[cfg(windows)]
fn ouvir() -> Result<String, String> {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Media::SpeechRecognition::{
        SpeechRecognitionResultStatus as Estado, SpeechRecognitionScenario, SpeechRecognitionTopicConstraint, SpeechRecognizer,
    };

    let erro = |codigo: &str| codigo.to_string();
    // Português do Brasil quando o pacote de fala existe; senão, o idioma de fala do sistema.
    let reconhecedor = Language::CreateLanguage(&HSTRING::from("pt-BR"))
        .and_then(|idioma| SpeechRecognizer::Create(&idioma))
        .or_else(|_| SpeechRecognizer::new())
        .map_err(|_| erro("indisponivel"))?;
    let ditado = SpeechRecognitionTopicConstraint::Create(SpeechRecognitionScenario::Dictation, &HSTRING::from("ditado"))
        .map_err(|_| erro("indisponivel"))?;
    reconhecedor.Constraints().and_then(|c| c.Append(&ditado)).map_err(|_| erro("indisponivel"))?;
    // Sem "Reconhecimento de fala online" ligado em Privacidade, o ditado não compila (ou falha com HRESULT próprio).
    let compilado = reconhecedor
        .CompileConstraintsAsync()
        .and_then(|op| op.join())
        .map_err(|_| erro("privacidade"))?;
    if compilado.Status().map_err(|_| erro("falhou"))? != Estado::Success {
        return Err(erro("idioma"));
    }
    let resultado = reconhecedor.RecognizeAsync().and_then(|op| op.join()).map_err(|e| {
        // 0x80045509: a política de privacidade de fala não foi aceita.
        if e.code().0 as u32 == 0x8004_5509 { erro("privacidade") } else { erro("falhou") }
    })?;
    match resultado.Status().map_err(|_| erro("falhou"))? {
        Estado::Success => Ok(resultado.Text().map(|t| t.to_string_lossy()).unwrap_or_default().trim().to_string()),
        Estado::MicrophoneUnavailable => Err(erro("microfone")),
        Estado::NetworkFailure => Err(erro("rede")),
        Estado::UserCanceled | Estado::TimeoutExceeded | Estado::PauseLimitExceeded => Ok(String::new()),
        _ => Err(erro("falhou")),
    }
}

#[cfg(not(windows))]
fn ouvir() -> Result<String, String> {
    Err("indisponivel".into())
}

/// Ouve uma frase pelo microfone e devolve o texto (vazio se nada foi entendido).
#[tauri::command]
pub async fn ditar_windows() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(ouvir).await.map_err(|_| "falhou".to_string())?
}
