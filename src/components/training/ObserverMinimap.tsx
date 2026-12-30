import { useMemo } from "react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { labYaw, planPoint, trainingBounds } from "./geometry.ts";

type Props = {
  frame: TrainingFrame;
  slot: number;
  select: (i: number) => void;
  ko: boolean;
};

const cyan = "#56e6ff";
const amber = "#ffb859";
const red = "#ff5061";

export function ObserverMinimap({ frame, slot, select, ko }: Props) {
  const { free, robots } = frame;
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
  const split = Math.ceil(robots.length / 2);

  function marker(i: number) {
    const { x, y } = points[i];
    const r = robots[i];
    const angle = (-(r.yawRadians ?? labYaw(r.heading)) * 180) / Math.PI;
    const selected = i === focused;
    const color = i < split ? cyan : amber;
    return (
      <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
        {selected && (
          <>
            <circle
              r="0.89"
              fill={color + "38"}
              stroke="#071b29"
              strokeWidth=".17"
            />
            <circle r=".85" fill="#08131e" stroke={color} strokeWidth=".14" />
          </>
        )}
        <path
          d="M.66 0L-.47 .45L-.26 0L-.47 -.45Z"
          transform={`rotate(${angle})`}
          fill={r.held ? red : selected ? "#ffffff" : color}
          stroke="#08131e"
          strokeLinejoin="round"
          strokeWidth=".08"
        />
        {r.held && (
          <rect
            x="-.53"
            y="-.53"
            width="1.06"
            height="1.06"
            fill="none"
            stroke={red}
            strokeWidth=".13"
          />
        )}
      </g>
    );
  }

  return (
    <svg
      className="block w-full h-full cursor-crosshair pointer-events-auto focus-visible:outline focus-visible:outline-cyan-300"
      style={{ background: "#08131e" }}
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
        fill="#0b1722"
        stroke="#536f80"
        strokeWidth=".1"
      />
      <path d={cells} fill="#223b4c" stroke="#35566a" strokeWidth=".06" />
      <path
        d={
          "M0 " +
          points[focused].y +
          "h" +
          w +
          " M" +
          points[focused].x +
          " 0v" +
          h
        }
        stroke={focused < split ? cyan : amber}
        opacity=".32"
        strokeWidth=".085"
        strokeDasharray=".37 .33"
      />
      <g transform={`translate(${goal.x} ${goal.y}) scale(${scale})`}>
        <path
          d="M0 -.72L.72 0L0 .72L-.72 0Z"
          fill="#cba9ff33"
          stroke="#e3c6ff"
          strokeWidth=".15"
        />
        <circle r=".13" fill="#f3e5ff" />
      </g>
      {robots.map((_, i) => (i === focused ? null : marker(i)))}
      {marker(focused)}
    </svg>
  );
}
