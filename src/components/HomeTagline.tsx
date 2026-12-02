/* Home page headline: a rotating phrase ("Web Gaming", "Multiplayer", …) above a fixed, smaller
   "Redefined" in orange. Matches the design: Onest SemiBold; the phrase 85px, −6%, #A1A1A1;
   "Redefined" 65px, −3%, #FF8B42 with a PROGRESSIVE blur (0 at the top of the text growing to
   ~36px at the bottom, like Figma's progressive layer blur).

   The progressive blur: CSS has no blur that grows across an element, so "Redefined" is drawn as
   a stack of copies, each blurred a little more than the one above, and each shown only in its own
   horizontal band (a soft mask). The bands overlap as "hat" ramps that always add up to 100%, so
   the blur grows smoothly from sharp at the top to fully soft (and spreading) at the bottom.
   It's static: drawn once, never animated. Lite mode uses fewer copies.

   The phrase changes with a blur morph (old one blurs out, new one sharpens in) every 2.8 s;
   Lite mode: a plain fade. "Reduce motion": no animation. Screen readers hear one steady line. */
import { useEffect, useMemo, useState } from "react";
import { usePerf } from "../lib/perf";
import "./home-tagline.css";

const PHRASES = ["Web Gaming", "Playing", "Fun", "Multiplayer", "Competition", "Casual Games", "Brain Games", "Game Nights", "Friendship"];
const EVERY_MS = 2800;

/* blur ramp, in em of the "Redefined" text (65px → 35.8px blur at the bottom ≈ 0.55em) */
const RAMP_TOP = 0.66; // where the blur starts: the upper ~60% of the letters stays sharp
const RAMP_END = 1.34; // where it reaches full strength (below the baseline)
const MAX_BLUR = 0.55;

function blurLayers(n: number) {
  const step = (RAMP_END - RAMP_TOP) / (n - 1);
  return Array.from({ length: n }, (_, k) => {
    const c = RAMP_TOP + k * step; // this copy is fully shown at c, fading out towards its neighbours
    const a = (c - step).toFixed(3);
    const b = (c + step).toFixed(3);
    const at = c.toFixed(3);
    const mask =
      k === 0
        ? `linear-gradient(to bottom, #000 ${at}em, transparent ${b}em)`
        : k === n - 1
          ? `linear-gradient(to bottom, transparent ${a}em, #000 ${at}em)`
          : `linear-gradient(to bottom, transparent ${a}em, #000 ${at}em, transparent ${b}em)`;
    // eased: gentle at first, strongest at the bottom (the design keeps the upper letters crisp)
    const blur = MAX_BLUR * Math.pow(k / (n - 1), 1.5);
    return { mask, blur: blur ? `blur(${blur.toFixed(3)}em)` : "none" };
  });
}

export default function HomeTagline() {
  const { lite } = usePerf();
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  // phones get fewer copies (same look, less to draw once at load)
  const layers = useMemo(() => blurLayers(lite ? 4 : typeof window !== "undefined" && window.innerWidth < 700 ? 6 : 8), [lite]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setI((cur) => {
        setPrev(cur);
        return (cur + 1) % PHRASES.length;
      });
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="ht">
      <p className="ht-sr">Web gaming, redefined</p>
      <p className="ht-dyn" aria-hidden="true">
        {prev !== null ? (
          <span key={`o${prev}-${i}`} className="ht-word ht-out">
            {PHRASES[prev]}
          </span>
        ) : null}
        <span key={`i${i}`} className={`ht-word${prev !== null ? " ht-in" : ""}`}>
          {PHRASES[i]}
        </span>
      </p>
      <p className="ht-fixed" aria-hidden="true">
        {/* holds the size in the layout; the visible text is the blur stack */}
        <span className="ht-size">Redefined</span>
        {layers.map((l, k) => (
          <span key={k} className="ht-layer" style={{ WebkitMaskImage: l.mask, maskImage: l.mask, filter: l.blur }}>
            Redefined
          </span>
        ))}
      </p>
    </div>
  );
}
