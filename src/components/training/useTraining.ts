import { useEffect, useRef, useState } from "react";
import {
  type TrainingCommand,
  type TrainingSnapshot,
  isTrainingActive,
  reconcileTraining,
} from "../../contracts/adapters/localTraining.ts";
import { defaultApiClient } from "../../services/api/client.ts";

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function useTraining() {
  const [snapshot, setSnapshot] = useState<TrainingSnapshot>();
  const [readError, setReadError] = useState<string>();
  const [writeError, setWriteError] = useState<string>();
  const [pending, setPending] = useState(false);
  const writing = useRef(false);
  // Do not restart the request loop when the user switches view or pauses.
  const motion = useRef(true);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (pending) return;
    const lifetime = new AbortController();
    let timer: number;
    let reading = false;
    async function poll() {
      if (reading || lifetime.signal.aborted) return;
      reading = true;
      let delay = 2500;
      try {
        const next = await defaultApiClient.fetchTraining({
          motion: motion.current && !document.hidden,
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(5000)]),
        });
        if (lifetime.signal.aborted || writing.current) return;
        setSnapshot((previous) => reconcileTraining(previous, next));
        setReadError(undefined);
        if (next.available && isTrainingActive(next.run) && !document.hidden)
          delay = 250;
      } catch (error) {
        if (!lifetime.signal.aborted) setReadError(message(error));
      } finally {
        reading = false;
        if (!lifetime.signal.aborted) timer = window.setTimeout(poll, delay);
      }
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden || reading) return;
        window.clearTimeout(timer);
        void poll();
      },
      { signal: lifetime.signal },
    );
    void poll();
    return () => {
      lifetime.abort();
      window.clearTimeout(timer);
    };
  }, [pending]);

  const stamp = snapshot?.run?.progress?.updatedAt;
  useEffect(() => {
    setStale(false);
    if (!stamp) return;
    const timer = window.setTimeout(
      () => setStale(true),
      Math.max(0, 4000 + Date.parse(stamp) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [stamp]);

  async function submit(command: TrainingCommand) {
    if (writing.current) return;
    writing.current = true;
    setPending(true);
    setWriteError(undefined);
    try {
      const next = await defaultApiClient.commandTraining(command);
      setSnapshot((previous) => reconcileTraining(previous, next));
    } catch (error) {
      setWriteError(message(error));
    } finally {
      writing.current = false;
      setPending(false);
    }
  }
  return { snapshot, readError, writeError, pending, stale, submit, motion };
}
