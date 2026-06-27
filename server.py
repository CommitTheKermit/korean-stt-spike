"""받아쓰기 콘솔 백엔드: 업로드된 음성을 STT 엔진(fw/openai)으로 변환해 결과를 반환한다.

transcribe.py 의 로직(run_openai/cer)을 재사용하고, faster-whisper 모델은
요청마다 재로딩하지 않도록 프로세스 단위로 캐싱한다.

실행:
    uv run server.py                 # 127.0.0.1:8000
환경변수:
    STT_FW_MODEL   faster-whisper 모델 크기 (기본 large-v3. base/tiny 등으로 변경 가능)
    OPENAI_API_KEY gpt-4o-transcribe 사용 시 필요 (.env)
"""

import os
import tempfile
import time
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

import transcribe as tx

load_dotenv()

app = FastAPI(title="STT 받아쓰기 콘솔 API")

# 개발 편의를 위해 모든 오리진 허용(Vite proxy 를 쓰면 사실상 동일 출처).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# === DEV ONLY: idle 자동종료 (로컬 개발 편의용 - 배포 시 이 블록 전체 삭제) ===
# 안 쓰는데도 백엔드가 살아 모델(large-v3 등)을 메모리에 물고 있는 부담을 줄이려고,
# STT_IDLE_SHUTDOWN_SEC 초 동안 /api/transcribe 요청이 없으면 프로세스를 스스로 종료한다.
# 환경변수 미설정/0 이면 비활성 → 배포 환경에서 이 변수를 주지 않으면 코드가 남아 있어도 동작하지 않는다.
_idle_seconds = int(os.getenv("STT_IDLE_SHUTDOWN_SEC", "0"))
if _idle_seconds > 0:
    import signal
    import threading

    _last_activity = time.monotonic()

    @app.middleware("http")
    async def _track_activity(request, call_next):
        # 실제 사용(받아쓰기/화자구분 요청)만 활동으로 친다. health 폴링은 무시.
        global _last_activity
        if request.url.path in ("/api/transcribe", "/api/diarize"):
            _last_activity = time.monotonic()
        return await call_next(request)

    def _idle_watchdog():
        while True:
            time.sleep(15)
            if time.monotonic() - _last_activity >= _idle_seconds:
                print(f"[idle-shutdown] {_idle_seconds}s 무요청 - 백엔드 자동종료", flush=True)
                os.kill(os.getpid(), signal.SIGTERM)
                return

    threading.Thread(target=_idle_watchdog, daemon=True).start()
# === DEV ONLY END ===


# 모델 크기별로 로드한 인스턴스를 캐싱(여러 모델을 동시에 비교하므로 dict).
_fw_models = {}


def get_fw_model(size: str):
    """faster-whisper 모델을 크기별로 1회만 로드(첫 호출 시 다운로드)."""
    if size not in _fw_models:
        _fw_models[size] = tx.load_fw_model(size)
    return _fw_models[size]


# 화자 구분 파이프라인은 무거우므로(수백 MB) 프로세스 단위로 1회만 로드해 캐싱.
_diar_pipeline = None


def get_diar_pipeline():
    """pyannote 화자 구분 파이프라인을 1회 로드(첫 호출 시 모델 다운로드)."""
    global _diar_pipeline
    if _diar_pipeline is None:
        _diar_pipeline = tx.load_diarization_pipeline()
    return _diar_pipeline


async def _save_upload(file: UploadFile) -> str:
    """업로드 파일을 임시파일로 저장하고 경로를 반환(호출부가 os.unlink 책임)."""
    suffix = Path(file.filename or "audio.webm").suffix or ".webm"
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        return tmp.name


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "openai_key": bool(os.getenv("OPENAI_API_KEY")),
        "hf_token": bool(os.getenv("HF_TOKEN")),
    }


@app.post("/api/transcribe")
async def transcribe_ep(
    engine: str = Form(...),
    file: UploadFile = File(...),
    model: str = Form(""),
):
    """단일 (엔진, 모델) 변환. 프론트가 모델별로 병렬 호출한다.

    engine=fw 면 model 에 faster-whisper 모델 크기(base/large-v3/large-v3-turbo 등)를
    지정한다. 비우면 STT_FW_MODEL 환경변수(기본 large-v3)를 쓴다.
    """
    if engine not in ("fw", "openai"):
        raise HTTPException(status_code=400, detail=f"알 수 없는 엔진: {engine}")

    path = await _save_upload(file)

    try:
        t0 = time.time()
        if engine == "fw":
            size = model or os.getenv("STT_FW_MODEL", "large-v3")
            fw = get_fw_model(size)
            segs = tx.transcribe_segments(fw, path)
            text = "".join(t for _s, _e, t in segs).strip()
            label = f"faster-whisper · {size}"
        else:
            size = ""
            text = tx.run_openai(path)
            label = "gpt-4o-transcribe"
        dt = time.time() - t0
        return {
            "engine": engine,
            "model": size,
            "label": label,
            "text": text,
            "seconds": round(dt, 1),
            "chars": len(text),
        }
    except Exception as e:  # noqa: BLE001 - 클라이언트에 사유 전달
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(path)


@app.post("/api/diarize")
async def diarize_ep(
    file: UploadFile = File(...),
    model: str = Form(""),
    num_speakers: int = Form(0),
    min_speakers: int = Form(0),
    max_speakers: int = Form(0),
):
    """STT(faster-whisper) + 화자 구분(pyannote)을 로컬에서 수행해 화자별 발화 블록을 반환.

    둘 다 로컬 추론이라 API 과금이 없다. HF_TOKEN(.env) + community-1 모델 약관 동의(1회) 필요.
    화자 수를 정확히 알면 num_speakers, 범위로만 알면 min/max_speakers 로 힌트를 준다(0 이면 미지정).
    아무것도 안 주면 자동 추정(화자를 과소추정할 수 있음).
    """
    path = await _save_upload(file)
    try:
        t0 = time.time()
        size = model or os.getenv("STT_FW_MODEL", "large-v3")
        fw = get_fw_model(size)
        segments = tx.transcribe_segments(fw, path)
        pipeline = get_diar_pipeline()
        turns = tx.diarize_turns(
            pipeline,
            path,
            num_speakers=(num_speakers or None),
            min_speakers=(min_speakers or None),
            max_speakers=(max_speakers or None),
        )
        blocks = tx.merge_speaker_blocks(tx.assign_speakers(segments, turns))
        speakers = sorted({b["speaker"] for b in blocks})
        return {
            "engine": "fw+pyannote",
            "model": size,
            "blocks": blocks,            # [{speaker, start, end, text}]
            "speakers": speakers,
            "speaker_count": len(speakers),
            "seconds": round(time.time() - t0, 1),
        }
    except Exception as e:  # noqa: BLE001 - 클라이언트에 사유 전달
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(path)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
