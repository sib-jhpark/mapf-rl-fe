import {
  isFulfillment,
  fulfillmentCells,
  belts,
  desks,
  chargers as fcChargers,
  starts,
  blocks,
  operatorY,
} from "../../domain/map/fulfillment.ts";
import { isFulfillmentFrame } from "./fulfillmentDemo.ts";
import { memo, useMemo } from "react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { yawToScreenRotationDegrees } from "../../utils/coordinates/coordinates.ts";
import { labYaw, planPoint, trainingBounds } from "./geometry.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { chargers, centerZones, lines, outside } from "./centerLayout.ts";

type Props = {
  frame: TrainingFrame;
  slot: number;
  select: (i: number) => void;
  ko: boolean;
};

const red = "#cc4037";
export const ObserverMinimap = memo(function ObserverMinimap({
  frame,
  slot,
  select,
  ko,
}: Props) {
  const { free, robots } = frame;
  const center = isCenterFrame(frame) ? frame : undefined;
  const fc = isFulfillment(frame);
  const { map, cells } = useMemo(() => {
    const map = trainingBounds(free);
    if (free === fulfillmentCells) {
      // Draw a few equipment rectangles instead of thousands of floor paths.
      const cells = blocks
        .map(
          ({ x, y, w, h }) =>
            `M${x} ${map.heightCells - y - h}h${w}v${h}h-${w}Z`,
        )
        .join("");
      return { map, cells };
    }
    const cells = free
      .map(([x, y]) => {
        const p = planPoint(map, x, y);
        return `M${Math.round(p.x - 0.5)} ${Math.round(p.y - 0.5)}h1v1h-1Z`;
      })
      .join("");
    return { map, cells };
  }, [free]);

  const { widthCells: w, heightCells: h } = map;
  const scale = fc ? 1.85 : Math.min(1.2, Math.max(0.36, w / 26, h / 14));
  const focused = robots[slot] ? slot : 0;
  const goal = planPoint(map, ...robots[focused].goal);
  const points = robots.map(({ x, y }) => planPoint(map, x, y));

  function marker(i: number) {
    const { x, y } = points[i];
    const r = robots[i];
    const selected = i === focused;
    const unit = center?.handling[i];
    const angle = yawToScreenRotationDegrees(
      unit?.travelYaw ?? r.yawRadians ?? labYaw(r.heading),
    );
    const color = r.held
      ? red
      : selected
        ? "var(--gold)"
        : unit?.model === "roller" || (fc && starts[i].type === "G")
          ? "var(--outfeed)"
          : unit || fc
            ? "var(--infeed)"
            : "var(--paper)";
    return (
      <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
        {selected && (
          <circle r=".89" fill={color} stroke="var(--card)" strokeWidth=".17" />
        )}
        <path
          d="M.66 0L-.47 .45L-.26 0L-.47 -.45Z"
          transform={`rotate(${angle})`}
          fill={selected ? "#ffffff" : color}
          stroke="var(--base)"
          strokeLinejoin="round"
          strokeWidth=".08"
        />
        {(center?.dockSlots.includes(i) ||
          (isFulfillmentFrame(frame) &&
            frame.services[i]?.action === "charge")) && (
          <circle
            r="0.74"
            fill="none"
            stroke="var(--green)"
            strokeWidth=".29"
          />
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
      className="block w-full h-full cursor-crosshair pointer-events-auto focus-visible:outline focus-visible:outline-[var(--gold)]"
      style={{ background: "var(--soft)" }}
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
        fill={fc ? "var(--soft)" : "var(--rack)"}
        stroke="var(--rack)"
        strokeWidth=".1"
      />
      <path
        d={cells}
        fill={fc ? "var(--rack)" : "var(--soft)"}
        stroke={fc ? "var(--rack)" : "var(--soft)"}
        strokeWidth=".06"
      />
      {fc && (
        <>
          {belts.map(({ x, y, w: width, h: height, receiving }, i) => (
            <rect
              key={i}
              x={x}
              y={h - y - height}
              width={width}
              height={height}
              fill={receiving ? "var(--infeed)" : "var(--outfeed)"}
            />
          ))}
          {fcChargers.map(({ x, y, name }) => (
            <rect
              key={name}
              x={x - 0.25}
              y={h - y - 2}
              width="1.5"
              height="2"
              fill="var(--green)"
            />
          ))}
          {desks.map(({ x, id }) => (
            <circle
              key={id}
              cx={x + 0.5}
              cy={h - operatorY - 0.5}
              r="1.35"
              fill="var(--gold)"
            />
          ))}
        </>
      )}
      {center &&
        centerZones.map((zone) => (
          <g key={zone.id}>
            {lines.map(({ row, tip, door }) => {
              const start = planPoint(map, ...zone.cell(door, outside)),
                end = planPoint(map, ...zone.cell(tip, row));
              return (
                <path
                  key={tip}
                  d={`M${start.x} ${start.y} V${end.y} H${end.x}`}
                  fill="none"
                  stroke={zone.incoming ? "var(--infeed)" : "var(--outfeed)"}
                  strokeWidth="0.9"
                  strokeLinecap="square"
                />
              );
            })}
          </g>
        ))}
      {center &&
        chargers.map(({ x, y }, i) => {
          const p = planPoint(map, x, y);
          return (
            <rect
              key={i}
              x={p.x - 0.45}
              y={p.y - 0.45}
              width="0.9"
              height="0.9"
              fill={center.dockSlots[i] >= 0 ? "var(--green)" : "var(--infeed)"}
              stroke="var(--rack)"
              strokeWidth=".1"
            />
          );
        })}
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
              <path d="M-.45 0h.9" stroke="var(--base)" strokeWidth=".16" />
            )}
          </g>
        );
      })}
      <g transform={`translate(${goal.x} ${goal.y}) scale(${scale})`}>
        <path
          d="M0 -.72L.72 0L0 .72L-.72 0Z"
          fill="var(--gold)"
          stroke="var(--base)"
          strokeWidth=".15"
        />
        <circle r=".13" fill="var(--card)" />
      </g>
      {robots.map((_, i) => (i === focused ? null : marker(i)))}
      {marker(focused)}
    </svg>
  );
});
