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

# 모델 크기별로 로드한 인스턴스를 캐싱(여러 모델을 동시에 비교하므로 dict).
_fw_models = {}


def get_fw_model(size: str):
    """faster-whisper 모델을 크기별로 1회만 로드(첫 호출 시 다운로드)."""
    if size not in _fw_models:
        from faster_whisper import WhisperModel

        _fw_models[size] = WhisperModel(size, device="cpu", compute_type="int8")
    return _fw_models[size]


@app.get("/api/health")
def health():
    return {"ok": True, "openai_key": bool(os.getenv("OPENAI_API_KEY"))}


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

    suffix = Path(file.filename or "audio.webm").suffix or ".webm"
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        path = tmp.name

    try:
        t0 = time.time()
        if engine == "fw":
            size = model or os.getenv("STT_FW_MODEL", "large-v3")
            fw = get_fw_model(size)
            segments, _info = fw.transcribe(path, language="ko", beam_size=5)
            text = "".join(seg.text for seg in segments).strip()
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


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
