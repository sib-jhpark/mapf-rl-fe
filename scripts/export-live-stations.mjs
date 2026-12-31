// Export the operational floor contacts of the two procedural designs.
// The visual equipment and its robot contact may be in adjacent cells.
import { ports, portSymbol } from "../src/domain/map/fulfillment.ts";
import {
  centerZones,
  chargers,
  lines,
  tableY,
} from "../src/components/training/centerLayout.ts";

const fc = Object.values(ports)
  .map(({ x, y, kind, name }) => [x, y, portSymbol(kind), name])
  .filter(([, , type]) => type !== "buffer");
const center = [
  ...centerZones.flatMap((zone) =>
    lines.map(({ aisle }, i) => [
      ...zone.cell(aisle, tableY),
      zone.incoming ? "pick" : "place",
      zone.id + "-" + (i + 1),
    ]),
  ),
  ...chargers.map(({ x, dockY, id }) => [x, dockY, "charger", id]),
];
const rows = (items) =>
  items.map((item) => "    " + JSON.stringify(item)).join(",\n");
console.log(`{
  "fc100": [
${rows(fc)}
  ],
  "center": [
${rows(center)}
  ]
}`);
