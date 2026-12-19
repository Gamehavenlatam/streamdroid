# 개발과 검증

Windows x64의 PowerShell 7 기준입니다. 저장소 루트에서 실행합니다.

## 데스크톱

Rust stable MSVC, Visual Studio C++ 빌드 도구와 Windows SDK를 설치합니다. 첫 빌드에는 Cargo 의존성 다운로드가 필요합니다. 웹 편집기 파일은 컴파일 시 EXE에 포함됩니다.

```powershell
cargo test --locked --manifest-path desktop/Cargo.toml
cargo build --release --locked --manifest-path desktop/Cargo.toml
.\desktop\target\release\streamdroid.exe
```

| 옵션 | 용도 |
| --- | --- |
| `--background` | 시작할 때 편집기 브라우저를 열지 않습니다. |
| `--local-only` | 휴대폰 포트도 루프백에만 바인딩합니다. Android 에뮬레이터에서는 10.0.2.2를 입력합니다. |
| `--test-instance` | 테스트 전용 루프백 포트 49355와 49356을 사용합니다. 모의 실행, 백그라운드, 트레이 숨김이 자동 적용됩니다. 별도 `STREAMDROID_DATA` 경로를 지정해야 합니다. |
| `--dry-run` | 동작을 검증하고 표준 오류에 기록합니다. 키 입력이나 프로그램 실행은 하지 않습니다. 테스트에 개인 데이터를 사용하지 마세요. |
| `--no-tray` | 트레이를 표시하지 않습니다. 테스트 실행용입니다. |
| `STREAMDROID_DATA` | 별도 데이터 디렉터리를 지정하는 환경 변수입니다. |

## Android

JDK 17과 Android SDK Platform 34, Build Tools 34.0.0, Kotlin 컴파일러가 필요합니다. `JAVA_HOME`과 `ANDROID_HOME`을 설정합니다. Android SDK 기본 위치는 `%LOCALAPPDATA%\Android\Sdk`입니다. 빌드 스크립트가 Gradle 배포판의 Kotlin 컴파일러를 찾거나 `KOTLIN_LIB`로 지정한 경로를 사용합니다. 첫 배포는 Gradle 7.6.1에 포함된 Kotlin 1.7.10으로 빌드했습니다.

```powershell
./android/build.ps1
# 별도 Kotlin 컴파일러가 있다면 아래와 같이 지정합니다.
./android/build.ps1 -KotlinLib "C:\kotlinc\lib"
```

`dist/StreamDroid.apk`가 만들어지고 apksigner로 검증됩니다. 코드와 공용 덱 리소스는 APK에 포함됩니다. 처음 실행하면 로컬에 `android/signing/`을 생성합니다. 이 폴더의 키와 비밀번호는 저장소에 올리지 말고 별도로 보관하세요. 업데이트하려면 기존 APK와 같은 키가 필요합니다. 직접 빌드한 앱의 키가 배포본과 다르면 기존 앱을 삭제한 뒤 다시 설치하고 페어링해야 합니다.

## 통합 테스트

Python 3 테스트는 임시 폴더와 별도 테스트 포트를 사용하며 종료 시 테스트 프로세스를 정리합니다. 기존 PC 프로그램의 포트에는 연결하지 않습니다.

```powershell
python tests/link.py downloads/StreamDroid.exe
```

편집기 자동 테스트에는 Node.js, Playwright와 Microsoft Edge가 필요합니다. 이 테스트는 덱을 변경하므로 새 임시 데이터 폴더를 사용하세요.

```powershell
npm install --no-save --no-package-lock playwright
node tests/pages.cjs
$env:STREAMDROID_DATA = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$proc = Start-Process -FilePath .\downloads\StreamDroid.exe -ArgumentList '--test-instance --no-tray' -WindowStyle Hidden -PassThru
try {
    Start-Sleep -Seconds 1
    if ($proc.HasExited) { throw 'Test server did not start.' }
    node tests/editor.cjs
    # FFmpeg가 PATH에 있다면 미디어 테스트도 실행할 수 있습니다.
    ./tests/fixtures.ps1 -OutputDir $env:STREAMDROID_DATA
    node tests/media.cjs $env:STREAMDROID_DATA
} finally {
    if (!$proc.HasExited) { $proc.Kill() }
    Remove-Item Env:STREAMDROID_DATA
}
```

## 0.2.1에서 확인한 범위

- Rust 단위 테스트 11개와 Python 연결 테스트를 통과했습니다. New 1의 항목 31개가 서로 겹치지 않고 New 2와 New 3은 항목이 없는 상태로 전송됩니다.
- 이전 두 버전의 기본 덱과 일부 항목을 수정한 덱을 별도 데이터 폴더에서 불러와 기본 페이지 교체와 편집한 동작, 미디어, 프로그램별 전환 설정의 유지를 확인했습니다.
- Edge에서 빈 페이지에 버튼 추가, 저장과 새로고침, 기본 배치 불러오기와 실행 취소를 확인했습니다. `tests/pages.cjs`는 휴대폰 화면에 모의 연결을 제공해 탭, 스와이프, 빈 페이지 안내 및 재생 버튼을 확인합니다.
- Android 14 에뮬레이터에서 0.2.0 위에 0.2.1을 설치하고 테스트용 PC 프로그램과 연결했습니다. New 1 탭에서 New 2로 이동한 뒤 화면을 밀어 New 3과 New 1로 순환하는 동작과 안내가 사라지는 것을 확인했습니다. 실물 기기에서는 검증하지 않았습니다.

## 0.2.0에서 확인한 범위

- Rust 단위 테스트 10개와 Python 연결 테스트를 통과했습니다. 승인 코드, 접근 제한, 화면비, 저장과 즉시 동기화, 오래된 덱 버전 거부, 재접속, 미디어 파일 전송과 권한 취소를 포함합니다.
- PC에서 GIF, 애니메이션 WebP, PNG, MP4, WebM을 등록하고 저장한 뒤 다시 불러오기와 미디어 포함 백업 복원을 확인했습니다. Android 14 에뮬레이터에서는 여러 시점의 화면을 비교해 애니메이션과 영상의 재생을 확인했습니다.
- Edge에서 드래그와 크기 조절, 실행 취소와 다시 실행, 복제·삭제, 페이지, 버튼 동작 변경, 저장과 새로고침, 테마 전환, 375px 너비를 확인했습니다.
- Android 14 에뮬레이터에서 Windows와 연결하고, 실제 상태 수신, 동작 전달, 레이아웃 갱신, 재접속 및 권한 해제를 확인했습니다. 개발 중 별도 테스트 프로그램의 실제 실행도 확인했습니다.
- 실물 휴대폰과 공유기를 통한 연결, 구형 Android WebView, 각 게임의 입력 호환성은 검증하지 않았습니다.
