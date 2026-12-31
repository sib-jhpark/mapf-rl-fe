import { useState, useEffect } from "react";
import { Pause, Play } from "lucide-react";
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { liveCapa, ticksPerSecond } from "./experimentRun.ts";
import { lastSeekTick } from "./playback.ts";

export function clock(ticks: number, remaining = false) {
  const seconds = remaining
    ? Math.ceil(ticks / ticksPerSecond)
    : Math.floor(ticks / ticksPerSecond);
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}

type LiveMeter = {
  counts: { current: { drawn: number; received: number } };
  packetTime: string;
  skipped: number;
};
// Update the meter independently of the fleet list. Packet time is wall time,
// while ticks are simulated time. The meter counts actual draws, even at idle.
function LiveReadout({
  ko,
  counts,
  packetTime,
  skipped,
  stopped,
}: LiveMeter & { ko: boolean; stopped: boolean }) {
  const [rates, setRates] = useState<{ text: string }>();
  useEffect(() => {
    if (stopped) return;
    let { drawn, received } = counts.current;
    let start = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const scale = 1000 / Math.max(1, now - start);
      const totals = counts.current;
      const fps = Math.round((totals.drawn - drawn) * scale);
      const hz = ((totals.received - received) * scale).toFixed(1);
      setRates({ text: fps + " fps · " + hz + " Hz" });
      drawn = totals.drawn;
      received = totals.received;
      start = now;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counts, stopped]);
  const age = Math.max(0, Date.now() - Date.parse(packetTime));
  const ageText =
    age < 60000
      ? (age / 1000).toFixed(1) + " s"
      : age < 3600000
        ? Math.floor(age / 60000) + " min"
        : Math.floor(age / 3600000) + " h";
  return (
    <span
      className="oh-meter"
      title={
        ko
          ? "그리기 빈도 · 위치 수신 빈도 · 표시 중인 패킷의 발행 후 경과 시간 · 장면 내 건너뛴 tick"
          : "Draws · position packets · age of displayed packet · skipped ticks in this scene"
      }
    >
      {stopped
        ? (ko ? "고정 · " : "Paused · ") +
          new Date(packetTime).toISOString().slice(11, 19) +
          " UTC"
        : (rates?.text || "— fps · — Hz") + " · " + ageText}
      {skipped > 0 && " · ↷ " + skipped}
    </span>
  );
}

export type CapaProgress = {
  fast: boolean;
  disconnected: boolean;
  tick?: number | null;
  limit: number;
  completedJobs?: number;
};

function CapaReadout({
  ko,
  frame,
  capa,
  stopped,
}: {
  ko: boolean;
  frame?: TrainingFrame | null;
  capa: CapaProgress & { label?: string };
  stopped: boolean;
}) {
  const stats = frame && liveCapa(frame);
  const completed = capa.fast ? capa.completedJobs : stats?.completed;
  const count = (
    <span>
      {ko ? "완료" : "Completed"}{" "}
      <b>
        {completed != null && Number.isSafeInteger(completed) && completed >= 0
          ? completed
          : "—"}
      </b>
      {ko && "건"}
    </span>
  );
  return (
    <div
      className="oh-capa"
      role="group"
      aria-label={ko ? "현재 회차 지표" : "Current sample metrics"}
    >
      <strong>{capa.label}</strong>
      {capa.disconnected ? (
        <span>
          {ko ? "연결 끊김 · 갱신 중단" : "Disconnected · updates paused"}
        </span>
      ) : capa.fast ? (
        count
      ) : stats ? (
        <>
          {stopped && <span>{ko ? "화면 고정" : "Paused view"}</span>}
          <span
            className="oh-capa-rate"
            title={
              ko
                ? "이번 회차의 완료 건수를 시뮬레이션 경과 시간으로 나눈 시간당 처리량"
                : "Jobs completed per simulated hour in this sample"
            }
          >
            {ko ? "잠정 CAPA" : "Est. CAPA"}{" "}
            <b>
              {stats.hourly == null
                ? "—"
                : Math.round(stats.hourly).toLocaleString(
                    ko ? "ko-KR" : "en-US",
                  )}
            </b>
            {ko ? "건/h" : " jobs/h"}
          </span>
          <span className="oh-capa-counts">
            {count}
            <span>
              {ko ? "지원 대기" : "On hold"} <b>{stats.held}</b>
              {ko && "대"}
            </span>
          </span>
        </>
      ) : (
        <span>{ko ? "지표 대기 중" : "Waiting for metrics"}</span>
      )}
    </div>
  );
}

export type Transport = {
  capa?: CapaProgress & { label?: string };
  stopped: boolean;
  fps: number;
  speed: number;
  setSpeed: (speed: number) => void;
  pause: () => void;
  seek: (tick: number) => void;
  live?: LiveMeter;
};

type Props = Transport & {
  ko: boolean;
  frame?: TrainingFrame | null;
  clip?: Trajectory;
  deliveries?: number[];
  backend: string;
};

export function TransportBar({
  ko,
  frame,
  clip,
  deliveries,
  stopped,
  pause,
  seek,
  speed,
  setSpeed,
  live,
  capa,
  backend,
  fps,
}: Props) {
  const position = frame ?? capa;
  const playLabel = stopped
    ? ko
      ? "화면 재생"
      : "Resume view"
    : ko
      ? "화면 일시정지"
      : "Pause view";
  return (
    <div className="oh-bar" data-capa={!!capa}>
      <button
        className="oh-play"
        title={playLabel + " (Space)"}
        aria-label={playLabel}
        onClick={pause}
        disabled={!frame}
      >
        {stopped ? (
          <Play size={15} fill="currentColor" />
        ) : (
          <Pause size={15} fill="currentColor" />
        )}
      </button>
      {clip && frame ? (
        <>
          <select
            className="oh-speed"
            value={speed}
            aria-label={ko ? "재생 속도" : "Playback speed"}
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            {[0.5, 1, 1.5, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          <div className="oh-timeline">
            {deliveries?.map((tick, i) => (
              <i
                key={i}
                style={{ left: (100 * tick) / clip.periodTicks + "%" }}
              />
            ))}
            <input
              type="range"
              aria-label={ko ? "재생 시점" : "Timeline"}
              aria-valuetext={clock(frame.tick)}
              min={0}
              max={lastSeekTick(clip)}
              step={0.1}
              value={frame.tick}
              onChange={(e) => seek(Number(e.target.value))}
            />
          </div>
        </>
      ) : (
        <progress
          aria-label={ko ? "장면 진행률" : "Scene progress"}
          max={position?.limit ?? 1}
          value={position?.tick ?? 0}
        />
      )}
      <b className="oh-elapsed">
        {position?.tick != null ? (
          <>
            {clock(position.tick)} <span>/ {clock(position.limit)}</span>
          </>
        ) : (
          "—"
        )}
      </b>
      {capa ? (
        <CapaReadout ko={ko} frame={frame} capa={capa} stopped={stopped} />
      ) : (
        <>
          {live && <LiveReadout ko={ko} stopped={stopped} {...live} />}
          <span className="oh-gpu">
            {backend}
            {clip && !stopped && fps > 0 && " · " + fps + " fps"}
          </span>
        </>
      )}
    </div>
  );
}
