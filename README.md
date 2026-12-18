# Railnote AICE Associate

개인 학습용 Python 연습실의 독립 실행 기본 틀입니다. 기존 레일노트의 다른 과목, Firebase 계정 연결, 원본 문항·지문·정답·해설·데이터·사용자 기록은 포함하지 않습니다. AICE 공식 서비스나 공식 기출문제 제공물이 아닙니다.

## 시작하기 (Windows, Python 3.12)

저장소 폴더에서 PowerShell로 실행합니다.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe api.py
```

브라우저에서 http://127.0.0.1:8766/aice/ 를 엽니다. 연결 코드 창에서 6자리 번호를 확인하고 연습실에 입력합니다. 처음에는 “등록된 문항이 없습니다” 안내가 표시됩니다. 종료는 실행 터미널의 Ctrl+C입니다. 기존 개인용 실행부가 8766 포트를 쓰고 있다면 먼저 종료한 뒤 실행하세요. 기존 프로그램을 자동으로 종료하거나 변경하지 않습니다.

머신러닝·딥러닝이 필요하면 같은 가상환경에서 `python -m pip install -r requirements-ml.txt`를 실행합니다. 기본 설치에는 TensorFlow 등이 없습니다. 표시되는 공식 문서 링크의 버전과 실제 설치 버전은 다를 수 있습니다.

## 폴더 구조

- `api.py`: 로컬 연결·자료·답안 API와 화면 제공
- `kernel_runtime.py`: 별도 Jupyter 커널에서 코드 실행
- `reference_guide.py`: 일반 Python 함수·구문 설명 생성
- `static/`: 독립 웹 화면
- `catalog.json`: 빈 문제은행. 본인이 만든 문항을 등록하는 곳
- `data/<회차번호>/`: 본인이 준비한 CSV 등
- `user-data/`: 실행 후 생성되는 답안·연결 정보·실행 작업 폴더 (공개 제외)
- `templates/question.json`: 내용 없는 문항 필드 템플릿

## 자료 등록

1. 재배포 권한이 있는 자료 또는 직접 만든 자료만 준비합니다.
2. CSV를 `data/1/파일명.csv`처럼 회차 폴더에 넣습니다. 데이터 파일명은 경로 구분자 없는 파일명만 사용합니다.
3. `catalog.json`의 categories에 `{"id":"load_merge","label":"데이터 읽기·병합","count":1}`, rounds에 `{"id":1,"title":"사용자 연습"}`를 등록합니다.
4. templates/question.json을 복사해 questions 배열 안에 넣고 빈 필드를 직접 채웁니다. 템플릿 자체는 실제 문항이 아니므로 수정 없이 등록하지 마세요.
5. 실행부를 종료하고 다시 시작한 뒤 화면을 새로고침합니다.

### 문항 필드

| 필드 | 작성 방법 |
|---|---|
| id | 고유 문자열. 회차-문항 형식 권장. 기존 답안과 연결되므로 등록 후 변경 주의 |
| round / number | 회차 번호 / 회차 내 문항 순번 (정수) |
| title / prompt | 제목 / 지문 (문자열) |
| category | categories에 등록한 id |
| files | 사용할 파일명 문자열 배열. 해당 회차 data 폴더에 있어야 함 |
| starter_code | 처음 편집기에 표시할 코드 |
| reference_code | 사용자가 직접 작성한 참고 해설 코드 |
| hint | 사용자 작성 힌트 |
| setup_ids | 독립 연습 전 실행할 앞선 문항 id 배열. 순서대로 실행 |
| setup_steps | 선택: id와 code를 가진 객체 배열. 선행 문항에서 준비 코드만 실행할 때 사용 |
| required_names / expected_names | 안내용 입력 변수명 / 결과 변수명 배열 |

CSV는 실행 때 작업 폴더로 복사됩니다. 코드에서는 `pd.read_csv("파일명.csv")`처럼 파일명으로 읽습니다. files가 빈 배열이면 데이터 파일 없이 연습할 수 있습니다. 앞선 문항에서 만든 변수가 필요하면 setup_ids를 입력하거나 setup_steps에 준비 코드를 직접 지정합니다. 순환 참조는 사용하지 마세요.

유형 타이머를 사용하려면 category id로 load_merge, visualization, cleaning, missing, features, encoding, split_scale, machine_learning, deep_learning, training, evaluation, unsupervised 중 하나를 사용합니다. 추천 시간은 자체 연습 기준입니다.

## 제공 범위와 저장

문항 등록 후 유형별 혼합 연습, 회차 순차 연습, 코드 실행·출력·중지, 변수 확인, 힌트·참고 해설, 타이머, 메모·북마크·완료/다시 풀기를 사용합니다. 자동 채점과 성적표, 계정·클라우드 동기화는 공개 기본 틀의 지원 범위에 포함하지 않습니다. 실행 성공은 정답 판정이 아닙니다.

답안은 이 PC의 user-data에 저장하며 브라우저 임시 저장도 사용합니다. 공개본은 개인용과 다른 브라우저 저장 키를 사용합니다. catalog의 examGrading과 examScoring은 추가하지 마세요. 기존 원본 전용 채점 자료는 제공하지 않습니다. 함수 정리 목록과 지문 수정 이력은 비워 두었습니다.

## 공개 전 확인

`python validate_catalog.py`로 파일 경로·문항 id·선행 문항 참조를 확인합니다. 기본 .gitignore는 data 안의 자료를 제외합니다. 본인이 만든 데이터를 함께 공개하려면 권한을 확인한 뒤 해당 파일만 명시적으로 추가하세요. 실제 문항을 catalog.json에 넣으면 Git 추적 대상이므로 그대로 공개됩니다.

user-data, .venv, 인증정보, 개인 기록, 기존 설치 ZIP/EXE를 올리지 마세요. GitHub Pages는 정적 화면만 제공하므로 Python 실행 서버를 대체하지 못합니다. 이 공개본은 로컬 실행용입니다. 기존 Firebase 프로젝트나 개인용 레일노트 서버에 연결하지 않습니다.

Python 코드는 현재 사용자 OS 권한으로 실행됩니다. OS 보안 샌드박스가 아니며 신뢰하는 코드만 실행하세요. API는 127.0.0.1에만 바인딩합니다.

## 공개 상태

이 저장소는 문항·데이터가 없는 독립 실행 기본 틀입니다. 코드 라이선스는 소유자가 선택하기 전까지 부여하지 않았습니다. 타인에게 수정·재배포 권한을 주려면 공개 전에 원하는 라이선스를 선택해 LICENSE를 추가하세요. Python 의존성은 각 프로젝트의 라이선스를 따릅니다.


