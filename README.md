# MAPF-RL FE

```text
model-based Reinforcement Learning을 AGV, AMR 로봇의 path finding에 적용하는 repository입니다.
중앙 서버에서 제어하는 것보다 분산형으로 각각의 에이전트로서 MAPF를 풀어보고자 합니다.
현재, 산업용 로봇의 스펙 향상으로 충분히 가능하며, 강화학습의 결과인 policy는 단순 분포함수 이기 때문에 로봇 내부에서 큰 연산이 필요 없습니다.
어떻게 강화학습 환경을 구축해서 state, action의 space를 줄이고, transition probabilty를 어떤 함수로 계산할 것인지에 대한 아이디어는 비공개 입니다.
현재 아이디어 단계에 있고, 실증은 하지 못했습니다.
궁금하신 분은 jhpark@alumni.kaist.ac.kr로 연락 주시면 감사하겠습니다.
```

## 웹 화면

각 화면은 개별 URL로 직접 접속할 수 있으며 새로고침과 브라우저 뒤로/앞으로 이동을 지원한다.
상단 메뉴 링크는 새 탭으로도 열 수 있다.

| 화면          | 경로          |
| ------------- | ------------- |
| 운영          | `/operations` |
| 오더          | `/orders`     |
| 시나리오      | `/scenarios`  |
| 정책          | `/policies`   |
| 이벤트        | `/events`     |
| 속도 프로파일 | `/motion`     |

`/`와 알 수 없는 경로는 운영 화면을 표시한다. 정적 호스팅 서버는 화면 경로 요청에
`index.html`을 반환해야 한다. 저장소의 Nginx 설정과 Vite 개발 서버는 이를 지원한다.

운영(Operations) 화면 — Fixture 10Hz 모드의 예시 데이터로 맵과 로봇 함대, 작업 큐를 표시한다.

![MAPF-RL 운영 화면: 창고 맵, 로봇 함대 상태, 작업 큐](docs/images/operations-fixture.png)

## 전체 로컬 환경 실행 (Docker Compose)

파일 감시 없는 로컬 운영용 실행은 Infra의 `compose.production.yaml`을 함께 사용한다.
정적 FE 빌드를 Nginx로 제공하며 자세한 실행·복귀 방법은
[Infra README](../mapf-rl-infra/README.md#로컬-운영용-fe-파일-감시-없음)를 따른다.

Sibling 저장소가 같은 parent 아래 있고 Infra `.env`의 DB/Redis 설정이 준비되어 있으면:

```sh
cd ../mapf-rl-infra
docker compose up -d
scripts/smoke-test.sh
```

최초 실행은 이미지를 빌드하고 PostgreSQL/Redis health → Core migration·seed → API/Planner →
FE/Simulator 순서로 시작한다. 초기 빌드에는 네트워크 접근과 시간이 필요하다.
`http://127.0.0.1:5173`을 열면 로그인 없이 기본 **Live WS** 모드로 연결한다.
`warehouse-robot-1`이 준비되면 목표 **column 14, row 8**로 Order를 만든다.
시작은 **column 4, row 2**이며 재시작 후에는 저장된 checkpoint를 복원한다.

맵은 Fixture 10Hz와 같은 **32×20, 1m/cell 창고**다. Core의
`scripts/warehouse-map.json`이 원본이며 `scripts/contracts.py generate`/`check`가 FE JSON 복사본을
동기화/검사한다. Fixture의 가상 로봇·Order·이벤트는 Live 환경에 주입하지 않는다.
실제 Core Planner와 Simulator가 로봇 한 대를 운용한다.

코드 변경 후에는 `docker compose up -d --build`, 로그는
`docker compose logs --tail=100 core planner simulator fe`로 확인한다.
`docker compose stop` 또는 `docker compose down`은 데이터를 유지한다.
**`down --volumes`를 실행하지 않는다.** 기존 7×5 데모 상태도 그대로 보존한다.

DB/Redis는 Core 전용 네트워크에 있고 FE/Simulator는 별도 client 네트워크에서 Core에만 연결한다.
모든 host 포트는 `127.0.0.1`에 바인딩한다. 컨테이너용 local 인증도 Host/Origin/session/CSRF를
검증하며 `local` profile에서만 허용된다. 기본 client subnet은 `172.30.50.0/24`이며 충돌 시
Infra `.env`의 `MAPF_DEMO_SUBNET`을 변경한다. 이 구성은 운영 배포용이 아니다.

Pepper, Simulator credential, spool/checkpoint는 서로 구분된 named volume에 보존된다.
DB와 credential/pepper를 함께 유지해야 한다. 기존 파일을 지우거나 checkpoint를 삭제해 복구를
우회하지 않는다. API 재시작 후 로컬 browser session은 다음 snapshot 요청에서 자동 갱신된다.

MAPF-RL operator interface다. Core의 versioned REST/WebSocket contract만 사용하며 PostgreSQL이나
Redis에 직접 접근하지 않는다.

현재 React/Vite operator UI는 Fixture 10Hz와 Live WS 연결을 지원한다.
Core canonical contract의 generated TypeScript representation과 drift 검증을 포함한다. 상세 기준은 [FE 설계서](docs/DESIGN.md)와
[시스템 아키텍처](../mapf-rl-docs/ARCHITECTURE.md)를 따른다.

```bash
npm ci
npm run format:check
npm run typecheck
npm run contracts:check
npm test
```

### Robot-to-node commands

Select a connected, safe idle robot, then click a node in either Canvas or the
accessible list to open Yes/No confirmation inside the node inspector. Only Yes
submits an order; No preserves the robot and node information. Core's station catalog determines optional
PICK/PLACE/CHARGE actions; legacy Simulator capability cannot execute these actions.
Node clicks without a robot still inspect the node. The task queue displays server
progress and failures, and retries uncertain submissions with the same requestId.
New Order also uses the inline task queue form so the map remains visible.
Fixture mode supports movement previews; station actions require a supporting live Simulator.

### Local Live robot provisioning

로컬 Compose fleet runtime이 연결되면 로봇 목록의 **로봇 추가**에서 시작 셀을
좌표 입력 또는 지도 선택으로 지정할 수 있다. 정상 상태 보고 후 `READY`가 되면
snapshot을 갱신하고 새 로봇을 선택한다. 응답 유실에는 같은 `requestId`로 재시도하며,
실행 실패 사유는 화면에 남고 같은 로봇 ID로 재시도할 수 있다. Fixture·운영 환경,
삭제·자동 배차는 지원 범위에 포함되지 않는다. 인증 정보는 FE에 전달하지 않는다.

## 배터리 및 자동 충전

배터리 소모와 30% 이하 자동 충전을 지원한다. 진행 중인 작업은 완료한 뒤 충전하며 새 일반 작업은 제한한다. Core가 사용 가능한 충전소에 기존 CHARGE Order를 배정하고 Simulator가 80%까지 충전한다. 0%에서는 안전 정지하며 운영자 복구가 필요하다. 충전소가 없거나 점유 중이면 기다리고 재평가한다. 자세한 계약과 제한은 [Live WS 기능 현황](../mapf-rl-docs/LIVE-WS-CAPABILITIES.md#3-배터리-로직)을 참고한다.

### 거리 기반 자동 배차

Live `POST /api/v1/orders/auto-assign` (`auto-assignment 1.0.0`)은 가용 로봇의 Manhattan 거리 상위 최대 5대 중 A\* 경로 길이가 가장 짧은 로봇을 선택한다. 이동·PICK·PLACE·CHARGE를 지원하며 확정 robotId와 Order 결과를 반환한다. 같은 requestId로 재시도하고, 후보가 모두 도달 불가능하면 NO_ASSIGNABLE_ROBOT으로 실패한다. 선택된 작업은 기존 MAPF 예약을 거친다. Core → FE 순으로 적용하며 DB migration은 없다.

### 오더 큐와 운반 웨이브

Live 새 오더와 맵 노드 명령은 Core 큐에 등록한다. 로봇이 바쁘거나 연결이 끊겨 있어도 지정
작업을 등록할 수 있고, Core가 실행 직전에 가용성과 안전 상태를 검증한다. 오더 탭의
`운반 작업 / 웨이브`에서 PICK·PLACE station과 자동/지정 로봇을 선택한다. 행 하나는 운반 작업,
여러 행은 최대 100개 작업의 웨이브로 제출한다. 큐 상세에서 대기 사유, 단계, 실행 오더와
웨이브 완료·취소·보류 수를 확인할 수 있다. 화물이 남아 보류되면 같은 로봇의 PLACE 작업으로
복구한다. 불확실한 제출은 같은 requestId로 재시도한다. Fixture 모드에는 운반 웨이브를 제공하지 않는다.

### 일반 상태 telemetry

Core 소유 `telemetry 1.0.0` 계약과 `/ws/v1/telemetry` (`mapf.telemetry.v1`)를
`GET /api/v1/capabilities`로 협상한다. 일반 위치·배터리 보고는 200ms, 물리·안전 tick은
100ms다. 일반 보고는 별도 `telemetrySequence`, Redis TTL 15초, `PROJECTION` ACK를 사용하고
PostgreSQL 기록과 durable spool을 만들지 않는다. Redis 유실 후 최신 Simulator 보고로 복구한다.
주문·완료·취소·안전·station 전이는 선행 durable 상태 보고와 기존 ACK/spool을 유지한다.
telemetry 연결 단절 또는 3초 ACK 부재는 Simulator hold를 유발하며 최신 ACK와 기존 안전
조건 확인 후 재개한다. FE는 두 순번을 독립 관리하고 연결 유실 시 stale·snapshot 복구를 한다.
FE는 일반 보고를 로봇별 최신값으로 모아 100ms마다 한 번에 반영한다. 한 묶음에 로봇 ID 인덱스를
한 번 만들고 상태 배열을 최대 한 번 복사한다. 주문과 안전 이벤트의 전달 경로는 유지한다.
미지원 Core는 legacy DB 보고 경로를 사용하며 Redis 장애는 자동 fallback 사유가 아니다.
일반 상태 DB sampling은 없다. 이전 이미지·저장 볼륨은 배포와 rollback 시 보존한다.

### PLACE departure buffers

Core's buffer catalog is authoritative. The map and robot panels show reserved/occupied
berths and departure status from independent `BUFFER_STATE` snapshot/event entities.
Types are generated from Core's buffer schema; regenerate through Core's contracts script.
Deploy this consumer with the updated Core/Planner. `tests/buffers.test.mjs` checks
catalog validation, topology, duplicate handling and telemetry reconciliation.

### Passage waiting

Core-generated `TrafficWait` (`traffic-control 1.0.0`) is adapted from snapshots
and live robot reports. The robot inspector displays normal passage waiting and
blocking robot IDs while retaining `EXECUTING` / `WAIT`. A fresh report without the
field clears the wait. Motion preview times are explicitly estimates and do not
provide motion permission. Deploy with the matching Core and Simulator.

## 맵 렌더링 부하

격자·그래프 맵은 데이터, 선택, 레이어, 테마, 확대·이동 또는 화면 크기가
바뀔 때만 그리며 최대 30 FPS로 제한한다. 연속 갱신은 최신 상태로 합친다.
변화가 없으면 렌더링 예약을 종료하고, 숨겨진 탭에서는 그리기를 중단한다.
탭 복귀 시 최신 상태를 다시 그리며 통신·경고 처리는 계속 유지한다.
픽셀 배율에 따른 해상도는 유지하고 실제 정수 픽셀 크기가 바뀔 때만
캔버스 크기를 재설정한다. 격자 맵의 FPS는 실제 그린 횟수이며, 변화가
600ms 이상 없으면 `유휴`로 표시한다. 10Hz 데이터에서 10 FPS는 정상이다.

성능 비교는 동일 브라우저·화면 크기·픽셀 배율·맵·로봇 수에서 수행한다.
Fixture의 스트림 정지/재개로 정지·이동 조건을 맞추고 탭 숨김도 비교한다.
변화 없는 상태는 반복 그리기 0회, 이동은 최대 30 FPS, 숨김은 그리기 0회가
기준이다. 실제 GPU 사용률은 운영체제 계측으로 별도 측정해야 하며 FPS 감소를
GPU 절감률로 해석하지 않는다.

## Live 메가 맵

Core snapshot의 맵과 station/buffer catalog를 그대로 사용한다. 메가 맵은 revision 2에서 66×40으로
확장됐다. 기존 revision 1을 사용하는 환경은 64×40을 유지한다. Live 선택기는 현재 맵의 실제 크기를
표시하며 fixture `mega-100`을 선택하지 않는다. 메가 맵·station·buffer JSON 복사본은 Core 계약 생성기로 관리한다.
로봇 추가 UI의 후보 셀은 참고 정보이며 Core 검증과 Simulator 안전 검사를 통과해야 생성이 완료된다.
현재 초기 10대만 기동하며 추가 90대의 Live 검증은 수행하지 않았다.

## Live 맵 드롭다운

같은 FE 주소에서 표준(32×20)·메가(66×40)를 선택한다. Core가 기존 맵의 Simulator·Planner·Retention을
정지한 뒤 대상 맵을 초기화하고 활성화한다. 한 번에 하나의 맵만 실행한다.

확인 창을 승인하면 **대상 맵의 오더·작업 이력·예약·적재·실행 상태를 삭제**한다.
맵별 등록 로봇(ID·설정·수동 추가·등록 위치)은 보존하며 초기 배터리·빈 적재 상태로 시작한다.
현재 맵 재선택은 아무 동작도 하지 않는다. 전환 중 화면 조작을 차단하며 완료 후 snapshot·스트림·캐시를 새로 연결한다.

Core 소유 계약은 `local-map-control 1.0.0`이며 consumer 타입은 계약 생성기로 관리한다.
전환 실패 시 정지 상태와 재시도 화면을 유지한다. 이전 환경 로그인 주소로 이동하는 기능은 제거했다.

맵 세대가 바뀌면 이전 요청·재시도 목록과 제출 잠금을 정리한다. 같은 맵으로 돌아와도 이전 세대의
요청은 재시도하지 않는다. 맵 제어 조회의 통신 오류에서는 화면과 Fixture 사용을 유지하고 Live 쓰기만
차단하며 자동으로 연결을 재확인한다. 맵 제어 조회는 5초 안에 응답하지 않으면 연결 오류로 처리한다.

## 로컬 정책 학습 모니터

**정책**(`/policies`)에서 **FC-100 시연**, **시연 · 36대**, **실시간**, **DEV 재생**을 선택한다.
학습이 진행 중이면 실시간으로 열리고, 대기 중이면 FC-100 시연으로 열린다.
FC-100은 120 × 100 m의 1 m 격자에서 팔레트 AMR 20대(P), 이동랙 AMR 40대(M), 분류 AGV 40대(G)를 표시한다.
2D 관제의 기본 화면은 로봇 주행 구역과 남북 컨베이어 끝 약 5 m를 보여 준다.
축소하면 입출고장과 트럭까지 보인다. **화면 맞춤**을 누르면 기본 시점으로 돌아온다.
R1·R4·R5·R8에는 고층랙 사이로 폭 2 m의 양끝이 열린 복도를 구역당 4개씩 둔다.
R9·R12는 북쪽 AGV, 남쪽 AMR 대기 구역이다. R10·R11에는 작업자가 각각 2명씩 있다.
AMR은 작업자 바로 아래에 팔레트와 상자를 내려놓는다. 작업자는 옆 작업대에서 AGV 도착 후 바코드를 찍고 바로 위 인수점 두 곳 중 배정된 차량에 싣는다.
설계 JSON v5의 각 작업대는 두 인수점 목록 `pickups`를 제공하며 연속 주문은 `pickup`으로 사용할 지점을 지정한다.
AGV 전용 충전기는 분류 구역 양쪽에 3개씩 있다. 팔레트 4개와 이동랙 6개는 보관 구역 양쪽에 둔다.

**화면 설정 → 시연 장면 이동**에서 박스 인계, 회수, 충전, 입고와 출하 장면을 선택한다.
검색창에 `G017`을 입력하고 Enter를 누르면 R10b에서 상자를 받는 AGV를 추적한다.
**맵 및 시나리오 JSON 저장**은 FC-100 설계와 별도 실험용 S0–S5의 입력을 내보낸다.
140초 시연은 고정된 경로를 반복한다. 시연과 JSON 저장은 운영 지도나 Core 학습 설정을 변경하지 않는다.
두 시연 모두 학습 지표에 포함되지 않는다.

기본 화면은 **2D 관제**다. **2D**, **2D 관제**, **3D** 버튼으로 화면을 전환한다. 지원하지 않는 환경을 선택하면 현재 화면을 유지하고 안내를 표시한다.
개편된 FC-100 시연과 사용자 맵은 2D 관제만 지원한다. 기본 제공 실험 맵은 일반 2D도 지원하며, 전체 격자가 4,096칸 이하이면 3D도 지원한다.
**시연 HUD**는 기본으로 켜져 있다. 지도나 HUD 카드에 마우스를 올리면 반투명 카드가 나타나고, 상단 도구 모음이나 사이드바로 옮기면 사라진다.
키보드로 지도와 HUD를 조작하는 동안에도 카드가 표시된다.
왼쪽 위에는 미니맵, 왼쪽 아래에는 선택한 로봇 상태, 오른쪽 위에는 함대 요약과 그 아래 남은 시간이 표시된다.
오른쪽 아래에는 카메라 버튼이 있다. 터치로 조작할 때는 HUD가 계속 표시된다.
눈 아이콘, `H` 또는 **화면 설정 → 시연 HUD**로 전환해도 지도 크기와 시점은 유지된다.
상단 지표와 사이드바까지 숨기려면 **화면 설정 → 지도만 보기**를 선택한다. `Esc`로 돌아온다.

실시간 계기에서 fps는 초당 브라우저 그리기 횟수, Hz는 수신한 새 위치 패킷 수다.
발행 후 경과 시간은 초·분·시간으로 표시한다. ↷는 현재 장면에서 생략한 tick 수다.
실제 GPU 완료 시간과 병행 학습 처리량은 따로 측정한다.

사이드바의 **실험**에서 **CAPA 측정**과 **MBRL 학습**을 전환한다. 기종별 대수, 주행 설정, 장면 시간과 주문 시드를 공유한다. 측정 반복 횟수는 CAPA에만 적용한다. MBRL 학습에서 **최대 학습 반복**과 **에피소드 시간(초)**을 지정한다. **고급 학습 설정**의 난수 시드는 CAPA 주문 시드와 공유한다. 시연 중에는 해당 기본 맵으로 연결된다. 소규모 학습·평가는 이 구성에서 로봇을 뽑고, 연속 주문 평가는 전체 편성을 사용한다. 기본 맵의 **공통 학습 열기**에서 기존 단일 기종 학습에 접근할 수 있다.

**연속 랜덤** 방식으로 CAPA를 측정한다. 첫 주문은 미리보기와 같다. 로봇이 목적지에 도착하면 해당 기종의 이동 구역과 일방통행을 고려해 다음 목적지를 무작위로 배정한다. 작업 지점이 부족하면 이동 가능한 바닥을 후보에 포함한다. 회차별 시드와 로봇별 주문 순서는 알고리즘 간에 동일하다. 측정 반복 횟수는 서로 다른 초기 배치와 주문 순서로 장면을 실행하는 횟수다. 기존 왕복 측정은 이력에서 확인할 수 있으며 새 측정의 집계와 재사용에서 제외한다.

측정 중에는 하단 재생바에서 알고리즘과 회차, 잠정 CAPA, 완료 건수, 지원 대기 대수를 확인한다. 잠정 CAPA는 이번 회차에서 완료한 건수를 시뮬레이션 경과 시간으로 나눠 시간당 처리량으로 환산한 값이다. 화면을 일시정지하면 지표도 고정되고 측정은 계속된다. 고속 모드에서는 회차와 진행 시간 옆에 현재 회차의 완료 건수만 표시한다. 위치 표시와 녹화는 생략한다. 측정이 끝나면 알고리즘별 표에서 최종 평균을 확인한다.

CAPA 장면 시간과 맵 학습 에피소드 시간은 1초 이상 정수로 입력하며 기본값은 300초다. 더 긴 시간도 지정할 수 있다. R5의 정책 계산은 최대 3,000틱을 내다본다. 장시간 실험에서 재생 파일을 남기지 않으려면 고속 모드를 사용한다.

맵 학습의 예상 에피소드 수는 서버가 제공하는 첫 반복, 이후 반복, 반복당 추가 수집 한도로 계산한다. 최대 6회 설정에서 기본 495개와 추가 최대 108개를 수집한다. 초기 기준 평가 G0와 정책 평가는 계산에서 제외한다. 학습이 일찍 끝나면 실제 수집량이 줄어들 수 있다. 진행 화면은 현재 학습 반복과 이전까지 채택한 정책을 구분한다.
DEV 평가는 반복 양보 정책(Yield)으로 시작한다. 각 후보의 처리량 차이는 같은 실행에서 직전까지 채택된 정책을 기준으로 계산한다.
각 반복 결과를 펼치면 비교 기준과 CAPA 차이, 지원 요청 및 양보 지표를 확인할 수 있다.
**CAPA 측정**에서 MBRL과 오프라인 비교군 11종을 단독 또는 함께 선택한다. 현재 맵 버전의 최근 채택 정책을 사용하며, 채택 이력이 없으면 최근 완료된 학습의 마지막 세대를 참고용으로 표시한다. 정책이 없으면 **학습하기**를 눌러 학습으로 이동한다. 학습 후 **CAPA 측정으로 이동**을 누르면 표시된 정책이 선택된다. 상세 벤치마크에서는 다른 세대도 선택할 수 있다.
**로봇 구성**에서 기종별 대수를 입력한다. 0대인 기종은 제외하며 총 2~100대까지 설정할 수 있다. FC-100은 팔레트 20대, 이동랙 40대, 분류 AGV 40대로 시작한다. 물류센터는 저상형 24대, 컨베이어 4대, 고층 랙 8대로 시작한다. **기본값**으로 현재 맵의 초기 구성을 복원한다.
**속도(m/s)**에 기종별 최고 속도를 0.1~3.0 범위에서 입력한다. 속도를 변경하면 기준 속도에 대한 비율로 가속도·감속도·저크를 자동 계산한다. **상세 주행 설정 → 수동 조정**을 켜면 세 값을 직접 바꿀 수 있고 이후 속도를 변경해도 세 값이 유지된다. 체크를 해제하면 자동 계산값으로 돌아간다. 실험 설정은 운영 로봇에 전송되지 않는다.

속도는 실험용 가정값이다. 두 기본 맵에서는 기종별 작업 위치와 이동 구역을 구분한다. 별도 기종 정보가 없는 맵에서는 여섯 기종이 같은 통로와 작업 지점을 공유한다.
표에는 현재 맵 버전, 기종별 대수와 주행 설정, 장면 시간, 주문 시드, 측정 반복 횟수에 맞는 결과가 표시된다. **이전 측정 조건**으로 설정을 복원할 수 있다. 반복 횟수를 직접 고르기 전에는 해당 맵의 최근 연속 랜덤 측정 횟수를 사용한다. 현재 버전의 결과가 없으면 조건이 같은 이전 측정값에 **이전 버전**을 표시한다. 이 값은 참고용이며 해당 알고리즘을 선택해 실행하면 새로 측정한다.
평균 CAPA(건/h)와 표본분산은 최근 성공한 측정의 주문별 처리량으로 계산한다. 주문 표본이 한 개면 분산은 표시하지 않는다. **실측**은 같은 주문 구성에서 저장값 재사용을 제외한 성공 횟수다.
학습이 실행 중이면 상단에서 중단을 요청할 수 있다. 연결 끊김과 수신 지연은 화면 상단에 표시한다.
상단의 완료 건수는 시연에서는 하역 시점, 실험에서는 Core가 기록한 `jobs`의 합계다.
실시간에는 기록 간격이 일정하지 않아 속도를 추정하지 않는다.

**2D 관제**는 운영 관제와 같은 지도 헤더와 설비 기호를 쓴다. FC-100은 원으로 이동랙, 둥근 사각형으로 분류 AGV, 오각형으로 팔레트 로봇을 표시한다. 36대 시연의 지도, 범례, 기종 필터와
로봇 목록에서 원은 저상형, 둥근 사각형은 컨베이어, 오각형은 고층 랙 로봇이다.
지도 화살표와 목록의 나침반은 동쪽 0°, 북쪽 90°, 서쪽 180°, 남쪽 270°를 기준으로 회전한다.
시연에서 옆으로 주행하는 컨베이어·고층 랙 로봇은 이동 방향을 표시하고 정차 중에는 도착 방향을 유지한다.
실시간·DEV 재생에서는 기록된 로봇 방향을 표시한다.
파란색은 빈 차 또는 일반 운용, 초록색은 운반·하역, 주황색은 충전,
빨간색과 느낌표는 지원 대기다. 두 배 이상 확대하면 저상형 리프트 발판, 컨베이어 롤러,
고층 랙 포크와 마스트, 화물의 형태를 볼 수 있다. 작업 중인 차량이 동시에 이동할 수 있으므로 두 집계는 겹친다.
확인할 수 없는 값은 대시로 표시한다. 우측 로봇 패널은 경계선을 끌거나 경계선에 포커스를 두고
좌우 방향키로 조절한다. 작은 화면에서는 로봇 패널 버튼으로 하단 목록을 연다.

시연 HUD를 꺼도 왼쪽 위에는 **지도 가이드**, 오른쪽 위에는 확대 배율, 재생 중 FPS와 로봇 기종 범례가 표시된다.
주황색 위쪽 화살표는 상차, 하늘색 아래쪽 화살표는 하차, 번개는 충전소, 보라색 점선은 대기 위치다. 설비에 마우스를 올리면 설명이 표시된다.
운영 화면의 2D와 그래프에서는 오른쪽 위에서 관제 기호를 확인할 수 있다.

**2D 관제**에서 통로나 설비를 누르면 노드 종류, 격자 좌표, 실제 위치와 복사 가능한 지도별 노드 ID가
표시된다. 물류센터 시연에서는 충전 기종과 사용 상태, 컨베이어 입출고 방향, 고층 랙 작업 단수도
확인할 수 있다. 로봇과 번호표를 누르면 차량이 먼저 선택된다. 지도에 키보드 포커스를 두고
Enter를 누르면 중앙 노드가 선택된다. 방향키로 이웃 노드를 살펴보고 Esc로 닫는다.
정책 화면의 노드 조회는 로봇에 이동 명령을 보내지 않는다.

휠·두 손가락으로 확대하고 드래그로 이동한다. 추적 중 드래그하면 그 위치에서 추적을 해제한다.
목표 지점과 이동 궤적은 선택 차량에 적용한다.
궤적은 시연·DEV에서 현재 시각까지 최대 5초, 실시간에서는 수신한 연속 위치 구간만 그린다.
번호를 숨겨도 선택 차량과 지원 대기 표시는 남는다.

| 조작                                   | 동작                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 시연 HUD 미니맵, 우측 로봇 목록, ← / → | 대상 선택과 추적. 미니맵은 북쪽이 위이며 마름모는 선택한 로봇의 목표다.                                           |
| 로봇 클릭 / 더블클릭                   | 로봇 선택 / 추적                                                                                                  |
| 로봇 목록                              | 번호로 검색하고 결과가 한 대일 때 `Enter`로 추적한다. 시연에서는 기종별로, 실시간에서는 지원 대기별로 필터링한다. |
| 요약의 지원 대기 버튼                  | 누를 때마다 다음 지원 대기 로봇을 추적한다.                                                                       |
| `F` / `I`                              | 추적 전환 / 로봇 번호 표시                                                                                        |
| `H` / `Esc`                            | 시연 HUD 전환 / 열린 패널, 전체화면 또는 지도만 보기 닫기                                                         |
| 화면 설정                              | 30·60 FPS 목표, 시연의 운반 종류별 장면 이동                                                                      |
| 시간 막대                              | 시연과 DEV 기록에서 원하는 시점으로 이동 후 정지. 마름모는 선택한 로봇의 시연 하역 시점이다.                      |
| `Space` / 배속 선택                    | 재생·일시정지 / 시연·DEV 재생 속도 0.5×, 1×, 1.5×, 2×. 실시간 화면을 고정해도 학습은 계속된다.                    |

가려진 차체는 흰색으로, 선택한 차체는 황색으로 표시한다. 지원 대기는 적색과 경고 기호로 구분한다.
화면을 숨기거나 지도를 벗어나면 그리기를 멈춘다. 일시정지 중에도 카메라 조작과 창 크기 변경은 반영한다.
36대 시연의 60 × 38 m 바닥은 중앙 운반 구역과 외곽 입출고선, 고층 랙 통로, 충전 구역을 연결한다.
기존 26 × 14 m 구역의 좌표와 목표는 동쪽으로 17 m 이동한다. 남쪽 순환 구역은 북쪽으로 10 m,
북쪽 순환 구역은 14 m 이동해 중앙 통로를 확보한다. 실시간과 DEV에는 Core에서 받은 지도와 위치를 그대로 사용한다.
[창고 모델과 재질 출처](public/models/warehouse/SOURCES.txt)는 프로젝트에 포함한다.

[화면 비교와 렌더링 측정 결과](docs/policy-monitor/README.md)에서 같은 시점의 2D·3D 화면과 화질 검증 조건을 확인할 수 있다.

기본 **자동**은 재생 프레임 간격에 따라 내부 해상도와 그림자 해상도를 조절한다.
**높음**은 상세 모델과 4096 그림자, **균형**은 원거리 간소화와 2048 그림자,
**성능**은 경량 차체와 1024 그림자를 사용한다. 성능 모드에서 추적 재생 중에는 내부 렌더링을
최대 36만 화소로 줄이고, 일시정지하면 최대 85만 화소로 복원한다. 목표 FPS는 30 또는 60의
상한이며 장치에 따라 실제 값이 달라진다. 전체 시점이 고정되면 균형·성능 모드의 120만 화소 이하
화면에서 건물과 고정 설비의 색과 깊이를 다시 사용한다.
개발 서버의 `/tests/training-browser.html?quality=performance&seconds=30`에서 960 × 540 화면의
전체·현장 시점별 그리기 간격과 브라우저가 제공하는 JS 힙 사용량을 측정할 수 있다.
기본 비교에는 기존 24대 기록과 20·30·100대 합성 위치를 쓴다. **36대 물류센터**와 컨베이어 AMR 추적은
`/tests/training-browser.html?scene=center&quality=performance&frames=10&backend=webgl`에서 확인한다.
같은 장면을 비교할 때는 `?quality=performance&frames=10&backend=webgl`을 사용한다.
이 모드에서는 32초부터 85ms 간격의 같은 위치를 그린다. 장치가 끊기면 측정 결과를 폐기한다.
실제 GPU 메모리나 학습 성능을 나타내는 수치는 아니다.

[집계와 화면 해석](../mapf-rl-core/docs/local-mbrl/v0.0.0.1/LIVE-TRAINING.md#관전-hud)과
`tests/observer.test.mjs`에서 화물과 지원 대기 상태, 반복과 되감기 동작을 확인할 수 있다.

- **물류센터 시연**은 학습을 시작하지 않고 182.8초마다 반복된다. **화면 설정 → 시연 장면 이동**에서
  컨베이어 입고·출고, 고층 랙 적치·피킹, 자동 충전, 대차·이동식 랙·팔레트를 선택할 수 있다.

  - 60 × 38 m 지도 아래쪽의 **입고 컨베이어** 네 곳에서 외부 상자를 받는다.
    위쪽의 **출고 컨베이어** 네 곳에서 외부로 출고한다. 각 라인은 외벽을 통과해
    직각으로 꺾이며 외부 끝에서 실내 끝까지의 이송 거리는 20 m 또는 25 m다.
  - AMR 01–24는 Rust로 기록한 저상형 차량 경로를 두 번 돈다. 중앙 충전 통로를 확보하기 위해
    위아래 순환 구역을 벌렸다. 기록의 두 주기를 연결할 때 같은 화물의 위치와 소유 차량을 유지한다.
  - AMR 25–28은 컨베이어와 인계대 사이를 오간다. 높이 0.78 m의 롤러 데크에서 정차 중에
    상자를 주고받는다. 기존 녹화의 흡착식 상자 이동은 사용하지 않는다.
  - AMR 29–36은 남쪽 인계대에서 상자를 받아 7.2 m 높이의 6단 랙에 적치한다. 같은 통로의
    두 차량이 4–6단의 적치와 피킹을 번갈아 맡고 북쪽 인계대로 상자를 보낸다.
  - 중앙 충전 구역의 **충전기 10대**는 저상형(L1–4) 4대, 컨베이어형(CV1–2) 2대, 고층 랙용(HB1–4) 4대다.
    2D 관제에서 충전소를 누르면 충전기 번호와 사용 상태를 확인할 수 있다.
    저상형은 빈 차 상태로 모서리에서 제자리 회전할 때 바닥 패드를 이용한다. 외곽 차량은 지정 기종의
    충전기에 빈 차로 정차한 동안만 시연용 잔량이 오른다. 한 충전기는 여러 대가 번갈아 이용한다.
  - 한 주기에 상자 8개가 입고되고 8개가 출고된다. 완료 건수는 중앙 하역 144회와 외곽 인계·적치
    32회의 합이다. 상자 하나가 입고에서 출고까지 여러 작업을 거친다.

  [MiR250 모델과 라이선스](public/models/training-amr.txt)를 함께 배포한다.
  [시연 원본과 생성 방법](../mapf-rl-core/scripts/training_preview.py)으로 만든
  `public/models/preview-24.json`을 검증한 뒤 [물류센터 시연](src/components/training/centerDemo.ts)을 합성한다.
  시연은 학습·평가·운영 명령과 분리된다.

- **실시간**으로 보려면 로컬 Infra에서 `training` 프로필을 활성화한다.
  **새 학습 시작**을 확인하면 별도 워커가 실행한다. 기본 설정은 연속 주문 평가 20대와 최대 학습 반복 6회다.
  약 250 ms마다 새 위치와 직전 최대 12 tick을 한 번에 조회한다. 같은 장면의 인접한 기록
  사이에서만 이동과 회전을 보간한다. 빠른 학습에서는 최신 구간으로 건너뛸 수 있다.
  수신이 끊기면 마지막 위치에서 멈춘다. 일시정지 시 표시 중인 위치를 고정하고 재개하면
  최신 위치를 사용한다. 탭을 닫아도 학습은 계속된다. **학습 중단**은 현재 실행 ID만 대상으로 한다.
- **DEV 재생**은 30대 이하 실험에서 세대별로 끝까지 기록한 첫 연속 주문 평가를 보여준다.
  초기 정책은 0번이다. 후보 번호는 채택 여부와 별개다. 재생은 마지막 tick에서 멈춘다.
- 1칸은 1m이고 가상 시간은 tick당 100ms다. 소형 평가와 경험 수집은 장면마다
  대수가 다르다. 가치 계산 중에는 정책표별 계산 깊이를 표시한다.
- Core의 로컬 전용 `local-training 1.0.0` REST 계약을 사용한다. 실시간 관전에서만
  `GET /api/v1/local-training?motion=1`로 1.1.0 이력을 요청한다. 이전 API나 워커가
  이력을 제공하지 않으면 최신 위치만 그린다. `tests/live-playback.test.mjs`는
  이력 검증, 20·24·30·100대 표시 시계, 수신 공백과 장면 교체를 다룬다.
  [원본 예시](../mapf-rl-core/docs/local-mbrl/v0.0.0.1/live-training.example.json)를
  변경할 때 FE의 `src/contracts/fixtures/live-training.example.json`도 갱신한다.
  `tests/local-training.test.mjs`가 예시, 좌표, 순서, CSRF를 검증한다.

## License

Original project materials are covered by the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Third-party materials retain their own terms.

This license covers only this repository. The MAPF-RL Core is licensed separately.

### 맵별 오프라인 실험

정책 화면 상단 왼쪽 **현재 맵** 카드에서 시연 맵 이름과 선택한 실험 맵의 이름·버전을 확인한다. 공통 학습의 실시간 표본과 DEV 재생은 장면 이름을 표시한다. 로봇 지표 옆 **맵 선택 · 제작**에서 기존 맵을 선택하거나 2D 관제 편집기로 새 맵을 저장한다. 사용자 맵은 실시간·재생도 2D 관제 전용이다. 운영 맵을 전환하지 않는다. 선택한 맵의 **학습 설정** 패널에서 평가 대수, 최대 시도, 장면 시간, Seed와 자동 비교를 설정하고 학습을 시작한다. **학습 · 비교 · 이력**의 정책 학습 탭과 설정값을 공유한다. 시연 화면의 학습 설정은 기존 공통 학습용이다. 시작 위치와 작업 지점이 부족하면 실행 전 첫 주문 목록에서 별표로 표시된 위치를 확인한다. 연속 주문은 두 지점을 오가며 한쪽에 도착할 때마다 한 건을 센다.

**정책 학습**에서 학습 후 11종 비교를 켜거나 **알고리즘 비교**에서 개별·선택·전체 실행한다. 고속 모드는 위치와 재생 기록을 끈다. **실행 이력**에서 같은 맵 버전의 결과와 재생 기록을 연다. 학습 정책이 채택되지 않으면 마지막 후보를 참고용으로 표시한다. 공통 R5.3 학습은 시연 화면의 기존 학습 설정에서 시작한다.

Core의 실험 API와 DB 마이그레이션, training 프로필의 새 워커가 필요하다. 지도 JSON은 contractVersion 1.0.0, resolutionMeters 1, name, 북쪽 행부터 나열한 rows로 구성한다. 바닥은 `.`, 벽은 `#`, 작업점은 `W`, 시작 방향은 `^ > v <` 중 하나로 표시한다. 보관랙(`R`)은 보라색 선반, 이동랙(`M`)은 청록색 바퀴 달린 선반, 고층랙(`H`)은 파란색 다단 선반이다. 실험에서는 세 종류 모두 통행을 막는다. 새 기호를 사용할 때는 Core와 학습기를 함께 갱신한다.

2D 관제는 시연과 실험에서 같은 설비 기호와 지도 가이드를 사용한다. FC-100 v2와 물류센터의 격자가 시연 설계와 일치하면 컨베이어, 충전기, 작업대 등도 같은 위치에 표시한다. 통로를 수정하면 격자에 명시된 기호만 그린다. 설비 표시는 실험의 배차, 충전 상태, 로봇 기종이나 이동 경로를 바꾸지 않는다.
