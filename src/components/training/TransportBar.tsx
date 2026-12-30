import { useState, useEffect } from "react";
import { ChevronDown, Pause, Play } from "lucide-react";
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { lastSeekTick } from "./playback.ts";

export function clock(ticks: number, remaining = false) {
  const seconds = remaining ? Math.ceil(ticks / 10) : Math.floor(ticks / 10);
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

export type Transport = {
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
  expanded: boolean;
  deliveries?: number[];
  backend: string;
};

export function TransportBar({
  ko,
  frame,
  clip,
  expanded,
  deliveries,
  stopped,
  pause,
  seek,
  speed,
  setSpeed,
  live,
  backend,
  fps,
}: Props) {
  const playLabel = stopped
    ? ko
      ? "화면 재생"
      : "Resume view"
    : ko
      ? "화면 일시정지"
      : "Pause view";
  const details = ko
    ? "학습 설정과 평가 결과"
    : "Training settings and results";
  return (
    <div className="oh-bar">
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
          max={frame?.limit ?? 1}
          value={frame?.tick ?? 0}
        />
      )}
      <b className="oh-elapsed">
        {frame ? (
          <>
            {clock(frame.tick)} <span>/ {clock(frame.limit)}</span>
          </>
        ) : (
          "—"
        )}
      </b>
      {live && <LiveReadout ko={ko} stopped={stopped} {...live} />}
      <span className="oh-gpu">
        {backend}
        {clip && !stopped && fps > 0 && " · " + fps + " fps"}
      </span>
      {!expanded && (
        <button
          className="oh-details"
          aria-label={details}
          title={details}
          onClick={() => {
            const title = document.getElementById("training-title");
            title?.focus({ preventScroll: true });
            title?.scrollIntoView({ block: "start" });
          }}
        >
          <span>{ko ? "학습 설정" : "Training"}</span>
          <ChevronDown size={15} />
        </button>
      )}
    </div>
  );
}
