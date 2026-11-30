/*
 * FireWatch 360 — NodeMCU (ESP8266) 통합 펌웨어
 * 확정 핀맵 기준:
 * - 스텝모터 (28BYJ-48 + ULN2003, 좌우 360도): D0, D6, D7, D8
 * - 서보모터 (SG90, 상하 틸트): D4
 * - 불꽃 감지 센서 (DO): D1
 * - DHT11 온습도 센서 (S): D2
 * - 디지털 부저 (IN): D5
 * - MQ-2 가스/연기 센서 (AO): A0 (※ NodeMCU A0는 최대 3.3V 입력, 모듈 출력 전압 확인 필수)
 * - HW-479 RGB LED 빨간불 (R, 선택): D3
 *
 * 안전 규칙: USB 전원 전류 부족 방지를 위해 스텝모터와 서보모터는 동시에 구동하지 않고
 *           한 번에 하나씩만 움직이도록 제어함.
 */

#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <Servo.h>
#include <DHT.h>

// ===== 1. Wi-Fi 설정 (2.4GHz 전용, 본인 공유기 정보로 변경) =====
const char* WIFI_SSID = "YOUR_2.4G_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";

// ===== 2. 확정 핀맵 =====
#define STEP_IN1 D0
#define STEP_IN2 D6
#define STEP_IN3 D7
#define STEP_IN4 D8

#define SERVO_PIN D4
#define FLAME_PIN D1
#define DHT_PIN   D2
#define BUZZER_PIN D5
#define LED_R_PIN D3
#define GAS_PIN   A0

#define DHTTYPE DHT11
DHT dht(DHT_PIN, DHTTYPE);
Servo tiltServo;
ESP8266WebServer server(80);

// 28BYJ-48 1회전(360도) 기준 약 2048 스텝 (하프스텝 기준 4096)
const int STEPS_PER_360 = 2048;
const int STEP_SEQ[4][4] = {
  {1, 0, 0, 0},
  {0, 1, 0, 0},
  {0, 0, 1, 0},
  {0, 0, 0, 1}
};

// ===== 3. 상태 변수 =====
int currentPan = 180;     // 0 ~ 360도 (초기 정면)
int currentTilt = 90;     // 0 ~ 180도 (초기 정면)
int stepPhase = 0;

bool patrolMode = false;
int patrolDir = 1;
unsigned long lastPatrolMs = 0;

bool alarmMuted = false;
bool flameDetected = false;
int gasValue = 0;
float tempC = 24.0;
float humiPct = 50.0;
unsigned long lastSensorMs = 0;

// ===== 4. 모터 제어 (전류 보호: 한 번에 하나씩만 구동) =====
void releaseStepperCoils() {
  digitalWrite(STEP_IN1, LOW);
  digitalWrite(STEP_IN2, LOW);
  digitalWrite(STEP_IN3, LOW);
  digitalWrite(STEP_IN4, LOW);
}

void movePanTo(int targetPan) {
  targetPan = constrain(targetPan, 0, 360);
  int deltaDeg = targetPan - currentPan;
  if (deltaDeg == 0) return;

  // 서보 전류 분리 후 스텝모터만 구동
  tiltServo.detach();

  long steps = (long)abs(deltaDeg) * STEPS_PER_360 / 360;
  int dir = (deltaDeg > 0) ? 1 : -1;

  for (long i = 0; i < steps; i++) {
    stepPhase = (stepPhase + dir + 4) % 4;
    digitalWrite(STEP_IN1, STEP_SEQ[stepPhase][0]);
    digitalWrite(STEP_IN2, STEP_SEQ[stepPhase][1]);
    digitalWrite(STEP_IN3, STEP_SEQ[stepPhase][2]);
    digitalWrite(STEP_IN4, STEP_SEQ[stepPhase][3]);
    delay(3);
    if (i % 50 == 0) yield(); // WDT 리셋 방지
  }

  releaseStepperCoils();
  currentPan = targetPan;
}

void moveTiltTo(int targetTilt) {
  targetTilt = constrain(targetTilt, 20, 160);
  if (targetTilt == currentTilt) return;

  // 스텝모터 코일 해제 후 서보만 구동
  releaseStepperCoils();
  tiltServo.attach(SERVO_PIN);
  tiltServo.write(targetTilt);
  delay(350);
  tiltServo.detach(); // 대기 전류 및 떨림 방지
  currentTilt = targetTilt;
}

// ===== 5. 센서 측정 및 경보 판정 =====
void readSensors() {
  // 불꽃 센서: 모듈에 따라 감지 시 LOW인 경우가 많음 (실측 후 필요 시 반전)
  flameDetected = (digitalRead(FLAME_PIN) == LOW);
  gasValue = analogRead(GAS_PIN);

  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t)) tempC = t;
  if (!isnan(h)) humiPct = h;

  bool isFire = flameDetected || (gasValue >= 450) || (tempC >= 50.0);
  if (isFire && !alarmMuted) {
    patrolMode = false; // 화재 감지 시 순찰 정지 (방향 고정)
    digitalWrite(BUZZER_PIN, HIGH);
    digitalWrite(LED_R_PIN, HIGH);
  } else {
    digitalWrite(BUZZER_PIN, LOW);
    digitalWrite(LED_R_PIN, LOW);
    if (!isFire) alarmMuted = false; // 정상 복귀 시 음소거 자동 해제
  }
}

// ===== 6. HTTP API (CORS 허용) =====
void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "*");
}

void handleStatus() {
  sendCorsHeaders();
  String json = "{";
  json += "\"flame\":" + String(flameDetected ? "true" : "false") + ",";
  json += "\"gas\":" + String(gasValue) + ",";
  json += "\"temp\":" + String(tempC, 1) + ",";
  json += "\"humi\":" + String((int)humiPct) + ",";
  json += "\"pan\":" + String(currentPan) + ",";
  json += "\"tilt\":" + String(currentTilt) + ",";
  json += "\"patrol\":" + String(patrolMode ? "true" : "false") + ",";
  json += "\"alarm\":" + String((flameDetected || gasValue >= 450 || tempC >= 50.0) && !alarmMuted ? "true" : "false");
  json += "}";
  server.send(200, "application/json", json);
}

void handleMove() {
  sendCorsHeaders();
  patrolMode = false;
  int reqPan = server.hasArg("pan") ? server.arg("pan").toInt() : currentPan;
  int reqTilt = server.hasArg("tilt") ? server.arg("tilt").toInt() : currentTilt;

  // 반드시 한 번에 하나씩 순차 구동
  if (reqPan != currentPan) movePanTo(reqPan);
  if (reqTilt != currentTilt) moveTiltTo(reqTilt);

  server.send(200, "application/json", "{\"ok\":true}");
}

void handlePatrol() {
  sendCorsHeaders();
  if (server.hasArg("on")) {
    patrolMode = (server.arg("on").toInt() == 1);
  }
  server.send(200, "application/json", "{\"ok\":true}");
}

void handleBuzzer() {
  sendCorsHeaders();
  if (server.hasArg("off") && server.arg("off").toInt() == 1) {
    alarmMuted = true;
    digitalWrite(BUZZER_PIN, LOW);
    digitalWrite(LED_R_PIN, LOW);
  }
  server.send(200, "application/json", "{\"ok\":true}");
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP_IN1, OUTPUT);
  pinMode(STEP_IN2, OUTPUT);
  pinMode(STEP_IN3, OUTPUT);
  pinMode(STEP_IN4, OUTPUT);
  releaseStepperCoils();

  pinMode(FLAME_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED_R_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(LED_R_PIN, LOW);

  dht.begin();

  // 시작 시 서보 정면(90도) 정렬
  tiltServo.attach(SERVO_PIN);
  tiltServo.write(90);
  delay(400);
  tiltServo.detach();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Wi-Fi 연결 중");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("NodeMCU IP 주소: http://");
  Serial.println(WiFi.localIP());

  server.on("/status", HTTP_GET, handleStatus);
  server.on("/move", HTTP_GET, handleMove);
  server.on("/patrol", HTTP_GET, handlePatrol);
  server.on("/buzzer", HTTP_GET, handleBuzzer);
  server.begin();
}

void loop() {
  server.handleClient();

  unsigned long now = millis();
  if (now - lastSensorMs >= 2000) {
    lastSensorMs = now;
    readSensors();
  }

  if (patrolMode && now - lastPatrolMs >= 2500) {
    lastPatrolMs = now;
    int nextPan = currentPan + patrolDir * 30;
    if (nextPan >= 360) {
      nextPan = 360;
      patrolDir = -1;
    } else if (nextPan <= 0) {
      nextPan = 0;
      patrolDir = 1;
    }
    movePanTo(nextPan);
  }
}
