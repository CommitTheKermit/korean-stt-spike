---
name: run-dev
description: stt-spike 로컬 개발 서버(백엔드 FastAPI + 프론트 Vite)를 함께 띄운다. 백엔드는 idle 자동종료(기본 5분 무요청 시)를 켜서 실행하므로 안 쓰면 메모리를 비운다. 사용자가 "앱 실행", "개발 서버 띄워", "백엔드/프론트 실행", "/run-dev" 같은 표현을 쓰면 발동.
---

# run-dev: stt-spike 로컬 개발 서버 실행

백엔드(FastAPI, `127.0.0.1:8000`)와 프론트(Vite, `5173`)를 함께 띄운다.
프론트의 `vite.config.js`가 `/api` 요청을 `127.0.0.1:8000`으로 프록시하므로, 사용자는 프론트 주소(`http://localhost:5173`)만 열면 된다.

## 실행 절차

1. **백엔드** (프로젝트 루트에서, 백그라운드 실행):
   ```bash
   STT_IDLE_SHUTDOWN_SEC=300 uv run server.py
   ```
   - `STT_IDLE_SHUTDOWN_SEC=300`: 5분간 `/api/transcribe` 요청이 없으면 백엔드가 자동종료된다(개발 편의용, 메모리 절약). 값을 바꾸면 시간이 바뀐다. 이 기능은 `server.py`의 `# === DEV ONLY ===` 블록이며 배포 시 삭제 대상이다.
   - 첫 실행 시 large-v3 모델(~3GB)을 내려받으므로 시간이 걸린다. 빠르게 띄우려면 `STT_FW_MODEL=base`를 추가한다:
     `STT_IDLE_SHUTDOWN_SEC=300 STT_FW_MODEL=base uv run server.py`
   - `gpt-4o-transcribe`(openai 엔진)를 쓸 거면 `.env`에 `OPENAI_API_KEY`가 있어야 한다.

2. **프론트** (백그라운드 실행):
   ```bash
   cd web && npm install && npm run dev
   ```
   - `npm install`은 최초 1회만 필요. 이미 `node_modules`가 있으면 생략하고 `npm run dev`만 실행해도 된다.

3. 백엔드 health(`http://127.0.0.1:8000/api/health`)가 뜨고 Vite가 `5173`을 잡으면, 사용자에게 **http://localhost:5173** 접속을 안내한다.

## 주의

- 백엔드는 5분 무요청 시 자동종료된다. 그 뒤 다시 쓰려면 이 스킬을 다시 실행해 백엔드를 띄운다(모델 재로딩이 필요해 첫 요청이 느릴 수 있다).
- 두 서버 모두 백그라운드로 띄우고, 로그에서 포트 바인딩/에러를 확인한다. 포트(8000/5173)가 이미 사용 중이면 기존 프로세스를 확인한 뒤 안내한다.
- 종료는 각 백그라운드 프로세스를 중단하면 된다.
