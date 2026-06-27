# korean-stt-spike

한국어 STT(음성 → 텍스트) 품질을 실제 프로젝트 착수 전에 검증하기 위한 실험 하네스.
같은 음성을 여러 엔진에 넣고 결과 / 소요시간 / CER(문자오류율)을 나란히 비교한다.

> 목적: "녹음 → STT → 검수본 → 요약본" 파이프라인을 만들기 전에, STT가 한국어를 얼마나 잘 받아쓰는지 먼저 확인.

## 비교 대상 엔진

| 키 | 엔진 | 성격 |
|---|---|---|
| `fw` | faster-whisper (large-v3) | 무료 / 로컬 / 오프라인 |
| `openai` | gpt-4o-transcribe | 유료 / API / 설치 간편 |

## 요구사항

- Python 3.12 (uv 로 관리)
- `ffmpeg` (오디오 변환용)
- `gpt-4o-transcribe` 사용 시 OpenAI API 키

## 설치

```bash
uv sync
```

## 사용법

```bash
# 무료 엔진만 (키 불필요, 첫 실행 시 large-v3 모델 ~3GB 다운로드)
uv run transcribe.py sample.wav --engines fw --reference reference.txt

# 두 엔진 동시 비교
uv run transcribe.py 내음성.m4a --engines fw,openai --reference 정답.txt
```

`--reference` 로 정답 텍스트를 주면 CER(문자오류율)을 계산한다. 정답이 없으면 생략 가능하며,
그 경우 사람이 직접 결과 텍스트를 눈으로 비교한다. 결과는 `out/` 에 엔진별로 저장된다.

## 화자 구분 (누가 언제 말했는지)

여러 사람이 말한 음성을 화자별 발화로 나눈다. STT(faster-whisper, "무엇을 말했나")와
화자 구분(pyannote, "언제 누가 말했나")을 **둘 다 로컬에서** 돌린 뒤 시간 겹침으로 합친다.
두 엔진 모두 로컬 추론이라 **API 과금이 없다.**

```bash
# 화자 수를 정확히 알면 --num-speakers
uv run transcribe.py 회의.m4a --diarize --num-speakers 2
# 범위로만 알면 --min/max-speakers (예: 4~6명)
uv run transcribe.py 회의.m4a --diarize --min-speakers 4 --max-speakers 6
```

> **자동 추정(아무 옵션 없이)은 화자를 과소추정하는 경향이 있다.** 짧게 끼어드는
> 단역을 메인 화자로 흡수하기 때문이다. 화자 수를 알면 위 옵션으로 지정하는 게 정확하다.

출력은 `[시작-끝] SPEAKER_00: ...` 형태의 화자별 발화다. 웹 백엔드에는 `POST /api/diarize`
엔드포인트로 동일 기능이 있다(`multipart`: `file`, 선택 `model`/`num_speakers`/`min_speakers`/`max_speakers`).

설정(1회, 모두 무료):

1. `.env` 에 `HF_TOKEN` 추가 (HuggingFace [read 토큰](https://huggingface.co/settings/tokens))
2. [`pyannote/speaker-diarization-community-1`](https://hf.co/pyannote/speaker-diarization-community-1)
   모델 페이지에서 "Agree" 약관 동의

> 모델은 pyannote.audio 4.x 권장 오픈소스 파이프라인 `community-1` 을 쓴다(무료/로컬).
> 유료 클라우드(`precision-2`)는 쓰지 않는다. Mac 은 CUDA 가 없어 CPU 로 동작하므로 느리다.

## OpenAI 키 설정 (gpt-4o-transcribe)

```bash
cp .env.example .env
# .env 를 열어 OPENAI_API_KEY 를 채운다. .env 는 .gitignore 에 포함되어 커밋되지 않는다.
```

## 웹 받아쓰기 콘솔 (녹음 + 모델 비교 UI)

CLI 외에, 브라우저에서 녹음/업로드하고 여러 STT 모델을 나란히 비교하는 웹 콘솔이 있다.
백엔드(FastAPI)는 `transcribe.py` 로직을 재사용한다.

```bash
# 터미널 1 - 백엔드 (기본 모델 large-v3)
uv run server.py
# 터미널 2 - 프론트
cd web && npm install && npm run dev
```

- 녹음(브라우저 마이크) 또는 오디오 파일 업로드 → 모델 선택 → 동시 변환 → 비교 탭에서 결과/소요시간/CER 대조
- 비교 대상 faster-whisper 모델은 UI에서 선택(기본 base/large-v3/large-v3-turbo)
- 백엔드 기본 모델은 `STT_FW_MODEL` 환경변수로 변경: `STT_FW_MODEL=base uv run server.py`
- 요약 단계는 아직 예시(mock)이며, STT 연동 다음 단계로 LLM 요약을 붙일 예정

## faster-whisper 모델 비교 (sample.wav 기준)

같은 음성(`sample.wav`)을 모델별로 변환한 결과. 정답은 `reference.txt`, CPU(int8) 환경.

| 모델 | 소요시간 | CER | 비고 |
|---|---|---|---|
| base | 1.8초 | 14.08% | "대비 정확도가"→"대비정화 또가", "마일스톤"→"마일 수도" 등 실제 오인식 |
| large-v3 | 16.0초 | 7.04% | 표기 차이 1곳 외 정답과 일치 |
| large-v3-turbo | 36.1초 | 7.04% | large-v3 와 출력 텍스트 동일 |

- **CER 7.04% 의 정체**: large 계열 두 모델은 정답과 딱 한 군데, 정답의 "십오 퍼센트"를 "15%"로
  받아쓴 부분만 다르다. CER 은 글자 단위라 `십오퍼센트`(5자)↔`15`(2자) 차이가 오류로 잡힌 것이고
  나머지 문장은 정확하다. 즉 large 계열의 실질 정확도는 매우 높다.
- **속도 역전(turbo 36s > large-v3 16s)**: turbo 의 속도 이점은 주로 GPU 에서 드러난다. CPU(int8)
  환경에서는 이점이 없거나 역전될 수 있다. 1회 측정이라 변동 가능.
- **채택**: 이 프로젝트는 CPU 로컬 도구이므로 기본 모델을 **large-v3** 로 둔다(품질·속도 균형이
  가장 좋았다). GPU 배포/대량 처리가 필요해지면 그때 turbo 를 재평가한다.
- 단, 위 수치는 짧고 깨끗한 합성음 1개 기준이다. 확정 전 **실사용 난이도의 음성(긴 회의·잡음)**
  으로 한 번 더 비교할 것.

## 주의

- `sample.wav` 는 macOS TTS 로 만든 **합성음**이라 매우 깨끗하다. 파이프라인 동작 확인용일 뿐,
  실제 마이크 녹음 품질의 상한선으로만 참고할 것. 정직한 검증은 **실사용 환경에서 직접 녹음한 음성**으로 한다.
- 로컬 faster-whisper 는 CPU(int8)로 동작하므로 느리다. 속도가 필요하면 GPU 또는 API 를 쓴다.
