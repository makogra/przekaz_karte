import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { UseRoom } from '../state/useRoom';
import { buildInviteUrl, formatRemaining } from '../state/admin';

interface Props {
  room: UseRoom;
  onClose: () => void;
}

/** Invite TTL is 10 minutes (server defaults), mirrored here for the countdown. */
const INVITE_MS = 10 * 60 * 1000;

/**
 * Settings popup (Phase 5): the shareable invite link and its QR code with the
 * time remaining before it expires. Re-creating an invite refreshes the link.
 * Any player in the room can generate a new one (architecture: mid-game too).
 */
export function SettingsPopup({ room, onClose }: Props): ReactElement {
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const refresh = !code;
  useEffect(() => {
    if (!refresh) return;
    setBusy(true);
    void room.send('invite:create', {}).then((ack) => {
      setBusy(false);
      const newCode = ack.code;
      if (!newCode) return;
      setCode(newCode);
      setLink(buildInviteUrl(newCode));
      setExpiresAt(Date.now() + INVITE_MS);
    });
  }, []);

  // Countdown ticker while the popup is open.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = expiresAt ? Math.max(0, expiresAt - now) : 0;

  return (
    <div className="popup">
      <div className="popup__panel settings">
        <div className="row">
          <h2>Zaproś znajomych</h2>
          <button className="btn btn--ghost" onClick={onClose}>
            Zamknij
          </button>
        </div>

        {link ? (
          <>
            <div className="qr">
              <QRCodeSVG value={link} size={200} />
            </div>
            <p className="settings__link">{link}</p>
            <p className="muted">
              Link ważny jeszcze: <strong>{formatRemaining(remaining)}</strong>
            </p>
            <div className="actions">
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  void navigator.clipboard?.writeText(link).catch(() => undefined)
                }
              >
                Kopiuj link
              </button>
              <button className="btn" disabled={busy} onClick={() => setCode(null)}>
                Nowy link
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Generowanie linku…</p>
        )}
      </div>
    </div>
  );
}