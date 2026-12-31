import type { RasterMap } from "../../domain/map/types.ts";
import type { SourceMap } from "../training/experimentMap.ts";

export function liveSource(map: RasterMap, generation: number): SourceMap {
  return {
    mapId: map.mapId,
    revision: map.revision,
    generation,
    stations: map.stationCatalog ?? [],
    buffers: map.bufferCatalog?.buffers ?? [],
  };
}
