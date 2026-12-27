import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts
import numpy as np
import soundfile as sf

VOICE = "en-US-AndrewNeural"
RATE = "+0%"

SCENES = [
    {
        "id": "s1_hook",
        "text": "Okay, real talk. Most AI data tools promise to replace your whole data team. This one doesn't.",
        "lead_in": 0.35,
        "tail_out": 0.45,
    },
    {
        "id": "s2_problem",
        "text": "You just have a CSV file, a deadline, and zero desire to Google 'how to handle missing values' for the hundredth time.",
        "lead_in": 0.15,
        "tail_out": 0.40,
    },
    {
        "id": "s3_upload",
        "text": "So here's Omnix. Drop in a CSV or Excel file, or click a sample dataset like Titanic or Churn. It automatically checks your rows, column types, and what's missing.",
        "lead_in": 0.15,
        "tail_out": 0.40,
    },
    {
        "id": "s4_chat",
        "text": "Then chat with it. Under the hood, we keep it honest and simple: your dataset summary, plus fifteen curated ML guides. Ask what features matter, or why a model fits.",
        "lead_in": 0.15,
        "tail_out": 0.40,
    },
    {
        "id": "s5_notebook",
        "text": "Pick your target column, hit generate, and Omnix builds a real Jupyter notebook. Markdown explanations, Python code, previewed right in your browser, with up to ten versions to compare and download.",
        "lead_in": 0.15,
        "tail_out": 0.45,
    },
    {
        "id": "s6_cta",
        "text": "And honestly? You still run the code yourself, locally or in Colab. Up to ten free projects. Zero credit card. Give it a spin at omnix dot easelabs dot in.",
        "lead_in": 0.20,
        "tail_out": 1.80,
    },
]

OUT_DIR = Path(__file__).parent / "audio"
OUT_DIR.mkdir(parents=True, exist_ok=True)
SR = 48000


async def synthesize_scene(scene: dict) -> dict:
    mp3_path = OUT_DIR / f"{scene['id']}.mp3"
    wav_path = OUT_DIR / f"{scene['id']}.wav"

    words = []
    for attempt in range(4):
        try:
            words = []
            comm = edge_tts.Communicate(
                text=scene["text"],
                voice=VOICE,
                rate=RATE,
            )
            with open(mp3_path, "wb") as f:
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        f.write(chunk["data"])
                    elif chunk["type"] == "WordBoundary":
                        words.append(
                            {
                                "text": chunk["text"],
                                "offset": round(chunk["offset"] / 10_000_000, 3),
                                "duration": round(chunk["duration"] / 10_000_000, 3),
                            }
                        )
            if mp3_path.stat().st_size > 1000:
                break
        except Exception as e:
            if attempt == 3:
                raise
            print(f"  Retry {attempt + 1} for {scene['id']}: {e}")
            await asyncio.sleep(1.5)

    # Convert to 48kHz mono WAV and trim tiny trailing encoder silence
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(mp3_path),
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-af",
            "highpass=f=70,acompressor=threshold=-20dB:ratio=2.4:attack=10:release=120",
            str(wav_path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    data, _ = sf.read(wav_path)
    # Trim leading/trailing near-silence while keeping natural breath
    abs_d = np.abs(data)
    thresh = 0.008
    nz = np.where(abs_d > thresh)[0]
    if len(nz) > 0:
        pad_start = max(0, nz[0] - int(0.05 * SR))
        pad_end = min(len(data), nz[-1] + int(0.12 * SR))
        trim_shift = pad_start / SR
        data = data[pad_start:pad_end]
        sf.write(wav_path, data, SR)
        for w in words:
            w["offset"] = round(max(0.0, w["offset"] - trim_shift), 3)

    audio_dur = len(data) / SR
    return {
        "id": scene["id"],
        "text": scene["text"],
        "wav": str(wav_path),
        "audio_duration": round(audio_dur, 3),
        "lead_in": scene["lead_in"],
        "tail_out": scene["tail_out"],
        "scene_duration": round(scene["lead_in"] + audio_dur + scene["tail_out"], 3),
        "words": words,
    }


async def main():
    manifest = {"voice": VOICE, "sample_rate": SR, "scenes": []}
    cursor = 0.0
    parts = []

    for scene in SCENES:
        print(f"Synthesizing {scene['id']}...")
        info = await synthesize_scene(scene)
        info["start"] = round(cursor, 3)
        info["end"] = round(cursor + info["scene_duration"], 3)
        manifest["scenes"].append(info)

        lead = np.zeros(int(round(info["lead_in"] * SR)), dtype=np.float32)
        wav, _ = sf.read(info["wav"], dtype="float32")
        tail = np.zeros(int(round(info["tail_out"] * SR)), dtype=np.float32)
        parts.extend([lead, wav, tail])
        cursor += info["scene_duration"]

    full_vo = np.concatenate(parts)
    vo_out = OUT_DIR / "voiceover.wav"
    sf.write(vo_out, full_vo, SR)

    manifest["total_duration"] = round(len(full_vo) / SR, 3)
    manifest_path = OUT_DIR / "vo_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2))
    print(f"Done! Total VO duration: {manifest['total_duration']}s -> {vo_out}")
    for s in manifest["scenes"]:
        print(
            f"  {s['id']:12s}: {s['start']:6.2f}s -> {s['end']:6.2f}s "
            f"(dur {s['scene_duration']:.2f}s, {len(s['words'])} words)"
        )


if __name__ == "__main__":
    asyncio.run(main())
