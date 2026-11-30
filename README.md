# 🔥 FireWatch 360 — AI IoT 회전형 스마트 화재 감시 홈캠 앱 & 펌웨어

공학 캡스톤디자인 졸업작품(**ESP32-CAM + NodeMCU V3 + 다중 화재 센서 + 글루건 3단 적층 팬-틸트 모터**)을 스마트폰에서 제어하고, **Supabase**에 화재 감지 로그를 기록하는 모바일 웹앱(PWA) 및 NodeMCU 통합 펌웨어 저장소입니다.

---

## 🔌 확정 하드웨어 핀맵 (NodeMCU ESP8266)
| 부품 | NodeMCU 핀 | 비고 |
| :--- | :--- | :--- |
| **28BYJ-48 스텝모터 (ULN2003)** | `D0`, `D6`, `D7`, `D8` | 좌우 360° 회전 (0°~360° 왕복 제한) |
| **SG90 서보모터 (상하 틸트)** | `D4` | 90도 눕혀서 스텝모터 축 위 글루건 직결 |
| **불꽃 감지 센서 (DO)** | `D1` | 적외선 화염 감지 |
| **DHT11 온습도 센서 (S)** | `D2` | 실시간 온도/습도 계측 |
| **디지털 부저 (IN)** | `D5` | 화재 감지 시 현장 경보음 |
| **MQ-2 가스/연기 센서 (AO)** | `A0` | 아날로그 가스 농도 측정 |
| **HW-479 빨간불 (R, 선택)** | `D3` | 화재 경보 빨간 LED 표시 |

> ⚠️ **전류 보호 규칙**: USB 전원 구동 시 스텝모터와 서보모터를 동시에 움직이면 보드가 재부팅될 수 있어, 펌웨어(`firmware/nodemcu_firewatch/nodemcu_firewatch.ino`)에서 **반드시 한 번에 한 모터만 구동**하도록 분리해 두었습니다.

---

## 🚀 1분 만에 내 스마트폰 앱 주소 만들기 (GitHub Pages)
1. 이 GitHub 저장소 상단 메뉴 **`Settings`** → 왼쪽 **`Pages`** 클릭
2. **Branch**를 **`main`** / **`/ (root)`**로 선택 후 **`Save`** 클릭
3. 생성된 주소(`https://jeong839.github.io/ai-fire-watch-cam/`)로 접속 → 스마트폰 **홈 화면에 추가**

---

## 🗄️ Supabase 연동 방법 (3단계)
1. [Supabase](https://supabase.com)에서 새 프로젝트 생성
2. 왼쪽 **`SQL Editor`** → **`New query`**에 `supabase/schema.sql` 내용을 붙여넣고 **`Run`** 클릭
3. **`Project Settings` → `API`**에서 **Project URL**과 **anon public key**를 복사해 앱 오른쪽 위 **`⚙️ 설정`**에 입력 후 저장

---

## 📡 NodeMCU 펌웨어 및 HTTP API
* 펌웨어 파일: `firmware/nodemcu_firewatch/nodemcu_firewatch.ino`
* `WIFI_SSID`, `WIFI_PASS`만 본인 **2.4GHz Wi-Fi**로 수정해 업로드하세요.
* 제공 API (CORS 허용):
  * `GET /status` — 실시간 불꽃·가스·온습도·각도 JSON 반환
  * `GET /move?pan={0~360}&tilt={20~160}` — 좌우·상하 순차 이동
  * `GET /patrol?on=1|0` — 0°↔360° 자동 순찰 제어
  * `GET /buzzer?off=1` — 현장 부저 및 빨간 LED 해제
