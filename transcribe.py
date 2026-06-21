"""STT 비교 하네스: 같은 음성을 faster-whisper(로컬) + gpt-4o-transcribe(OpenAI)에 넣고 결과를 나란히 비교한다.

사용:
    uv run transcribe.py <audio> [--engines fw,openai] [--reference ref.txt] [--model large-v3]

- faster-whisper: 무료/로컬. 첫 실행 시 모델(large-v3 ~3GB) 다운로드.
- gpt-4o-transcribe: OPENAI_API_KEY 환경변수(.env) 필요.
- --reference 를 주면 정답 텍스트와의 CER(문자오류율)을 계산한다(정답이 있을 때만 의미 있음).
"""

import argparse
import os
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def normalize(s: str) -> str:
    """CER 계산용 정규화: 공백/문장부호 제거, 소문자화."""
    import re

    return re.sub(r"[\s\W_]+", "", s).lower()


def cer(hyp: str, ref: str) -> float:
    """문자 오류율 = 편집거리 / 정답 길이 (정규화 후)."""
    h, r = normalize(hyp), normalize(ref)
    if not r:
        return float("nan")
    # Levenshtein (pure python)
    prev = list(range(len(r) + 1))
    for i, ch in enumerate(h, 1):
        cur = [i]
        for j, rc in enumerate(r, 1):
            cost = 0 if ch == rc else 1
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost))
        prev = cur
    return prev[-1] / len(r)


def run_faster_whisper(audio: str, model_size: str) -> str:
    from faster_whisper import WhisperModel

    # Mac은 CUDA 없음 → CPU int8. (정확도 영향 적고 메모리 절약)
    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, info = model.transcribe(audio, language="ko", beam_size=5)
    return "".join(seg.text for seg in segments).strip()


def run_openai(audio: str, model: str = "gpt-4o-transcribe") -> str:
    from openai import OpenAI

    if not os.getenv("OPENAI_API_KEY"):
        raise RuntimeError("OPENAI_API_KEY 가 없습니다. .env 또는 환경변수로 설정하세요.")
    client = OpenAI()
    with open(audio, "rb") as f:
        r = client.audio.transcriptions.create(model=model, file=f, language="ko")
    return r.text.strip()


ENGINES = {
    "fw": ("faster-whisper", run_faster_whisper),
    "openai": ("gpt-4o-transcribe", run_openai),
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("audio", help="음성 파일 경로 (wav/mp3/m4a 등)")
    ap.add_argument("--engines", default="fw,openai", help="쉼표구분: fw,openai")
    ap.add_argument("--reference", help="정답 텍스트 파일(있으면 CER 계산)")
    ap.add_argument("--model", default="large-v3", help="faster-whisper 모델 크기")
    args = ap.parse_args()

    audio = args.audio
    if not Path(audio).exists():
        print(f"[에러] 파일 없음: {audio}", file=sys.stderr)
        return 1

    reference = None
    if args.reference and Path(args.reference).exists():
        reference = Path(args.reference).read_text(encoding="utf-8").strip()

    out_dir = Path("out")
    out_dir.mkdir(exist_ok=True)
    base = Path(audio).stem

    results = {}
    for key in [e.strip() for e in args.engines.split(",") if e.strip()]:
        if key not in ENGINES:
            print(f"[경고] 알 수 없는 엔진: {key} (건너뜀)", file=sys.stderr)
            continue
        label, fn = ENGINES[key]
        print(f"\n{'=' * 60}\n▶ {label} 실행 중...", flush=True)
        t0 = time.time()
        try:
            if key == "fw":
                text = fn(audio, args.model)
            else:
                text = fn(audio)
        except Exception as e:
            print(f"[실패] {label}: {e}", file=sys.stderr)
            continue
        dt = time.time() - t0
        results[label] = (text, dt)
        (out_dir / f"{base}.{key}.txt").write_text(text, encoding="utf-8")
        print(f"⏱  {dt:.1f}s   ({len(text)}자)")
        print(f"📝 {text}")
        if reference is not None:
            print(f"📊 CER: {cer(text, reference) * 100:.2f}%  (정답 대비)")

    print(f"\n{'=' * 60}\n요약")
    for label, (text, dt) in results.items():
        line = f"- {label}: {len(text)}자, {dt:.1f}s"
        if reference is not None:
            line += f", CER {cer(text, reference) * 100:.2f}%"
        print(line)
    print(f"\n결과 저장: {out_dir.resolve()}/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
