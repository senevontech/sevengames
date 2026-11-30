/* Shared online menu for turn-based games (Chess, Ludo, Eight Ball, Snake & Ladder):
     1. a random match, searched for as soon as the menu shows (no list of strangers to invite);
        after a while with nobody around it offers Senevi (or another way to play) instead
     2. play with friends: create / join a room by code, or invite a friend who's online
   Plus the "waiting in a room" card. The lobby itself is the shared hook in
   games/carrom/matchmaking.ts; Carrom and Arrows use useAutoMatch / SearchPanel / FriendsOnline
   in their own menus. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import PlayerAvatar from "./PlayerAvatar";
import ClubRoomShare from "./ClubRoomShare";
import type { LobbyApi } from "../games/carrom/matchmaking";
import type { RoomPeer, RoomStatus } from "../lib/gameRoom";
import { useOnline } from "../lib/online";
import { usePlayGate } from "../games/PlayFlow";
import { SENEVI_NAME } from "../senevi/Senevi";
import "./online-lobby.css";

/** After this long with nobody found, offer another way to play. */
const FALLBACK_AFTER = 20_000;

/** Another way to play while nobody's around, e.g. { label: "Play Senevi", run: startCpu }. */
export type SearchFallback = { label: string; note?: string; run: () => void };

/**
 * Searches for a random opponent by itself while `active` (the online menu is showing): on
 * open, and again after a match fell through or a friend invite ended. Cancel stops it until
 * the player presses Find a match again (or opens the menu anew).
 */
export function useAutoMatch(lobby: LobbyApi, active: boolean) {
  const [stopped, setStopped] = useState(false);
  const ref = useRef({ lobby, active, stopped });
  ref.current = { lobby, active, stopped };
  useEffect(() => {
    const tick = () => {
      const { lobby: l, active: a, stopped: s } = ref.current;
      if (a && !s && l.connected && !l.searching && !l.outgoing) l.findMatch();
    };
    tick();
    const id = window.setInterval(tick, 1_500);
    return () => window.clearInterval(id);
  }, []);
  // ticks again as soon as the lobby connects, without waiting for the interval
  useEffect(() => {
    const { lobby: l, active: a, stopped: s } = ref.current;
    if (a && !s && l.connected && !l.searching && !l.outgoing) l.findMatch();
  }, [lobby.connected, active]);
  return {
    stopped,
    stop: () => {
      setStopped(true);
      lobby.cancelSearch();
    },
    resume: () => {
      setStopped(false);
      lobby.findMatch();
    },
  };
}

/** "Finding an opponent… 12s · Cancel", or "Find a match" once stopped; after 20 s, the fallback. */
export function SearchPanel({
  lobby,
  auto,
  guestWait,
  findLabel = "Find a match",
  fallback,
}: {
  lobby: LobbyApi;
  auto: ReturnType<typeof useAutoMatch>;
  guestWait: string | null;
  findLabel?: string;
  fallback?: SearchFallback;
}) {
  const gate = usePlayGate();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!lobby.searching) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [lobby.searching]);
  const waited = lobby.searching ? Math.max(0, now - lobby.searchSince) : 0;
  const runFallback = () => {
    if (!fallback) return;
    auto.stop();
    // a paid game pays for the play first, exactly like choosing that mode
    if (gate) gate.request(fallback.run);
    else fallback.run();
  };

  if (guestWait)
    return (
      <p className="ol-sub ol-found">
        <span className="ol-spinner" aria-hidden="true" /> Matched with <b>{guestWait}</b> · joining…
      </p>
    );
  if (!lobby.connected)
    return (
      <p className="ol-sub">
        <span className="ol-spinner" aria-hidden="true" /> Connecting…
      </p>
    );
  if (!lobby.searching)
    return (
      <button type="button" className="primary-btn ol-find" onClick={auto.resume} disabled={Boolean(lobby.outgoing)}>
        {findLabel}
      </button>
    );
  return (
    <>
      <div className="ol-search" role="status">
        <span className="ol-spinner" aria-hidden="true" />
        <span>
          Finding an opponent… <b>{Math.floor(waited / 1000)}s</b>
        </span>
        <button type="button" className="ghost-btn" onClick={auto.stop}>
          Cancel
        </button>
      </div>
      {fallback && waited >= FALLBACK_AFTER ? (
        <div className="ol-fallback">
          <p className="ol-sub">{fallback.note ?? "Nobody's around right now."}</p>
          <button type="button" className="ghost-btn" onClick={runFallback}>
            {fallback.label}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The random-match card: searches by itself while shown (see useAutoMatch). */
export function AutoMatchCard({
  lobby,
  guestWait,
  findLabel,
  fallback,
  children,
}: {
  lobby: LobbyApi;
  guestWait: string | null;
  findLabel?: string;
  fallback?: SearchFallback;
  /** settings for random matches, above the search */
  children?: ReactNode;
}) {
  const online = useOnline();
  const auto = useAutoMatch(lobby, online && !guestWait);
  return (
    <div className="ol-card ol-match">
      <span className="ol-mode">Random match</span>
      {children}
      <SearchPanel lobby={lobby} auto={auto} guestWait={guestWait} findLabel={findLabel} fallback={fallback} />
      {lobby.note ? (
        <p className="ol-note" role="status">
          {lobby.note}
        </p>
      ) : null}
    </div>
  );
}

/** Friends who are in this game's lobby right now, with Invite. */
export function FriendsOnline({ lobby, guestWait }: { lobby: LobbyApi; guestWait: string | null }) {
  return (
    <div className="ol-card ol-players">
      <h4>
        Friends online <small>{lobby.friends.length}</small>
      </h4>
      {lobby.friends.length === 0 ? (
        <p className="ol-sub">None of your friends are here right now. Create a room and send them the code.</p>
      ) : (
        <ul>
          {lobby.friends.map((p) => {
            const invited = lobby.outgoing?.to === p.key;
            return (
              <li key={p.key}>
                <PlayerAvatar id={p.userId} name={p.name} avatar={p.avatar} size={26} className="lb-initial" />
                <span className="ol-name">{p.name}</span>
                {invited ? (
                  <button type="button" className="ghost-btn" onClick={lobby.cancelInvite}>
                    Invited · cancel
                  </button>
                ) : (
                  <button type="button" className="ghost-btn" disabled={Boolean(lobby.outgoing) || Boolean(guestWait)} onClick={() => lobby.invite(p)}>
                    Invite
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Shown instead of online menus while there's no connection. */
export function OfflineNotice({ what = "Online play" }: { what?: string }) {
  return (
    <div className="ol-card ol-offline">
      <h3>You're offline</h3>
      <p className="ol-sub">{what} needs an internet connection. You can still play against Senevi or with friends on this device.</p>
    </div>
  );
}

export function SignInToPlay({ what }: { what: string }) {
  const location = useLocation();
  return (
    <div className="ol-card">
      <h3>Play online</h3>
      <p className="ol-sub">Sign in to {what}.</p>
      <Link className="primary-btn" to={`/login?next=${encodeURIComponent(location.pathname)}`}>
        Sign in
      </Link>
    </div>
  );
}

export function OnlineMenu({
  lobby,
  guestWait,
  settings,
  findLabel = "Find a match",
  inviteLabel,
  onCreate,
  onJoin,
  fallback,
  matchSettings,
  footer,
}: {
  lobby: LobbyApi;
  guestWait: string | null;
  /** Shown in the random-match card (e.g. how many seats; Senevi fills the empty ones). */
  matchSettings?: ReactNode;
  /** Shown above the room buttons (e.g. clock or seat choice). */
  settings?: ReactNode;
  findLabel?: string;
  /** "invites you to …" */
  inviteLabel: string;
  onCreate: () => void;
  onJoin: (code: string) => void;
  /** offered after 20 s with nobody found (e.g. play Senevi) */
  fallback?: SearchFallback;
  /** Shown under the friends list (e.g. a leaderboard). */
  footer?: ReactNode;
}) {
  const [code, setCode] = useState("");
  const online = useOnline();

  if (!online) return <OfflineNotice />;
  return (
    <div className="ol">
      {lobby.incoming.map((inv) => (
        <div key={inv.id} className="ol-invite" role="alert">
          <PlayerAvatar id={lobby.players.find((p) => p.key === inv.from)?.userId ?? inv.from} name={inv.name} avatar={inv.avatar} size={26} className="lb-initial" />
          <span>
            <b>{inv.name}</b> invites you to {inviteLabel}
          </span>
          <button type="button" className="ghost-btn" onClick={() => lobby.decline(inv)}>
            No
          </button>
          <button type="button" className="primary-btn" onClick={() => lobby.accept(inv)}>
            Play
          </button>
        </div>
      ))}

      <AutoMatchCard lobby={lobby} guestWait={guestWait} findLabel={findLabel} fallback={fallback}>
        {matchSettings}
      </AutoMatchCard>

      <div className="ol-card">
        <h4>Play with friends</h4>
        {settings ?? null}
        <div className="ol-row">
          <button type="button" className="ghost-btn" onClick={onCreate} disabled={Boolean(guestWait)}>
            Create room
          </button>
          <form
            className="ol-join"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 4) onJoin(code);
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
              placeholder="CODE"
              aria-label="Room code"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="ghost-btn" disabled={code.length !== 4 || Boolean(guestWait)}>
              Join
            </button>
          </form>
        </div>
      </div>

      <FriendsOnline lobby={lobby} guestWait={guestWait} />
      {footer}
    </div>
  );
}

export function RoomWaiting({
  status,
  note,
  code,
  peers,
  myId,
  isHost,
  matched,
  seats,
  title,
  blurb,
  hostSettings,
  entry,
  canStart,
  startLabel = "Start game",
  onStart,
  onLeave,
}: {
  status: RoomStatus | null;
  note: string | null;
  code: string;
  peers: RoomPeer[];
  myId: string;
  isHost: boolean;
  /** Joined through a match / invite (starts by itself, no code to share). */
  matched: boolean;
  seats: number;
  title: string;
  blurb?: string;
  hostSettings?: ReactNode;
  /** the match entry in chips (RoomEntry), shown to everyone */
  entry?: ReactNode;
  canStart: boolean;
  startLabel?: string;
  onStart: () => void;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (status === "error")
    return (
      <div className="ol-card">
        <h3>Couldn't join</h3>
        <p className="ol-sub">{note ?? "Something went wrong."}</p>
        <button type="button" className="primary-btn" onClick={onLeave}>
          Back
        </button>
      </div>
    );
  if (status !== "lobby")
    return (
      <div className="ol-card">
        <h3>{isHost ? "Opening room…" : "Joining room…"}</h3>
        <span className="ol-spinner" aria-hidden="true" />
        <button type="button" className="ghost-btn" onClick={onLeave}>
          Cancel
        </button>
      </div>
    );
  return (
    <div className="ol-card">
      <span className="ol-mode">{title}</span>
      {!matched ? (
        <>
          <p className="ol-sub">Room code</p>
          <button
            type="button"
            className="ol-code"
            title="Copy code"
            onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}
          >
            {code}
          </button>
          <p className="ol-sub">{copied ? "Copied!" : isHost ? "Share it with friends · tap to copy" : blurb}</p>
        </>
      ) : blurb ? (
        <p className="ol-sub">{blurb}</p>
      ) : null}
      {isHost && !matched ? <ClubRoomShare code={code} /> : null}
      {isHost && !matched ? hostSettings : null}
      {entry ?? null}
      <ul className="ol-peers">
        {peers.map((p) => (
          <li key={p.clientId}>
            <PlayerAvatar id={p.userId} name={p.name} avatar={p.avatar} size={28} className="lb-initial" />
            <span>{p.clientId === myId ? `${p.name} (you)` : p.name}</span>
            {p.isHost ? <small>host</small> : null}
          </li>
        ))}
        {Array.from({ length: Math.max(0, seats - peers.length) }, (_, i) => (
          <li key={`empty-${i}`} className="is-empty">
            {/* a random match starts with the two players; Senevi takes the other seats */}
            {matched && peers.length >= 2 ? `${SENEVI_NAME} takes this seat` : "Waiting for a player…"}
          </li>
        ))}
      </ul>
      {isHost && !matched ? (
        <button type="button" className="primary-btn" disabled={!canStart} onClick={onStart}>
          {startLabel}
        </button>
      ) : (
        <p className="ol-sub">{matched ? "Starting…" : "Waiting for the host to start…"}</p>
      )}
      <button type="button" className="ghost-btn" onClick={onLeave}>
        Leave room
      </button>
    </div>
  );
}
