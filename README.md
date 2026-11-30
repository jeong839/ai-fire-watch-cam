# 🔥 FireWatch 360 — AI IoT 회전형 스마트 화재 감시 홈캠 앱

공학 캡스톤디자인 졸업작품(**ESP32-CAM + NodeMCU V3 + 다중 화재 센서 + 회전 모터**)을 스마트폰에서 제어하고, **Supabase**에 화재 감지 로그를 기록하는 모바일 웹앱(PWA)입니다.

---

## ✨ 주요 기능
1. **실시간 카메라 뷰어**: `ESP32-CAM` 스트리밍(`http://172.30.1.77:81/stream`) 표시 + 기기 연결 전 **데모 시뮬레이션 모드** 지원
2. **360° Pan / 180° Tilt 방향 제어**: 전선 꼬임 방지를 위한 `0°~360°` 왕복 제한, 원형 방향 패드, 자동 순찰 토글
3. **3중 화재 센서 대시보드**: 불꽃 감지, `MQ-2` 가스/연기(ppm), `DHT11` 온도/습도 실시간 표시
4. **현장 경보 & 긴급 대응**: 현장 부저 끄기, 화재 시뮬레이션 테스트, 119 긴급 신고 버튼
5. **Supabase 실시간 로그 기록**: 화재/주의/제어 이벤트를 `fire_logs` 테이블에 자동 저장

---

## 🚀 1분 만에 내 스마트폰 앱 주소 만들기 (GitHub Pages)
1. 이 GitHub 저장소 상단 메뉴 **`Settings`** 클릭
2. 왼쪽 메뉴 **`Pages`** 클릭
3. **Branch**를 **`main`** / **`/ (root)`**로 선택하고 **`Save`** 클릭
4. 1분 뒤 상단에 생성되는 주소(`https://jeong839.github.io/ai-fire-watch-cam/`)로 스마트폰에서 접속 → **홈 화면에 추가**하면 앱처럼 실행됩니다!

---

## 🗄️ Supabase 연동 방법 (3단계)
1. [Supabase](https://supabase.com)에서 새 프로젝트 생성
2. 왼쪽 **`SQL Editor`** → **`New query`**에 이 저장소의 `supabase/schema.sql` 내용을 붙여넣고 **`Run`** 클릭
3. **`Project Settings` → `API`**에서 **Project URL**과 **anon public key**를 복사해, 앱 오른쪽 위 **`⚙️ 설정`**에 입력하고 저장!

---

## 📡 NodeMCU HTTP 제어 API 규격 (하드웨어 연동 시)
앱에서 버튼을 누르면 설정된 NodeMCU IP로 아래 요청을 보냅니다:
- 방향 이동: `GET /move?pan={0~360}&tilt={0~180}`
- 자동 순찰: `GET /patrol?on=1` 또는 `/patrol?on=0`
- 부저 끄기: `GET /buzzer?off=1`
