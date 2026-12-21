//! Decode bundled field recordings off the UI thread. WebKit versions without
//! Vorbis support receive the same PCM loop as WebView2.
use lewton::inside_ogg::OggStreamReader;
use std::io::Cursor;

fn recording(name: &str) -> Option<&'static [u8]> {
    match name {
        "rain" => Some(include_bytes!("../audio/rain.ogg")),
        "wind" => Some(include_bytes!("../audio/wind.ogg")),
        "cafe" => Some(include_bytes!("../audio/coffee-shop.ogg")),
        "fire" => Some(include_bytes!("../audio/fireplace.ogg")),
        _ => None,
    }
}

fn prepare(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut ogg = OggStreamReader::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
    let channels = ogg.ident_hdr.audio_channels as usize;
    let rate = ogg.ident_hdr.audio_sample_rate;
    if !(1..=2).contains(&channels) || !(8000..=96000).contains(&rate) {
        return Err("Ses biçimi desteklenmiyor.".into());
    }
    let mut pcm = Vec::new();
    // Bound peak memory and the size of the IPC response, including for long takes.
    let limit = 90 * rate as usize * channels;
    while pcm.len() < limit {
        let Some(packet) = ogg.read_dec_packet_itl().map_err(|e| e.to_string())? else { break };
        pcm.extend_from_slice(&packet[..packet.len().min(limit - pcm.len())]);
    }
    let frames = pcm.len() / channels;
    if frames < 2 * rate as usize { return Err("Ses kaydı çok kısa.".into()); }
    let fade = (2 * rate as usize).min(frames / 4);
    let boundary = frames - fade;
    // The final retained frame leads directly into the first tail sample.
    // At the far end of the blend we are back on the original head.
    for frame in 0..fade {
        let angle = std::f32::consts::FRAC_PI_2 * frame as f32 / (fade - 1) as f32;
        let (head, tail) = angle.sin_cos();
        for c in 0..channels {
            let i = frame * channels + c;
            let mixed = head * pcm[i] as f32 + tail * pcm[boundary * channels + i] as f32;
            pcm[i] = mixed.round() as i16;
        }
    }
    pcm.truncate(boundary * channels);
    let rms = (pcm.iter().map(|&x| (x as f64).powi(2)).sum::<f64>() / pcm.len() as f64).sqrt();
    let peak = pcm.iter().map(|x| x.unsigned_abs()).max().unwrap_or(0);
    if rms < 1.0 { return Err("Ses kaydı boş.".into()); }
    let scale = (2100.0 / rms).min(28000.0 / peak as f64).min(4.0);
    let size = (pcm.len() * 2) as u32;
    let mut wav = Vec::with_capacity(size as usize + 44);
    wav.extend(b"RIFF");
    wav.extend((size + 36).to_le_bytes());
    wav.extend(b"WAVEfmt ");
    wav.extend(16u32.to_le_bytes());
    wav.extend(1u16.to_le_bytes());
    wav.extend((channels as u16).to_le_bytes());
    wav.extend(rate.to_le_bytes());
    wav.extend((rate * channels as u32 * 2).to_le_bytes());
    wav.extend((channels as u16 * 2).to_le_bytes());
    wav.extend(16u16.to_le_bytes());
    wav.extend(b"data");
    wav.extend(size.to_le_bytes());
    for sample in pcm {
        wav.extend(((sample as f64 * scale).round() as i16).to_le_bytes());
    }
    Ok(wav)
}

#[tauri::command]
pub async fn ambient_recording(name: String) -> Result<tauri::ipc::Response, String> {
    let bytes = recording(&name).ok_or("Ses bulunamadı.")?;
    tauri::async_runtime::spawn_blocking(move || prepare(bytes).map(tauri::ipc::Response::new))
        .await.map_err(|e| e.to_string())?
}

#[test]
fn four_field_recordings_decode_and_each_loop_seam_is_continuous() {
    for name in ["rain", "wind", "cafe", "fire"] {
        let wave = prepare(recording(name).unwrap()).unwrap();
        let channels = wave[22] as usize;
        let audio = &wave[44..];
        let frames = audio.len() / (channels * 2);
        let sample = |i: usize| i16::from_le_bytes([audio[2*i], audio[2*i+1]]) as i32;
        for c in 0..channels {
            let jump = (sample(c) - sample((frames-1)*channels+c)).abs();
            let max = (1..frames).map(|i| (sample(i*channels+c) - sample((i-1)*channels+c)).abs()).max().unwrap();
            assert!(max > 0 && jump <= max, "{name} seam {jump} exceeds {max}");
        }
    }
    assert!(recording("../secret").is_none());
}
