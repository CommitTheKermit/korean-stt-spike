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

## OpenAI 키 설정 (gpt-4o-transcribe)

```bash
cp .env.example .env
# .env 를 열어 OPENAI_API_KEY 를 채운다. .env 는 .gitignore 에 포함되어 커밋되지 않는다.
```

## 주의

- `sample.wav` 는 macOS TTS 로 만든 **합성음**이라 매우 깨끗하다. 파이프라인 동작 확인용일 뿐,
  실제 마이크 녹음 품질의 상한선으로만 참고할 것. 정직한 검증은 **실사용 환경에서 직접 녹음한 음성**으로 한다.
- 로컬 faster-whisper 는 CPU(int8)로 동작하므로 느리다. 속도가 필요하면 GPU 또는 API 를 쓴다.
