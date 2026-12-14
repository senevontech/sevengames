/* /contact: how to reach Senevon Game Studio. Messages go through the same enquiry form as the
   business page (stored for the admin panel), with the topic picked here. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { submitEnquiry } from "../lib/engagement";
import "./info-page.css";
import "./guide-page.css";

const TOPICS = ["Help with a game", "My account or chips", "A payment or refund", "Privacy or my data", "Report a player or content", "Business enquiry", "Something else"];

export default function ContactPage() {
  const [f, setF] = useState({ name: "", email: "", topic: TOPICS[0], message: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const prev = document.title;
    document.title = "Contact us — Senevon Game Studio";
    return () => {
      document.title = prev;
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await submitEnquiry({ name: f.name, email: f.email, message: f.message, service: f.topic });
      setSent(true);
    } catch {
      setErr("That didn't send. Check your name, email and message (at least 10 characters) and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="page info-page guide-page contact-page">
      <p className="eyebrow">Contact</p>
      <h1>Contact us</h1>
      <p className="guide-lead">
        Questions about a game, your account, a payment, or your data? Send us a message and we'll reply by email, usually within two working
        days.
      </p>
      <ul>
        <li>
          Stuck in a game? Our <Link to="/guides">game guides</Link> explain the rules and controls of every game.
        </li>
        <li>
          Payments and refunds are covered in our <Link to="/refunds">refund policy</Link>; your data in our <Link to="/privacy">privacy policy</Link>.
        </li>
        <li>
          For businesses: see <Link to="/business">Senevon Interactive</Link>.
        </li>
      </ul>

      {sent ? (
        <p className="contact-sent" role="status">
          Thanks, your message has been sent. We'll reply to {f.email}.
        </p>
      ) : (
        <form className="contact-form" onSubmit={(e) => void submit(e)}>
          <label>
            Your name
            <input required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </label>
          <label>
            Your email
            <input required type="email" maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </label>
          <label>
            Topic
            <select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>
              {TOPICS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Message
            <textarea required minLength={10} maxLength={4000} rows={6} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
          </label>
          {err ? <p className="contact-err">{err}</p> : null}
          <button type="submit" className="g2-play" disabled={busy}>
            {busy ? "Sending…" : "Send message"}
          </button>
        </form>
      )}
    </article>
  );
}
