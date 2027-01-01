#!/usr/bin/env python3
"""
marcflow_infinite_canvas.py
Pipeline consolidado e parametrizavel para o MarcFlow / Antigravity:
  1. Transcricao palavra-a-palavra com faster-whisper (words.json)
  2. Normalizacao de tokens PT-BR (R$ XX,XX, XX%, Mercado Pago, overrides custom)
  3. Mixagem de master_audio.wav (48 kHz estereo) com wave + numpy + SFX sincronizados
  4. Geracao de index.html (Infinite Canvas 1080x1920 para HyperFrames)
  5. Opcional (--render): executa `hyperframes lint` e `hyperframes render`

Uso:
  python3 marcflow_infinite_canvas.py --init-example config_exemplo.json
  python3 marcflow_infinite_canvas.py --config config.json
  python3 marcflow_infinite_canvas.py --config config.json --skip-whisper --render
"""

from __future__ import annotations

import argparse
import html as htmllib
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np

SR = 48000

DEFAULT_PALETTE = [
    "#ea580c",  # laranja
    "#2563eb",  # azul
    "#0d9488",  # teal
    "#0284c7",  # sky
    "#7c3aed",  # violeta
    "#d97706",  # ambar
    "#16a34a",  # verde
]

EXAMPLE_CONFIG: dict[str, Any] = {
    "composition_id": "ventilador-teto-led-60s",
    "title": "Ventilador de Teto Arvrão 60W com LED — 60s",
    "project_dir": "./build_ventilador",
    "output_mp4": "./output/ventilador_teto_led_60s.mp4",
    "narration_wav": "./narration.wav",
    "duration": 60.0,
    "shift": 0.35,
    "fps": 30,
    "brand": "ARVRÃO 60W • LED",
    "whisper": {
        "model": "small",
        "language": "pt",
        "device": "cpu",
        "compute_type": "int8",
    },
    "audio": {
        "narration_gain": 0.96,
        "bed_enabled": True,
        "whoosh_gain": 0.11,
        "pop_gain": 0.09,
        "chime_gain": 0.14,
        "click_gain": 0.22,
        "pop_times": [7.7, 13.8, 18.8, 21.1, 22.3, 27.1, 29.0, 32.1, 33.4, 34.6, 38.4, 39.2],
        "price_chime_time": 43.25,
        "price_pop_time": 46.25,
        "cta_click_time": 54.90,
    },
    "word_fixes": {
        "bafada": "abafada",
        "arvrão": "Arvrão",
        "pass": "pás",
        "escolha": "escolhe",
    },
    "pair_fixes": [
        {"first": "evin", "second_contains": "7", "replace": "E27"},
        {"first": "60", "second_startswith": "watt", "replace": "60W"},
        {"first": "mercado", "second_startswith": "pago", "replace": "Mercado Pago"},
    ],
    "scenes": [
        {
            "type": "hook",
            "id": "sc-0",
            "start": 0.0,
            "end": 5.20,
            "step": "00 / 05",
            "color": "#ea580c",
            "kicker": "☀️ Verão sem sufoco",
            "kicker_bg": "#ffedd5",
            "kicker_color": "#9a3412",
            "title": "Casa abafada, luz fraca e ventilador atrapalhando?",
            "pains": [
                {"icon": "🥵", "text": "Calor parado dentro de casa", "at": 0.35},
                {"icon": "💡", "text": "Iluminação fraca e amarelada", "at": 1.45},
                {"icon": "🌀", "text": "Fio e ventilador ocupando o chão", "at": 2.55},
            ],
        },
        {
            "type": "image",
            "id": "sc-1",
            "start": 5.20,
            "end": 20.55,
            "step": "01 / 05",
            "color": "#2563eb",
            "kicker": "01 • Instalação no bocal",
            "kicker_bg": "#dbeafe",
            "kicker_color": "#1e3a8a",
            "title": "Vai direto no bocal E27.<br/>Zero espaço no chão.",
            "image": "assets/fan_size.jpg",
            "alt": "Ventilador de teto tamanho e bocal E27",
            "scan_beam": True,
            "pills": [
                {"text": "⚡ 60W • 6 pás", "class": "pill-blue", "at": 13.80},
                {"text": "📏 Ø 42 cm", "class": "pill-blue", "at": 18.80},
                {"text": "🔌 Bocal E27", "class": "pill-blue", "at": 7.80},
            ],
        },
        {
            "type": "image",
            "id": "sc-2",
            "start": 20.55,
            "end": 24.40,
            "step": "02 / 05",
            "color": "#0d9488",
            "kicker": "02 • Para toda a casa",
            "kicker_bg": "#ccfbf1",
            "kicker_color": "#134e4a",
            "title": "Encaixa em qualquer cômodo.",
            "image": "assets/fan_rooms.jpg",
            "alt": "Quarto, Sala, Escritório e Cozinha",
            "pills": [
                {"text": "🛏️ Quarto", "class": "pill-teal", "at": 20.90},
                {"text": "🛋️ Sala", "class": "pill-teal", "at": 21.12},
                {"text": "💻 Escritório", "class": "pill-teal", "at": 21.34},
                {"text": "🍽️ Cozinha", "class": "pill-teal", "at": 21.56},
            ],
        },
        {
            "type": "image",
            "id": "sc-3",
            "start": 24.40,
            "end": 31.95,
            "step": "03 / 05",
            "color": "#0284c7",
            "kicker": "03 • Controle na sua mão",
            "kicker_bg": "#e0f2fe",
            "kicker_color": "#0c4a6e",
            "title": "3 velocidades + cor e brilho.",
            "image": "assets/fan_remote.jpg",
            "alt": "Controle remoto multifuncional",
            "slow_zoom": True,
            "pills": [
                {"text": "💨 3 velocidades", "class": "pill-sky", "at": 27.00},
                {"text": "💡 Intensidade da luz", "class": "pill-sky", "at": 27.55},
                {"text": "⏱️ Timer 1h/2h/4h", "class": "pill-sky", "at": 28.10},
            ],
        },
        {
            "type": "dual_image",
            "id": "sc-4",
            "start": 31.95,
            "end": 42.30,
            "switch_at": 36.85,
            "step": "04 / 05",
            "color": "#7c3aed",
            "first": {
                "kicker": "04 • 3 tonalidades de luz",
                "kicker_bg": "#ede9fe",
                "kicker_color": "#4c1d95",
                "title": "Clima ideal pra cada momento.",
                "image": "assets/fan_lights.jpg",
                "alt": "Luz quente, neutra e fria",
                "pills": [
                    {"text": "🔥 Quente", "class": "pill-amber"},
                    {"text": "☀️ Neutra", "class": "pill-violet"},
                    {"text": "❄️ Fria", "class": "pill-sky"},
                ],
            },
            "second": {
                "kicker": "04 • Timer automático",
                "kicker_bg": "#ede9fe",
                "kicker_color": "#4c1d95",
                "title": "Desliga sozinho enquanto você dorme.",
                "image": "assets/fan_timer.jpg",
                "alt": "Temporizador de 1h, 2h e 4h",
                "pills": [
                    {"text": "⏰ 1 Hora", "class": "pill-violet"},
                    {"text": "⏰ 2 Horas", "class": "pill-violet"},
                    {"text": "⏰ 4 Horas", "class": "pill-violet"},
                ],
            },
        },
        {
            "type": "offer",
            "id": "sc-5",
            "start": 42.30,
            "end": 50.85,
            "step": "05 / 05",
            "color": "#d97706",
            "kicker": "05 • Oferta de verão",
            "kicker_bg": "#fef3c7",
            "kicker_color": "#92400e",
            "brand": "ARVRÃO • 6 PÁS • LED",
            "name": "Ventilador de Teto 60W<br/>com Controle Remoto",
            "price": "R$ 57,97",
            "price_at": 43.25,
            "badge": "26% OFF",
            "badge_at": 46.20,
            "extra": "+ 10% OFF com Saldo no Mercado Pago",
            "extra_at": 48.20,
        },
        {
            "type": "cta",
            "id": "sc-6",
            "start": 50.85,
            "end": 60.00,
            "step": "OFERTA ✓",
            "color": "#16a34a",
            "kicker": "✓ Oferta disponível",
            "kicker_bg": "#dcfce7",
            "kicker_color": "#14532d",
            "title": "Chega de passar calor.<br/>Garante o seu agora!",
            "image": "assets/fan_size.jpg",
            "alt": "Ventilador de Teto Arvrão 60W",
            "price_pill": "R$ 57,97 • 26% OFF",
            "button_text": "Link na bio →",
            "url_text": "meli.la/1gJSNcC",
            "done_text": "✓ Link aberto com sucesso",
            "click_at": 54.90,
        },
    ],
}


# ---------------------------------------------------------------------------
# 1) WHISPER
# ---------------------------------------------------------------------------
def transcribe_whisper(wav_path: Path, out_json: Path, wcfg: dict[str, Any]) -> list[dict[str, Any]]:
    from faster_whisper import WhisperModel

    model = WhisperModel(
        wcfg.get("model", "small"),
        device=wcfg.get("device", "cpu"),
        compute_type=wcfg.get("compute_type", "int8"),
    )
    segments, info = model.transcribe(
        str(wav_path),
        language=wcfg.get("language", "pt"),
        word_timestamps=True,
        vad_filter=False,
    )
    words: list[dict[str, Any]] = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            words.append({
                "word": w.word.strip(),
                "start": round(float(w.start), 3),
                "end": round(float(w.end), 3),
            })
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(words, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[whisper] {len(words)} palavras | audio={info.duration:.2f}s -> {out_json}")
    return words


# ---------------------------------------------------------------------------
# 2) NORMALIZACAO DE LEGENDAS
# ---------------------------------------------------------------------------
def normalize_words(raw_words: list[dict[str, Any]], cfg: dict[str, Any]) -> list[dict[str, Any]]:
    shift = float(cfg.get("shift", 0.35))
    single_fixes = {k.lower(): v for k, v in cfg.get("word_fixes", {}).items()}
    pair_fixes = cfg.get("pair_fixes", [])

    def trail_punct(tok: str) -> str:
        m = re.search(r"([.,!?]+)$", tok)
        return m.group(1) if m else ""

    out: list[dict[str, Any]] = []
    i = 0
    n = len(raw_words)
    while i < n:
        w = raw_words[i]
        tok = w["word"].strip()
        low = tok.lower().strip(".,!?")
        punct = trail_punct(tok)

        # Merge generico de preco: "R" + "$" + "57" + ",97," -> "R$ 57,97,"
        if (
            low == "r"
            and i + 3 < n
            and raw_words[i + 1]["word"].strip() == "$"
            and re.match(r"^\d+$", raw_words[i + 2]["word"].strip())
            and re.match(r"^,\d{2}", raw_words[i + 3]["word"].strip())
        ):
            cents_tok = raw_words[i + 3]["word"].strip()
            p = trail_punct(cents_tok)
            cents = cents_tok.rstrip(".,!?")
            reais = raw_words[i + 2]["word"].strip()
            out.append({
                "word": f"R$ {reais}{cents}{p}",
                "start": w["start"] + shift,
                "end": raw_words[i + 3]["end"] + shift,
            })
            i += 4
            continue

        # Merge alternativo: "R" + "$78" + ",99" -> "R$ 78,99"
        if (
            low == "r"
            and i + 2 < n
            and re.match(r"^\$\d+$", raw_words[i + 1]["word"].strip())
            and re.match(r"^,\d{2}", raw_words[i + 2]["word"].strip())
        ):
            cents_tok = raw_words[i + 2]["word"].strip()
            p = trail_punct(cents_tok)
            cents = cents_tok.rstrip(".,!?")
            reais = raw_words[i + 1]["word"].strip().lstrip("$")
            out.append({
                "word": f"R$ {reais}{cents}{p}",
                "start": w["start"] + shift,
                "end": raw_words[i + 2]["end"] + shift,
            })
            i += 3
            continue

        # Merge percentual: "26" + "%" -> "26%"
        if low.isdigit() and i + 1 < n and raw_words[i + 1]["word"].strip().startswith("%"):
            p = trail_punct(raw_words[i + 1]["word"].strip())
            out.append({
                "word": f"{low}%{p}",
                "start": w["start"] + shift,
                "end": raw_words[i + 1]["end"] + shift,
            })
            i += 2
            continue

        # Pares configuraveis
        matched_pair = False
        if i + 1 < n:
            nxt_tok = raw_words[i + 1]["word"].strip()
            nxt_low = nxt_tok.lower()
            for rule in pair_fixes:
                if low != rule.get("first", "").lower():
                    continue
                ok = True
                if "second_contains" in rule and rule["second_contains"].lower() not in nxt_low:
                    ok = False
                if "second_startswith" in rule and not nxt_low.startswith(rule["second_startswith"].lower()):
                    ok = False
                if ok:
                    p = trail_punct(nxt_tok)
                    out.append({
                        "word": f"{rule['replace']}{p}",
                        "start": w["start"] + shift,
                        "end": raw_words[i + 1]["end"] + shift,
                    })
                    i += 2
                    matched_pair = True
                    break
        if matched_pair:
            continue

        if low in single_fixes:
            out.append({
                "word": f"{single_fixes[low]}{punct}",
                "start": w["start"] + shift,
                "end": w["end"] + shift,
            })
        else:
            out.append({
                "word": tok,
                "start": w["start"] + shift,
                "end": w["end"] + shift,
            })
        i += 1
    return out


# ---------------------------------------------------------------------------
# 3) MIXAGEM DE AUDIO (wave + numpy, sem soundfile)
# ---------------------------------------------------------------------------
def _whoosh(dur: float = 0.28, f0: float = 180.0, f1: float = 900.0) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(n).astype(np.float32)
    env = (np.sin(np.pi * (t / dur)) ** 1.6).astype(np.float32)
    freq = np.linspace(f0, f1, n)
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR).astype(np.float32)
    kernel = np.ones(18, dtype=np.float32) / 18.0
    sm = np.convolve(noise, kernel, mode="same")
    return (sm * 0.75 + tone * 0.25) * env


def _pop(dur: float = 0.09, f0: float = 520.0, f1: float = 980.0) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.exp(-t * 42).astype(np.float32)
    freq = np.linspace(f0, f1, n)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR).astype(np.float32) * env


def _chime(dur: float = 0.55, freqs: tuple[float, ...] = (523.25, 659.25, 783.99)) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    out = np.zeros(n, dtype=np.float32)
    for k, f in enumerate(freqs):
        tk = np.maximum(0.0, t - k * 0.045)
        env = ((tk > 0) * np.exp(-tk * 6.5) * np.minimum(1.0, tk * 120)).astype(np.float32)
        out += np.sin(2 * np.pi * f * tk).astype(np.float32) * env * 0.45
    return out


def _click(dur: float = 0.06) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.exp(-t * 95).astype(np.float32)
    return ((np.sin(2 * np.pi * 1450 * t) * 0.65 + np.sin(2 * np.pi * 2900 * t) * 0.35) * env).astype(np.float32)


def mix_audio(narration_wav: Path, out_wav: Path, cfg: dict[str, Any]) -> None:
    dur = float(cfg.get("duration", 60.0))
    shift = float(cfg.get("shift", 0.35))
    acfg = cfg.get("audio", {})
    n_total = int(SR * dur)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_wav = Path(tmp.name)
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(narration_wav), "-ar", str(SR), "-ac", "2", "-sample_fmt", "s16", str(tmp_wav)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with wave.open(str(tmp_wav), "rb") as wf:
            raw = wf.readframes(wf.getnframes())
    finally:
        tmp_wav.unlink(missing_ok=True)

    nar = (np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0).reshape(-1, 2)
    mix = np.zeros((n_total, 2), dtype=np.float32)

    i0 = int(shift * SR)
    i1 = min(n_total, i0 + len(nar))
    mix[i0:i1] += nar[: i1 - i0] * float(acfg.get("narration_gain", 0.96))

    def add_sfx(t_sec: float | None, sig: np.ndarray, gain: float) -> None:
        if t_sec is None:
            return
        s0 = int(float(t_sec) * SR)
        if s0 < 0 or s0 >= n_total:
            return
        stereo = np.stack([sig, sig], axis=1) if sig.ndim == 1 else sig
        s1 = min(n_total, s0 + len(stereo))
        mix[s0:s1] += stereo[: s1 - s0] * gain

    if acfg.get("bed_enabled", True):
        t_all = np.linspace(0, dur, n_total, endpoint=False)
        bed = (np.sin(2 * np.pi * 110 * t_all) * 0.012 + np.sin(2 * np.pi * 164.81 * t_all) * 0.008).astype(np.float32)
        bed_env = (np.minimum(1.0, t_all / 1.5) * np.minimum(1.0, (dur - t_all) / 2.2)).astype(np.float32)
        mix += np.stack([bed * bed_env, bed * bed_env], axis=1)

    whoosh_gain = float(acfg.get("whoosh_gain", 0.11))
    for sc in cfg.get("scenes", []):
        ts = 0.10 if float(sc["start"]) == 0.0 else float(sc["start"]) - 0.02
        add_sfx(ts, _whoosh(), whoosh_gain)
        if sc.get("type") == "dual_image" and "switch_at" in sc:
            add_sfx(float(sc["switch_at"]) - 0.03, _whoosh(), whoosh_gain)

    pop_gain = float(acfg.get("pop_gain", 0.09))
    for ts in acfg.get("pop_times", []):
        add_sfx(ts, _pop(), pop_gain)

    chime_gain = float(acfg.get("chime_gain", 0.14))
    add_sfx(acfg.get("price_chime_time"), _chime(), chime_gain)
    add_sfx(acfg.get("price_pop_time"), _pop(f0=640.0, f1=1180.0), pop_gain + 0.01)

    cta_click = acfg.get("cta_click_time")
    if cta_click is not None:
        add_sfx(cta_click, _click(), float(acfg.get("click_gain", 0.22)))
        add_sfx(float(cta_click) + 0.12, _chime(freqs=(587.33, 880.0, 1174.66)), chime_gain - 0.01)

    peak = float(np.max(np.abs(mix)))
    if peak > 0.95:
        mix *= 0.95 / peak

    pcm = np.clip(mix * 32767.0, -32768, 32767).astype(np.int16)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"[audio] master_audio.wav pronto | peak={peak:.3f} | dur={dur:.2f}s -> {out_wav}")


# ---------------------------------------------------------------------------
# 4) GERACAO DO INDEX.HTML (INFINITE CANVAS)
# ---------------------------------------------------------------------------
CURSOR_SVG = (
    '<svg width="56" height="56" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">'
    '<path d="M6 3L22 14.5L14.5 16L11.5 23.5L6 3Z" fill="#ffffff" stroke="#0f172a" '
    'stroke-width="2.4" stroke-linejoin="round"/></svg>'
)


def _stage_color(t: float, scenes: list[dict[str, Any]]) -> str:
    for sc in scenes:
        if float(sc["start"]) <= t < float(sc["end"]):
            return sc.get("color", "#2563eb")
    return scenes[-1].get("color", "#16a34a") if scenes else "#2563eb"


def _build_scene_html_and_js(sc: dict[str, Any], dur: float) -> tuple[str, str]:
    sid = sc["id"]
    stype = sc["type"]
    start = float(sc["start"])
    end = float(sc["end"])
    step = htmllib.escape(sc.get("step", ""))
    color = sc.get("color", "#2563eb")
    kicker = htmllib.escape(sc.get("kicker", ""))
    k_bg = sc.get("kicker_bg", "#dbeafe")
    k_col = sc.get("kicker_color", "#1e3a8a")

    js = [f'showScene("#{sid}", {start:.2f}, {end:.2f}, "{step}", "{color}");']

    if stype == "hook":
        pains_html = []
        for idx, p in enumerate(sc.get("pains", []), start=1):
            pid = f"{sid}-pain-{idx}"
            pains_html.append(
                f'<div class="pain-item" id="{pid}">'
                f'<div class="pain-ico">{htmllib.escape(p["icon"])}</div>'
                f'<div>{htmllib.escape(p["text"])}</div></div>'
            )
            x_from = -40 if idx % 2 == 1 else 40
            js.append(
                f'tl.fromTo("#{pid}", {{ x: {x_from}, opacity: 0 }}, '
                f'{{ x: 0, opacity: 1, duration: 0.25, ease: "power2.out" }}, {float(p["at"]):.2f});'
            )
        html = (
            f'<section class="scene" id="{sid}">'
            f'<div class="kicker" style="background:{k_bg};color:{k_col};">{kicker}</div>'
            f'<h1 class="hero-title">{sc["title"]}</h1>'
            f'<div class="pain-grid">{"".join(pains_html)}</div>'
            f"</section>"
        )
        return html, "\n    ".join(js)

    if stype == "image":
        beam_html = ""
        if sc.get("scan_beam"):
            bid = f"{sid}-scan"
            beam_html = f'<div class="scan-beam" id="{bid}"></div>'
            t1 = start + 0.90
            js.append(
                f'tl.fromTo("#{bid}", {{ y: 0, opacity: 0 }}, '
                f'{{ y: 780, opacity: 1, duration: 1.5, ease: "power1.inOut" }}, {t1:.2f});'
            )
            js.append(f'tl.to("#{bid}", {{ opacity: 0, duration: 0.2 }}, {t1 + 1.5:.2f});')
            if end - start > 10.0:
                t2 = start + 8.20
                js.append(
                    f'tl.fromTo("#{bid}", {{ y: 780, opacity: 0 }}, '
                    f'{{ y: 0, opacity: 0.9, duration: 1.4, ease: "power1.inOut", immediateRender: false }}, {t2:.2f});'
                )
                js.append(f'tl.to("#{bid}", {{ opacity: 0, duration: 0.2 }}, {t2 + 1.4:.2f});')

        cid = f"{sid}-card"
        if sc.get("slow_zoom"):
            js.append(
                f'tl.fromTo("#{cid}", {{ scale: 0.95 }}, '
                f'{{ scale: 1.03, duration: {max(1.0, end - start - 0.5):.2f}, ease: "none" }}, {start + 0.1:.2f});'
            )

        pills_html = []
        for idx, p in enumerate(sc.get("pills", []), start=1):
            pid = f"{sid}-p-{idx}"
            pcls = p.get("class", "pill-blue")
            pills_html.append(f'<div class="pill {pcls}" id="{pid}">{htmllib.escape(p["text"])}</div>')
            at = float(p.get("at", start + 0.35 + (idx - 1) * 0.25))
            js.append(
                f'tl.fromTo("#{pid}", {{ scale: 0.72, opacity: 0 }}, '
                f'{{ scale: 1, opacity: 1, duration: 0.22, ease: "back.out(1.6)" }}, {at:.2f});'
            )

        html = (
            f'<section class="scene" id="{sid}">'
            f'<div class="kicker" style="background:{k_bg};color:{k_col};">{kicker}</div>'
            f'<h2 class="hero-title" style="font-size:56px;">{sc["title"]}</h2>'
            f'<div class="img-card" id="{cid}">'
            f'<img src="{htmllib.escape(sc["image"])}" alt="{htmllib.escape(sc.get("alt", ""))}" />'
            f"{beam_html}</div>"
            f'<div class="pill-row">{"".join(pills_html)}</div>'
            f"</section>"
        )
        return html, "\n    ".join(js)

    if stype == "dual_image":
        sw = float(sc["switch_at"])
        f_sub = sc["first"]
        s_sub = sc["second"]
        f_pills = "".join(
            f'<div class="pill {p.get("class", "pill-violet")}">{htmllib.escape(p["text"])}</div>'
            for p in f_sub.get("pills", [])
        )
        s_pills = "".join(
            f'<div class="pill {p.get("class", "pill-violet")}">{htmllib.escape(p["text"])}</div>'
            for p in s_sub.get("pills", [])
        )
        html = (
            f'<section class="scene" id="{sid}"><div class="sub-wrap">'
            f'<div class="sub-panel" id="{sid}-a">'
            f'<div class="kicker" style="background:{f_sub.get("kicker_bg", "#ede9fe")};color:{f_sub.get("kicker_color", "#4c1d95")};">{htmllib.escape(f_sub.get("kicker", ""))}</div>'
            f'<h2 class="hero-title" style="font-size:52px;">{f_sub["title"]}</h2>'
            f'<div class="img-card"><img src="{htmllib.escape(f_sub["image"])}" alt="{htmllib.escape(f_sub.get("alt", ""))}" /></div>'
            f'<div class="pill-row">{f_pills}</div></div>'
            f'<div class="sub-panel" id="{sid}-b">'
            f'<div class="kicker" style="background:{s_sub.get("kicker_bg", "#ede9fe")};color:{s_sub.get("kicker_color", "#4c1d95")};">{htmllib.escape(s_sub.get("kicker", ""))}</div>'
            f'<h2 class="hero-title" style="font-size:52px;">{s_sub["title"]}</h2>'
            f'<div class="img-card"><img src="{htmllib.escape(s_sub["image"])}" alt="{htmllib.escape(s_sub.get("alt", ""))}" /></div>'
            f'<div class="pill-row">{s_pills}</div></div>'
            f"</div></section>"
        )
        js.extend([
            f'tl.set("#{sid}-a", {{ display: "flex", opacity: 0 }}, {start:.2f});',
            f'tl.to("#{sid}-a", {{ opacity: 1, duration: 0.22 }}, {start:.2f});',
            f'tl.to("#{sid}-a", {{ opacity: 0, duration: 0.18 }}, {sw - 0.18:.2f});',
            f'tl.set("#{sid}-a", {{ display: "none" }}, {sw:.2f});',
            f'tl.set("#{sid}-b", {{ display: "flex", opacity: 0 }}, {sw:.2f});',
            f'tl.to("#{sid}-b", {{ opacity: 1, duration: 0.22 }}, {sw:.2f});',
        ])
        return html, "\n    ".join(js)

    if stype == "offer":
        html = (
            f'<section class="scene" id="{sid}">'
            f'<div class="kicker" style="background:{k_bg};color:{k_col};">{kicker}</div>'
            f'<div class="card offer-card" id="{sid}-card">'
            f'<div class="offer-brand">{htmllib.escape(sc.get("brand", ""))}</div>'
            f'<div class="offer-name">{sc.get("name", "")}</div>'
            f'<div class="offer-price" id="{sid}-price">{htmllib.escape(sc["price"])}</div>'
            f'<div class="offer-off" id="{sid}-off">{htmllib.escape(sc.get("badge", ""))}</div>'
            f'<div class="offer-mp" id="{sid}-mp">{htmllib.escape(sc.get("extra", ""))}</div>'
            f"</div></section>"
        )
        js.extend([
            f'tl.fromTo("#{sid}-price", {{ scale: 0.7, opacity: 0 }}, {{ scale: 1, opacity: 1, duration: 0.32, ease: "back.out(1.7)" }}, {float(sc.get("price_at", start + 0.9)):.2f});',
            f'tl.fromTo("#{sid}-off", {{ scale: 0.7, opacity: 0 }}, {{ scale: 1, opacity: 1, duration: 0.28, ease: "back.out(1.6)" }}, {float(sc.get("badge_at", start + 2.5)):.2f});',
            f'tl.fromTo("#{sid}-mp", {{ y: 20, opacity: 0 }}, {{ y: 0, opacity: 1, duration: 0.28, ease: "power2.out" }}, {float(sc.get("extra_at", start + 4.2)):.2f});',
        ])
        return html, "\n    ".join(js)

    if stype == "cta":
        click_at = float(sc.get("click_at", min(dur - 2.0, start + 4.0)))
        price_pill = (
            f'<div class="cta-price-pill">{htmllib.escape(sc["price_pill"])}</div>'
            if sc.get("price_pill")
            else ""
        )
        url_html = (
            f'<div class="cta-url">{htmllib.escape(sc["url_text"])}</div>'
            if sc.get("url_text")
            else ""
        )
        html = (
            f'<section class="scene" id="{sid}">'
            f'<div class="kicker" style="background:{k_bg};color:{k_col};">{kicker}</div>'
            f'<h2 class="hero-title" style="font-size:54px;margin-bottom:26px;">{sc["title"]}</h2>'
            f'<div class="cta-thumb"><img src="{htmllib.escape(sc["image"])}" alt="{htmllib.escape(sc.get("alt", ""))}" /></div>'
            f'<div class="cta-stack">{price_pill}'
            f'<div class="cta-btn" id="cta-btn"><span>{htmllib.escape(sc.get("button_text", "Link na bio →"))}</span>'
            f'<div id="ripple"></div><div id="cursor">{CURSOR_SVG}</div></div></div>'
            f'{url_html}<div class="cta-done" id="cta-done">{htmllib.escape(sc.get("done_text", "✓ Link aberto com sucesso"))}</div>'
            f"</section>"
        )
        js.extend([
            f'tl.fromTo("#cursor", {{ x: 160, y: 120, opacity: 0 }}, {{ x: 0, y: 0, opacity: 1, duration: 0.65, ease: "power2.out" }}, {max(0.0, click_at - 0.75):.2f});',
            f'tl.to("#cta-btn", {{ scale: 0.93, duration: 0.09 }}, {click_at:.2f});',
            f'tl.to("#cta-btn", {{ scale: 1.04, duration: 0.14, ease: "back.out(2)" }}, {click_at + 0.09:.2f});',
            f'tl.to("#cta-btn", {{ scale: 1.0, duration: 0.14 }}, {click_at + 0.25:.2f});',
            f'tl.fromTo("#ripple", {{ scale: 0.4, opacity: 0.95 }}, {{ scale: 4.0, opacity: 0, duration: 0.45, ease: "power2.out" }}, {click_at + 0.02:.2f});',
            f'tl.to("#cta-done", {{ opacity: 1, y: -4, duration: 0.25 }}, {click_at + 0.25:.2f});',
        ])
        return html, "\n    ".join(js)

    raise ValueError(f"Tipo de cena desconhecido: {stype}")


def build_html(words: list[dict[str, Any]], out_html: Path, cfg: dict[str, Any]) -> None:
    dur = float(cfg.get("duration", 60.0))
    comp_id = cfg.get("composition_id", "marcflow-infinite-canvas")
    title = htmllib.escape(cfg.get("title", comp_id))
    brand = htmllib.escape(cfg.get("brand", "MARCFLOW"))
    scenes = cfg.get("scenes", [])
    colors = [sc.get("color", DEFAULT_PALETTE[i % len(DEFAULT_PALETTE)]) for i, sc in enumerate(scenes)]
    grad = ", ".join(colors) if colors else ", ".join(DEFAULT_PALETTE)

    chunks: list[list[dict[str, Any]]] = []
    cur: list[dict[str, Any]] = []
    for idx, w in enumerate(words):
        cur.append(w)
        end_punct = w["word"].endswith((".", "!", "?", ","))
        long_gap = (idx + 1 < len(words)) and (words[idx + 1]["start"] - w["end"] > 0.34)
        if len(cur) >= 4 or (end_punct and len(cur) >= 2) or long_gap or idx == len(words) - 1:
            chunks.append(cur)
            cur = []

    cap_html_parts: list[str] = []
    cap_js_parts: list[str] = []
    for ci, ch in enumerate(chunks):
        c_start = round(ch[0]["start"], 3)
        c_end = round(min(dur - 0.15, ch[-1]["end"] + (0.65 if ci == len(chunks) - 1 else 0.06)), 3)
        if ci + 1 < len(chunks):
            c_end = round(min(c_end, chunks[ci + 1][0]["start"] - 0.02), 3)
        spans = []
        for wi, w in enumerate(ch):
            wid = f"cw-{ci}-{wi}"
            ws = round(w["start"], 3)
            we = round(max(ws + 0.08, w["end"]), 3)
            col = _stage_color(ws, scenes)
            spans.append(f'<span class="cap-w" id="{wid}">{htmllib.escape(w["word"])}</span>')
            cap_js_parts.append(
                f'tl.to("#{wid}",{{color:"{col}",scale:1.12,duration:0.05}},{ws});'
                f'tl.to("#{wid}",{{color:"#ffffff",scale:1.0,duration:0.06}},{we});'
            )
        cap_html_parts.append(f'<div class="cap-chunk" id="cc-{ci}">' + "".join(spans) + "</div>")
        cap_js_parts.append(
            f'tl.set("#cc-{ci}",{{display:"flex",opacity:0,y:8}},{max(0.0, c_start - 0.02):.3f});'
            f'tl.to("#cc-{ci}",{{opacity:1,y:0,duration:0.09,ease:"power2.out"}},{c_start});'
            f'tl.to("#cc-{ci}",{{opacity:0,y:-6,duration:0.07}},{max(c_start + 0.12, c_end - 0.07):.3f});'
            f'tl.set("#cc-{ci}",{{display:"none"}},{c_end});'
        )

    scene_html_blocks: list[str] = []
    scene_js_blocks: list[str] = []
    for sc in scenes:
        sh, sj = _build_scene_html_and_js(sc, dur)
        scene_html_blocks.append(sh)
        scene_js_blocks.append(sj)

    doc = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1080, height=1920, initial-scale=1.0" />
  <title>{title}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@600;700;800;900&display=swap" rel="stylesheet" />
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    html, body {{
      width: 1080px; height: 1920px; overflow: hidden;
      font-family: 'Inter', system-ui, sans-serif;
      background: #f8fafc;
    }}
    #stage {{
      position: relative; width: 1080px; height: 1920px; overflow: hidden;
      background-color: #f8fafc;
      background-image:
        linear-gradient(to right, #e2e8f0 2px, transparent 2px),
        linear-gradient(to bottom, #e2e8f0 2px, transparent 2px);
      background-size: 72px 72px;
    }}
    #top-bar-wrap {{ position: absolute; top: 0; left: 0; width: 1080px; height: 10px; background: #e2e8f0; z-index: 60; }}
    #top-bar {{ width: 0%; height: 100%; background: linear-gradient(90deg, {grad}); }}
    #hud {{ position: absolute; top: 52px; left: 48px; right: 48px; display: flex; align-items: center; justify-content: space-between; z-index: 50; }}
    .hud-brand {{
      display: inline-flex; align-items: center; gap: 12px;
      background: #ffffff; border: 3px solid #0f172a; border-radius: 999px;
      padding: 12px 24px; font-size: 24px; font-weight: 900; color: #0f172a; box-shadow: 0 6px 0 #0f172a;
    }}
    .hud-dot {{ width: 14px; height: 14px; border-radius: 50%; background: {colors[0] if colors else "#ea580c"}; }}
    .hud-step {{
      background: #0f172a; color: #ffffff; border-radius: 999px;
      padding: 12px 26px; font-size: 24px; font-weight: 900; letter-spacing: 0.04em; box-shadow: 0 6px 0 #334155;
    }}
    .scene {{
      position: absolute; top: 155px; left: 0; width: 1080px; height: 1320px;
      display: none; opacity: 0; flex-direction: column; align-items: center; justify-content: center;
      padding: 0 48px; z-index: 20;
    }}
    .kicker {{
      display: inline-flex; align-items: center; gap: 10px; padding: 12px 28px; border-radius: 999px;
      font-size: 24px; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase;
      border: 3px solid #0f172a; box-shadow: 0 6px 0 #0f172a; margin-bottom: 26px;
    }}
    .hero-title {{
      font-size: 66px; line-height: 1.04; font-weight: 900; color: #0f172a;
      text-align: center; letter-spacing: -0.03em; margin-bottom: 28px; max-width: 960px;
    }}
    .card {{ background: #ffffff; border: 4px solid #0f172a; border-radius: 36px; box-shadow: 0 14px 0 #0f172a; overflow: hidden; position: relative; }}
    .img-card {{
      width: 790px; height: 790px; border-radius: 38px; border: 5px solid #0f172a;
      box-shadow: 0 16px 0 #0f172a; overflow: hidden; position: relative; background: #ffffff;
    }}
    .img-card img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
    .scan-beam {{
      position: absolute; left: 0; top: 0; width: 100%; height: 10px;
      background: linear-gradient(90deg, rgba(37,99,235,0), rgba(37,99,235,0.95), rgba(56,189,248,1), rgba(37,99,235,0));
      box-shadow: 0 0 28px 10px rgba(37,99,235,0.5); opacity: 0; pointer-events: none;
    }}
    .pill-row {{ display: flex; flex-wrap: wrap; justify-content: center; gap: 16px; margin-top: 30px; max-width: 980px; }}
    .pill {{
      background: #ffffff; border: 3px solid #0f172a; border-radius: 999px;
      padding: 14px 26px; font-size: 27px; font-weight: 900; color: #0f172a; box-shadow: 0 6px 0 #0f172a;
    }}
    .pill-blue {{ background: #dbeafe; color: #1e3a8a; }}
    .pill-teal {{ background: #ccfbf1; color: #134e4a; }}
    .pill-sky {{ background: #e0f2fe; color: #0c4a6e; }}
    .pill-violet {{ background: #ede9fe; color: #4c1d95; }}
    .pill-amber {{ background: #fef3c7; color: #78350f; }}
    .pill-green {{ background: #dcfce7; color: #14532d; }}
    .pain-grid {{ display: flex; flex-direction: column; gap: 22px; width: 900px; margin-top: 30px; }}
    .pain-item {{
      display: flex; align-items: center; gap: 24px; background: #ffffff; border: 4px solid #0f172a;
      border-radius: 28px; padding: 26px 32px; box-shadow: 0 10px 0 #0f172a; font-size: 33px; font-weight: 900; color: #0f172a;
    }}
    .pain-ico {{
      width: 72px; height: 72px; border-radius: 20px; background: #ffedd5; border: 3px solid #ea580c;
      display: flex; align-items: center; justify-content: center; font-size: 38px; flex-shrink: 0;
    }}
    .offer-card {{ width: 920px; padding: 48px 44px; display: flex; flex-direction: column; align-items: center; text-align: center; background: #fffbeb; }}
    .offer-brand {{ font-size: 26px; font-weight: 900; color: #92400e; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 10px; }}
    .offer-name {{ font-size: 40px; font-weight: 900; color: #0f172a; margin-bottom: 26px; }}
    .offer-price {{ font-size: 112px; font-weight: 900; color: #0f172a; line-height: 1; letter-spacing: -0.04em; margin-bottom: 22px; }}
    .offer-off {{
      background: #16a34a; color: #ffffff; border: 4px solid #0f172a; border-radius: 999px;
      padding: 14px 36px; font-size: 36px; font-weight: 900; box-shadow: 0 7px 0 #0f172a; margin-bottom: 24px;
    }}
    .offer-mp {{ background: #e0f2fe; color: #0369a1; border: 3px solid #0284c7; border-radius: 22px; padding: 18px 30px; font-size: 29px; font-weight: 900; width: 100%; }}
    .cta-thumb {{
      width: 470px; height: 470px; border-radius: 36px; border: 5px solid #0f172a;
      box-shadow: 0 14px 0 #0f172a; overflow: hidden; margin-bottom: 36px; background: #ffffff;
    }}
    .cta-thumb img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
    .cta-stack {{ display: flex; flex-direction: column; align-items: center; gap: 22px; position: relative; }}
    .cta-price-pill {{
      background: #fef3c7; color: #92400e; border: 4px solid #d97706; border-radius: 999px;
      padding: 14px 38px; font-size: 34px; font-weight: 900; box-shadow: 0 7px 0 #92400e;
    }}
    .cta-btn {{
      position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 16px;
      background: #16a34a; color: #ffffff; border: 5px solid #0f172a; border-radius: 999px;
      padding: 28px 66px; font-size: 46px; font-weight: 900; box-shadow: 0 12px 0 #0f172a;
    }}
    .cta-url {{
      margin-top: 26px; background: #ffffff; border: 3px solid #0f172a; border-radius: 999px;
      padding: 14px 34px; font-size: 32px; font-weight: 900; color: #0f172a; box-shadow: 0 6px 0 #0f172a;
    }}
    .cta-done {{ margin-top: 18px; font-size: 28px; font-weight: 900; color: #15803d; opacity: 0; }}
    #cursor {{ position: absolute; right: 18px; bottom: -32px; width: 56px; height: 56px; z-index: 40; opacity: 0; pointer-events: none; }}
    #ripple {{
      position: absolute; left: 50%; top: 50%; width: 80px; height: 80px;
      margin-left: -40px; margin-top: -40px; border-radius: 50%; border: 6px solid #ffffff;
      opacity: 0; pointer-events: none;
    }}
    .sub-wrap {{ position: relative; width: 100%; height: 980px; display: flex; align-items: center; justify-content: center; }}
    .sub-panel {{ position: absolute; inset: 0; display: none; opacity: 0; flex-direction: column; align-items: center; justify-content: center; }}
    /* Sem backdrop-filter para evitar flicker no headless */
    #cap-wrap {{ position: absolute; left: 48px; right: 48px; bottom: 138px; height: 180px; display: flex; align-items: center; justify-content: center; z-index: 70; pointer-events: none; }}
    .cap-chunk {{
      display: none; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 18px;
      max-width: 960px; text-align: center; padding: 16px 26px; border-radius: 26px;
      background: rgba(15, 23, 42, 0.88); border: 3px solid rgba(255, 255, 255, 0.22);
    }}
    .cap-w {{ display: inline-block; font-size: 48px; font-weight: 900; line-height: 1.15; color: #ffffff; text-shadow: 0 4px 0 rgba(0,0,0,0.45); transform-origin: center center; }}
  </style>
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
</head>
<body>
  <div id="stage" data-composition-id="{htmllib.escape(comp_id)}" data-start="0" data-duration="{dur}" data-width="1080" data-height="1920">
    <audio id="master-audio" src="assets/master_audio.wav" data-start="0" data-duration="{dur}"></audio>
    <div id="top-bar-wrap"><div id="top-bar"></div></div>
    <div id="hud">
      <div class="hud-brand"><span class="hud-dot" id="hud-dot"></span><span>{brand}</span></div>
      <div class="hud-step" id="hud-step">00 / 05</div>
    </div>
    {"".join(scene_html_blocks)}
    <div id="cap-wrap">{"".join(cap_html_parts)}</div>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    tl.to("#top-bar", {{ width: "100%", duration: {dur}, ease: "none" }}, 0);

    function showScene(id, start, end, stepLabel, dotColor) {{
      tl.set(id, {{ display: "flex", opacity: 0, scale: 0.94 }}, start);
      tl.to(id, {{ opacity: 1, scale: 1, duration: 0.28, ease: "back.out(1.2)" }}, start);
      tl.call(() => {{
        document.getElementById("hud-step").textContent = stepLabel;
        document.getElementById("hud-dot").style.background = dotColor;
      }}, null, start);
      if (end < {dur} - 0.1) {{
        tl.to(id, {{ opacity: 0, scale: 0.96, duration: 0.18, ease: "power2.in" }}, end - 0.18);
        tl.set(id, {{ display: "none" }}, end);
      }}
    }}

    {chr(10).join("    " + b for b in scene_js_blocks)}

    {"".join(cap_js_parts)}

    window.__timelines = window.__timelines || {{}};
    window.__timelines["{htmllib.escape(comp_id)}"] = tl;
  </script>
</body>
</html>
"""
    out_html.parent.mkdir(parents=True, exist_ok=True)
    out_html.write_text(doc, encoding="utf-8")
    print(f"[html] {out_html} pronto | {len(chunks)} chunks | {len(words)} palavras")


# ---------------------------------------------------------------------------
# 5) CLI
# ---------------------------------------------------------------------------
def main() -> None:
    parser = argparse.ArgumentParser(description="MarcFlow Infinite Canvas Pipeline (Whisper + Audio + HTML + HyperFrames)")
    parser.add_argument("--config", type=Path, help="Caminho para o JSON de configuracao do video")
    parser.add_argument("--init-example", type=Path, help="Gera um config.json de exemplo e encerra")
    parser.add_argument("--skip-whisper", action="store_true", help="Reutiliza words.json ja existente")
    parser.add_argument("--render", action="store_true", help="Roda hyperframes lint + render ao final")
    args = parser.parse_args()

    if args.init_example:
        args.init_example.parent.mkdir(parents=True, exist_ok=True)
        args.init_example.write_text(json.dumps(EXAMPLE_CONFIG, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[init] Config de exemplo salva em {args.init_example}")
        return

    if not args.config:
        parser.error("Informe --config <arquivo.json> ou --init-example <arquivo.json>")

    cfg = json.loads(args.config.read_text(encoding="utf-8"))
    project_dir = Path(cfg["project_dir"]).resolve()
    assets_dir = project_dir / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)

    narration_wav = Path(cfg["narration_wav"]).resolve()
    words_json = project_dir / "words.json"
    master_wav = assets_dir / "master_audio.wav"
    index_html = project_dir / "index.html"

    if args.skip_whisper and words_json.exists():
        raw_words = json.loads(words_json.read_text(encoding="utf-8"))
        print(f"[whisper] Reutilizando {words_json} ({len(raw_words)} palavras)")
    else:
        raw_words = transcribe_whisper(narration_wav, words_json, cfg.get("whisper", {}))

    norm_words = normalize_words(raw_words, cfg)
    mix_audio(narration_wav, master_wav, cfg)
    build_html(norm_words, index_html, cfg)

    if args.render:
        out_mp4 = Path(cfg["output_mp4"]).resolve()
        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        fps = str(cfg.get("fps", 30))
        subprocess.run(["hyperframes", "lint", str(project_dir)], check=True)
        subprocess.run(
            ["hyperframes", "render", str(project_dir), "--output", str(out_mp4), "--fps", fps],
            check=True,
        )
        print(f"[render] MP4 exportado em {out_mp4}")


if __name__ == "__main__":
    main()
