import { useEffect, useMemo, useRef, useState } from "react";
import { Layers, List, X } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import type { MapNodeType, MapTopology } from "../../domain/map/types.ts";
import { drawMapNode, type FacilitySymbol } from "./drawMapNode.ts";

const guide = {
  pick: {
    ko: ["상차", "로봇이 화물을 싣는 곳"],
    en: ["Pickup", "Robots collect cargo here."],
  },
  place: {
    ko: ["하차", "로봇이 화물을 내려놓는 곳"],
    en: ["Drop-off", "Robots unload cargo here."],
  },
  chute: {
    ko: ["분류 슈트", "화물을 목적지별로 분류하는 곳"],
    en: ["Chute", "Cargo is sorted by destination."],
  },
  charger: {
    ko: ["충전소", "로봇이 배터리를 충전하는 곳"],
    en: ["Charger", "Robots recharge here."],
  },
  buffer: {
    ko: ["대기 위치", "로봇이 잠시 멈춰 기다리는 곳"],
    en: ["Buffer", "Robots wait here temporarily."],
  },
  rack: {
    ko: ["보관랙", "화물을 보관하는 선반"],
    en: ["Rack", "Shelves for storing cargo."],
  },
  mobileRack: {
    ko: ["이동랙", "로봇이 들어 옮기는 선반"],
    en: ["Mobile rack", "A shelf transported by a robot."],
  },
  highBay: {
    ko: ["고층랙", "여러 단에 화물을 보관하는 고정 선반"],
    en: ["High bay", "Fixed storage with multiple levels."],
  },
};
type SymbolType = keyof typeof guide;
const symbols = Object.keys(guide) as SymbolType[];

function symbolFor(type?: FacilitySymbol) {
  if (type === "waypoint" || type === "pillar") return;
  return type === "workstation" ? "place" : type;
}

type DrawSample = (ctx: CanvasRenderingContext2D, type: MapNodeType) => void;

function GuideRow({
  type,
  drawSample,
}: {
  type: SymbolType;
  drawSample?: DrawSample;
}) {
  const { language, theme } = useAppConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 24, 24);
    if (drawSample && type !== "mobileRack" && type !== "highBay")
      drawSample(ctx, type);
    else drawMapNode(ctx, type, 0, 0, 24, 24, theme === "dark");
  }, [theme, type, drawSample]);
  const [title, detail] = guide[type][language];
  return (
    <div className="flex items-center gap-2 leading-snug">
      <canvas
        ref={ref}
        width={48}
        height={48}
        style={{ width: 24, height: 24, cursor: "inherit" }}
        aria-hidden="true"
      />
      <div>
        <strong className="font-semibold">{title}</strong>
        <div className="text-[11px] text-slate-600 dark:text-slate-300">
          {detail}
        </div>
      </div>
    </div>
  );
}

export function MapGuide({
  topology,
  facilities,
  hovered,
  drawSample,
}: {
  drawSample?: DrawSample;
  topology?: MapTopology;
  hovered?: FacilitySymbol;
  facilities?: ReadonlySet<FacilitySymbol>;
}) {
  const { language } = useAppConfig();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    if (facilities) return symbols.filter((type) => facilities.has(type));
    if (!topology)
      return symbols.filter(
        (type) =>
          type !== "chute" && type !== "mobileRack" && type !== "highBay",
      );
    const present = new Set(topology.nodes.map((node) => symbolFor(node.type)));
    return symbols.filter((type) => present.has(type));
  }, [topology, facilities]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  if (!items.length) return null;
  const current = symbolFor(hovered);
  const Icon = open ? X : drawSample ? Layers : List;
  const panel =
    "rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] shadow-sm";
  return (
    <div
      ref={root}
      className={`map-guide pointer-events-none absolute bottom-2.5 z-10 flex max-w-[calc(100%-20px)] flex-col gap-1.5 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] ${topology ? "right-2 top-1 items-end" : "left-2.5 top-2.5 items-start"}`}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
        }
      }}
      onWheel={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-expanded={open}
        className={`${panel} pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 font-medium`}
        onClick={() => setOpen(!open)}
      >
        <Icon size={14} />
        <span>{language === "ko" ? "지도 가이드" : "Map guide"}</span>
      </button>
      {open ? (
        <div
          tabIndex={-1}
          className={`${panel} pointer-events-auto cursor-default space-y-2.5 overflow-y-auto overscroll-contain p-3`}
        >
          {items.map((type) => (
            <GuideRow key={type} type={type} drawSample={drawSample} />
          ))}
        </div>
      ) : (
        current && (
          <div className={`${panel} px-3 py-2`}>
            <GuideRow type={current} drawSample={drawSample} />
          </div>
        )
      )}
    </div>
  );
}
