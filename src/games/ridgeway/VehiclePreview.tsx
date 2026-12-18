/** A still picture of a Ridgeway vehicle (garage and shop). Redraws when its pictures have loaded. */
import { useEffect, useRef } from "react";
import { drawVehicle } from "./render";
import { loadVehicle } from "./art";
import { capDpr } from "../../lib/perf";

export default function VehiclePreview({ id, w = 180, h = 110, className }: { id: string; w?: number; h?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let here = true;
    void loadVehicle(id).then(() => {
      const c = here ? ref.current : null;
      const g = c?.getContext("2d");
      if (!c || !g) return;
      const d = capDpr(2);
      c.width = w * d;
      c.height = h * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      drawVehicle(g, id, w, h);
    });
    return () => {
      here = false;
    };
  }, [id, w, h]);
  return <canvas ref={ref} className={className} style={{ width: w, height: h, maxWidth: "100%" }} aria-hidden="true" />;
}
