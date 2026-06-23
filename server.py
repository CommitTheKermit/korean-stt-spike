"""받아쓰기 콘솔 백엔드: 업로드된 음성을 STT 엔진(fw/openai)으로 변환해 결과를 반환한다.

transcribe.py 의 로직(run_openai/cer)을 재사용하고, faster-whisper 모델은
요청마다 재로딩하지 않도록 프로세스 단위로 캐싱한다.

실행:
    uv run server.py                 # 127.0.0.1:8000
환경변수:
    STT_FW_MODEL   faster-whisper 모델 크기 (기본 small. large-v3 등으로 변경 가능)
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

_fw_model = None


def get_fw_model():
    """faster-whisper 모델을 프로세스 단위로 한 번만 로드(첫 호출 시 다운로드)."""
    global _fw_model
    if _fw_model is None:
        from faster_whisper import WhisperModel

        size = os.getenv("STT_FW_MODEL", "small")
        _fw_model = WhisperModel(size, device="cpu", compute_type="int8")
    return _fw_model


@app.get("/api/health")
def health():
    return {"ok": True, "openai_key": bool(os.getenv("OPENAI_API_KEY"))}


@app.post("/api/transcribe")
async def transcribe_ep(
    engine: str = Form(...),
    file: UploadFile = File(...),
):
    """단일 엔진 변환. 프론트가 fw/openai 를 각각 병렬 호출한다."""
    if engine not in ("fw", "openai"):
        raise HTTPException(status_code=400, detail=f"알 수 없는 엔진: {engine}")

    suffix = Path(file.filename or "audio.webm").suffix or ".webm"
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        path = tmp.name

    try:
        t0 = time.time()
        if engine == "fw":
            model = get_fw_model()
            segments, _info = model.transcribe(path, language="ko", beam_size=5)
            text = "".join(seg.text for seg in segments).strip()
            label = "faster-whisper"
        else:
            text = tx.run_openai(path)
            label = "gpt-4o-transcribe"
        dt = time.time() - t0
        return {
            "engine": engine,
            "label": label,
            "text": text,
            "seconds": round(dt, 1),
            "chars": len(text),
        }
    except Exception as e:  # noqa: BLE001 - 클라이언트에 사유 전달
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(path)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
