/* /guide/:id: a game's how-to-play guide (rules, controls, tips, FAQ) with a Play button, and
   /guides: every guide. The same text is written into plain HTML at build time
   (scripts/prerender.mjs) so search engines can read it without running the app. */
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { getGame, games } from "../catalog";
import { GUIDES } from "../content/guides";
import "./info-page.css";
import "./guide-page.css";

function useTitle(title: string, description: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    const meta = document.querySelector('meta[name="description"]');
    const prevDesc = meta?.getAttribute("content") ?? "";
    meta?.setAttribute("content", description);
    window.scrollTo(0, 0);
    return () => {
      document.title = prev;
      meta?.setAttribute("content", prevDesc);
    };
  }, [title, description]);
}

export function GuidePage() {
  const { id = "" } = useParams();
  const game = getGame(decodeURIComponent(id));
  const guide = game ? GUIDES[game.id] : undefined;
  useTitle(game ? `How to play ${game.title}: rules, controls and tips — Senevon Games` : "Guide not found — Senevon Games", game?.description ?? "");

  if (!game || !guide) {
    return (
      <article className="page info-page">
        <h1>Guide not found</h1>
        <p>
          See <Link to="/guides">all game guides</Link>.
        </p>
      </article>
    );
  }
  return (
    <article className="page info-page guide-page">
      <p className="eyebrow">
        <Link to="/guides">Game guides</Link> · {game.category}
      </p>
      <h1>How to play {game.title}</h1>
      <p className="guide-meta">
        {game.difficulty} · about {game.minutes} min · free in your browser
      </p>
      <p className="guide-lead">{guide.intro}</p>
      <div className="guide-cta">
        <Link className="g2-play guide-play" to={`/game/${encodeURIComponent(game.id)}`}>
          Play {game.title}
        </Link>
      </div>

      <h2>Goal</h2>
      <p>{guide.goal}</p>

      <h2>How to play</h2>
      <ol>
        {guide.how.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>

      <h2>Controls</h2>
      <ul>
        {guide.controls.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>

      <h2>Tips and strategy</h2>
      <ul>
        {guide.tips.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>

      {guide.faq.length ? (
        <>
          <h2>Questions</h2>
          <dl className="guide-faq">
            {guide.faq.map((f, i) => (
              <div key={i}>
                <dt>{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}

      <div className="guide-cta">
        <Link className="g2-play guide-play" to={`/game/${encodeURIComponent(game.id)}`}>
          Play {game.title} now
        </Link>
        <Link to="/guides">More game guides</Link>
      </div>
    </article>
  );
}

export function GuidesIndex() {
  useTitle("Game guides: how to play every Senevon game", "Rules, controls, tips and strategy for every game on Senevon: chess, carrom, ludo, pool, puzzles, word games and more.");
  const list = games.filter((g) => GUIDES[g.id]);
  const cats = [...new Set(list.map((g) => g.category))];
  return (
    <article className="page info-page guide-page">
      <p className="eyebrow">Learn</p>
      <h1>Game guides</h1>
      <p className="guide-lead">
        How to play every Senevon game: the rules, the controls, and tips to get better. All our games are free to play in your browser and in the
        Android app.
      </p>
      {cats.map((c) => (
        <section key={c}>
          <h2>{c}</h2>
          <ul className="guide-list">
            {list
              .filter((g) => g.category === c)
              .map((g) => (
                <li key={g.id}>
                  <Link to={`/guide/${encodeURIComponent(g.id)}`}>How to play {g.title}</Link>
                  <span>{g.description}</span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
