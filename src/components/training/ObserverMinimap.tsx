import { memo, useMemo } from "react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { labYaw, planPoint, trainingBounds } from "./geometry.ts";
import { isCenterFrame } from "./centerDemo.ts";
import {
  beltEnd,
  beltStart,
  centerZones,
  inbound,
  outbound,
} from "./centerLayout.ts";

type Props = {
  frame: TrainingFrame;
  slot: number;
  select: (i: number) => void;
  ko: boolean;
};

const amber = "#e9b936",
  red = "#cc4037";
export const ObserverMinimap = memo(function ObserverMinimap({
  frame,
  slot,
  select,
  ko,
}: Props) {
  const { free, robots } = frame;
  const center = isCenterFrame(frame) ? frame : undefined;
  const { map, cells } = useMemo(() => {
    const map = trainingBounds(free);
    const cells = free
      .map(([x, y]) => {
        const p = planPoint(map, x, y);
        return `M${Math.round(p.x - 0.5)} ${Math.round(p.y - 0.5)}h1v1h-1Z`;
      })
      .join("");
    return { map, cells };
  }, [free]);

  const { widthCells: w, heightCells: h } = map;
  const scale = Math.min(1.2, Math.max(0.36, w / 26, h / 14));
  const focused = robots[slot] ? slot : 0;
  const goal = planPoint(map, ...robots[focused].goal);
  const points = robots.map(({ x, y }) => planPoint(map, x, y));

  function marker(i: number) {
    const { x, y } = points[i];
    const r = robots[i];
    const angle = (-(r.yawRadians ?? labYaw(r.heading)) * 180) / Math.PI;
    const selected = i === focused;
    const unit = center?.handling[i];
    const color = r.held
      ? red
      : selected
        ? amber
        : unit?.model === "roller"
          ? "#009ec2"
          : unit
            ? "#ec7c23"
            : "#faf9f5";
    return (
      <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
        {selected && (
          <>
            <circle
              r="0.89"
              fill={color + "38"}
              stroke="#242422"
              strokeWidth=".17"
            />
            <circle r=".85" fill="#242422" stroke={color} strokeWidth=".14" />
          </>
        )}
        <path
          d="M.66 0L-.47 .45L-.26 0L-.47 -.45Z"
          transform={`rotate(${angle})`}
          fill={r.held ? red : selected ? "#ffffff" : color}
          stroke="#242422"
          strokeLinejoin="round"
          strokeWidth=".08"
        />
        {unit?.phase === "charge" && (
          <circle r="0.74" fill="none" stroke="#0b7964" strokeWidth=".29" />
        )}
        {r.held && (
          <>
            <path d="M0 -.4V.09M0 .21V.37" stroke="#fff" strokeWidth=".16" />
            <rect
              x="-.53"
              y="-.53"
              width="1.06"
              height="1.06"
              fill="none"
              stroke={red}
              strokeWidth=".13"
            />
          </>
        )}
      </g>
    );
  }

  return (
    <svg
      className="block w-full h-full cursor-crosshair pointer-events-auto focus-visible:outline focus-visible:outline-amber-300"
      style={{ background: "#bdbbb5" }}
      viewBox={`-0.75 -0.75 ${w + 1.5} ${h + 1.5}`}
      role="slider"
      tabIndex={0}
      aria-label={ko ? "미니맵에서 로봇 선택" : "Select a robot on the minimap"}
      aria-valuemin={1}
      aria-valuemax={robots.length}
      aria-valuenow={focused + 1}
      onKeyDown={(event) => {
        let next = focused;
        switch (event.key) {
          case "Home":
            next = 0;
            break;
          case "End":
            next = robots.length - 1;
            break;
          case "ArrowUp":
          case "ArrowRight":
            next++;
            break;
          case "ArrowDown":
          case "ArrowLeft":
            next--;
            break;
          default:
            return;
        }
        event.preventDefault();
        select(Math.max(0, Math.min(next, robots.length - 1)));
      }}
      onClick={(event) => {
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
          matrix.inverse(),
        );
        let best = 0,
          nearest = Infinity;
        points.forEach(({ x, y }, i) => {
          const distance = (x - p.x) ** 2 + (y - p.y) ** 2;
          if (distance < nearest) {
            best = i;
            nearest = distance;
          }
        });
        select(best);
      }}
    >
      <rect
        width={w}
        height={h}
        fill="#555952"
        stroke="#555952"
        strokeWidth=".1"
      />
      <path d={cells} fill="#ceccc5" stroke="#ceccc5" strokeWidth=".06" />
      {center &&
        centerZones.map((zone) => (
          <g key={zone.id}>
            {[inbound, outbound].map((line) => {
              const p = planPoint(
                map,
                ...zone.cell((beltStart + beltEnd) / 2, line),
              );
              const length = beltEnd - beltStart + 1;
              return (
                <rect
                  key={line}
                  x={p.x - length / 2}
                  y={p.y - 0.5}
                  width={length}
                  height={1}
                  fill={line === inbound ? "#147768" : "#ad4b1b"}
                />
              );
            })}
            {[3, 12].map((x) => {
              const p = planPoint(map, ...zone.cell(x, 4));
              return (
                <rect
                  key={x}
                  x={p.x - 0.6}
                  y={p.y - 0.6}
                  width="1.2"
                  height="1.2"
                  fill="#26cd9f"
                  stroke="#16423d"
                  strokeWidth=".14"
                />
              );
            })}
          </g>
        ))}
      {center?.parcels.map((parcel, i) => {
        const p = planPoint(map, parcel.x, parcel.y);
        return (
          <rect
            key={"parcel" + i}
            x={p.x - 0.36}
            y={p.y - 0.32}
            width=".72"
            height=".64"
            fill="#ffdb88"
          />
        );
      })}
      {frame.cargo?.map(([kind, x, y, yaw], i) => {
        const p = planPoint(map, x, y);
        return (
          <g
            key={i}
            transform={`translate(${p.x} ${p.y}) rotate(${(-yaw * 180) / Math.PI})`}
          >
            <rect
              x="-.47"
              y="-.44"
              width=".94"
              height=".88"
              fill={kind === 2 ? "#d96b25" : "#ae8e64"}
              stroke="#46443f"
              strokeWidth=".09"
            />
            {kind === 2 && (
              <path d="M-.45 0h.9" stroke="#242422" strokeWidth=".16" />
            )}
          </g>
        );
      })}
      <g transform={`translate(${goal.x} ${goal.y}) scale(${scale})`}>
        <path
          d="M0 -.72L.72 0L0 .72L-.72 0Z"
          fill="#e9b936"
          stroke="#242422"
          strokeWidth=".15"
        />
        <circle r=".13" fill="#242422" />
      </g>
      {robots.map((_, i) => (i === focused ? null : marker(i)))}
      {marker(focused)}
    </svg>
  );
});
