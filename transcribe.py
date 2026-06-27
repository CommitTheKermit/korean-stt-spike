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


def load_fw_model(model_size: str):
    """faster-whisper 모델 로드. Mac은 CUDA 없음 → CPU int8(정확도 영향 적고 메모리 절약)."""
    from faster_whisper import WhisperModel

    return WhisperModel(model_size, device="cpu", compute_type="int8")


def transcribe_segments(model, audio: str):
    """faster-whisper 모델로 (start, end, text) 세그먼트 리스트를 만든다(타임스탬프 보존)."""
    segments, _info = model.transcribe(audio, language="ko", beam_size=5)
    return [(seg.start, seg.end, seg.text) for seg in segments]


def run_faster_whisper(audio: str, model_size: str) -> str:
    model = load_fw_model(model_size)
    return "".join(t for _s, _e, t in transcribe_segments(model, audio)).strip()


# === 화자 구분(speaker diarization) ===
# faster-whisper(무엇을 말했나)와 pyannote(언제 누가 말했나)를 각각 로컬에서 돌린 뒤
# 시간 겹침으로 합친다. 두 엔진 모두 로컬 추론이라 API 과금이 없다(HF 토큰도 무료).


# pyannote.audio 4.x 권장 오픈소스 파이프라인(무료/로컬). 3.1(legacy)보다 화자 카운팅·배정 개선.
DIARIZATION_MODEL = "pyannote/speaker-diarization-community-1"


def load_diarization_pipeline(hf_token: str | None = None):
    """pyannote 화자 구분 파이프라인 로드. 무겁다 - 호출부에서 캐싱 권장.

    community-1 모델 사용. HF_TOKEN 과 모델 약관 동의(1회)가 필요하다.
    """
    from pyannote.audio import Pipeline

    token = hf_token or os.getenv("HF_TOKEN")
    if not token:
        raise RuntimeError(
            "HF_TOKEN 이 없습니다. .env 또는 환경변수로 설정하세요(.env.example 참고)."
        )
    pipeline = Pipeline.from_pretrained(DIARIZATION_MODEL, token=token)
    if pipeline is None:
        # from_pretrained 가 None 을 반환하는 대표 원인: 모델 약관 미동의 또는 토큰 권한 부족.
        raise RuntimeError(
            "pyannote 파이프라인 로드 실패. HF 토큰 권한과 모델 약관 동의를 확인하세요: "
            f"https://hf.co/{DIARIZATION_MODEL}"
        )
    return pipeline


def diarize_turns(pipeline, audio: str, num_speakers=None, min_speakers=None, max_speakers=None):
    """[(start, end, speaker)] 화자 발화 구간 리스트. 화자 수를 알면 힌트로 정확도를 높인다."""
    kwargs = {}
    if num_speakers:
        kwargs["num_speakers"] = num_speakers
    else:
        if min_speakers:
            kwargs["min_speakers"] = min_speakers
        if max_speakers:
            kwargs["max_speakers"] = max_speakers
    output = pipeline(audio, **kwargs)
    # pyannote 4.x 는 DiarizeOutput 을 반환한다. exclusive_speaker_diarization 은 겹치는 발화를
    # 제거해 전사 매칭에 맞춘 Annotation. 3.x 는 Annotation 을 직접 반환하므로 getattr 로 호환.
    annotation = getattr(output, "exclusive_speaker_diarization", output)
    return [
        (turn.start, turn.end, spk)
        for turn, _track, spk in annotation.itertracks(yield_label=True)
    ]


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return max(0.0, min(a1, b1) - max(a0, b0))


def assign_speakers(segments, turns, default: str = "UNKNOWN"):
    """각 STT 세그먼트에 시간 겹침이 가장 큰 화자를 배정.

    겹치는 화자가 없으면(exclusive diarization 의 빈 구간 등) 시간상 가장 가까운
    화자로 흡수해 UNKNOWN 을 최소화한다. turns 가 비었을 때만 default 를 쓴다.
    segments: [(start, end, text)], turns: [(start, end, speaker)] → [(start, end, text, speaker)]
    """
    labeled = []
    for s, e, text in segments:
        best, best_ov = None, 0.0
        for ts, te, spk in turns:
            ov = _overlap(s, e, ts, te)
            if ov > best_ov:
                best, best_ov = spk, ov
        if best is None and turns:
            # 겹침이 전혀 없으면 세그먼트 중점에서 가장 가까운 화자 구간으로 배정
            mid = (s + e) / 2.0
            best = min(turns, key=lambda t: max(0.0, t[0] - mid, mid - t[1]))[2]
        labeled.append((s, e, text, best or default))
    return labeled


def merge_speaker_blocks(labeled):
    """연속 동일 화자 세그먼트를 한 발화 블록으로 병합 → [{speaker, start, end, text}]."""
    blocks = []
    for s, e, text, spk in labeled:
        text = text.strip()
        if not text:
            continue
        if blocks and blocks[-1]["speaker"] == spk:
            blocks[-1]["end"] = e
            blocks[-1]["text"] += " " + text
        else:
            blocks.append({"speaker": spk, "start": s, "end": e, "text": text})
    return blocks


def diarize(
    audio: str,
    model_size: str,
    num_speakers=None,
    min_speakers=None,
    max_speakers=None,
    hf_token: str | None = None,
):
    """STT + 화자 구분 통합: 화자별 발화 블록 리스트를 반환. (CLI/서버 공용)

    화자 수를 알면 num_speakers, 범위로만 알면 min/max_speakers 로 힌트를 준다.
    아무것도 안 주면 자동 추정(이 경우 화자를 과소추정할 수 있음).
    """
    model = load_fw_model(model_size)
    segments = transcribe_segments(model, audio)
    pipeline = load_diarization_pipeline(hf_token)
    turns = diarize_turns(
        pipeline,
        audio,
        num_speakers=num_speakers,
        min_speakers=min_speakers,
        max_speakers=max_speakers,
    )
    return merge_speaker_blocks(assign_speakers(segments, turns))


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


def run_diarize_cli(audio: str, model_size: str, num_speakers, min_speakers=None, max_speakers=None) -> int:
    """화자 구분 결과를 콘솔에 화자별 발화로 출력."""
    print(f"▶ STT(faster-whisper {model_size}) + 화자 구분(pyannote) 실행 중...", flush=True)
    t0 = time.time()
    blocks = diarize(
        audio,
        model_size,
        num_speakers=num_speakers,
        min_speakers=min_speakers,
        max_speakers=max_speakers,
    )
    speakers = sorted({b["speaker"] for b in blocks})
    print(f"\n{'=' * 60}")
    print(f"화자 {len(speakers)}명 · {time.time() - t0:.1f}s: {', '.join(speakers)}\n")
    for b in blocks:
        print(f"[{b['start']:6.1f}-{b['end']:6.1f}] {b['speaker']}: {b['text']}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("audio", help="음성 파일 경로 (wav/mp3/m4a 등)")
    ap.add_argument("--engines", default="fw,openai", help="쉼표구분: fw,openai")
    ap.add_argument("--reference", help="정답 텍스트 파일(있으면 CER 계산)")
    ap.add_argument("--model", default="large-v3", help="faster-whisper 모델 크기")
    ap.add_argument("--diarize", action="store_true", help="화자 구분(pyannote, 로컬) 수행")
    ap.add_argument("--num-speakers", type=int, default=0, help="화자 수(정확히 알면 지정, 0이면 자동)")
    ap.add_argument("--min-speakers", type=int, default=0, help="최소 화자 수(범위 힌트, 0이면 미지정)")
    ap.add_argument("--max-speakers", type=int, default=0, help="최대 화자 수(범위 힌트, 0이면 미지정)")
    args = ap.parse_args()

    audio = args.audio
    if not Path(audio).exists():
        print(f"[에러] 파일 없음: {audio}", file=sys.stderr)
        return 1

    if args.diarize:
        return run_diarize_cli(
            audio,
            args.model,
            args.num_speakers or None,
            args.min_speakers or None,
            args.max_speakers or None,
        )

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
