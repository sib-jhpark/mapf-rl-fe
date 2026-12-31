import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Robot } from "../../domain/robot/types.ts";
import { defaultApiClient } from "../../services/api/client.ts";
import { fleetSamples, type Reading } from "./robotMotion.ts";

export function useFleetMotion(
  robots: Robot[],
  connected: boolean,
  live: boolean,
  scope: string,
) {
  const [limits, setLimits] = useState<Map<string, number>>();
  useEffect(() => {
    if (!live || !connected) {
      setLimits(undefined);
      return;
    }
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const { profiles } = await defaultApiClient.motionProfiles({
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(6000),
          ]),
        });
        if (!controller.signal.aborted)
          setLimits(
            new Map(
              profiles
                .filter((p) => p.appliedVersion === p.version)
                .map((p) => [p.robotId, p.limits.maxLinearSpeedMps]),
            ),
          );
      } catch {
        if (!controller.signal.aborted) setLimits(undefined);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [live, connected]);
  const previous = useRef<{
    scope: string;
    samples: ReturnType<typeof fleetSamples>;
  }>();
  const samples = useMemo(
    () =>
      fleetSamples(
        connected ? robots : [],
        previous.current?.scope === scope
          ? previous.current.samples
          : undefined,
      ),
    [robots, connected, scope],
  );
  useLayoutEffect(() => {
    previous.current = { scope, samples };
  }, [samples, scope]);
  return useMemo(() => {
    const byId = new Map<string, Reading>();
    const readings = robots.map(({ id }) => {
      const sample = samples.get(id);
      const reading = {
        speed: sample?.speed,
        acceleration: sample?.acceleration,
        maximum: live ? limits?.get(id) : undefined,
      };
      byId.set(id, reading);
      return reading;
    });
    return { readings, byId };
  }, [samples, robots, limits, live]);
}
