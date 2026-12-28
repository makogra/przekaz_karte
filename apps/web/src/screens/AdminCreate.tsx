import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { api, type CategoryInfo } from '../net/api';
import { Avatar } from '../components/Avatar';

export type CreateDraft = {
  name: string;
  adminName: string;
  adminAvatar: string;
  password: string;
  skipThreshold: number;
  categoryIds: string[];
};

interface Props {
  onCreated: (result: { token: string; seatId: string; code: string; gameName: string }) => void;
  onError: (message: string) => void;
  onLogout: () => void;
}

/**
 * Admin dashboard / create-game (Phase 5). Picks a game name, the administrator's
 * display identity, optional password, enabled categories and skip threshold,
 * then POSTs /api/games. On success the caller connects this admin as a seat.
 */
export function AdminCreate({ onCreated, onError, onLogout }: Props): ReactElement {
  const [draft, setDraft] = useState<CreateDraft>({
    name: '',
    adminName: '',
    adminAvatar: 'a',
    password: '',
    skipThreshold: 1,
    categoryIds: [],
  });
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    setLoaded(true);
    api
      .categories()
      .then((list) => {
        setCategories(list);
        set('categoryIds', list.map((c) => c.id));
      })
      .catch((e) => onError((e as Error).message || 'Nie udało się wczytać kategorii.'));
  }, [loaded]);

  function set<K extends keyof CreateDraft>(key: K, value: CreateDraft[K]): void {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function create(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!draft.name.trim() || !draft.adminName.trim() || draft.categoryIds.length === 0) return;
    setBusy(true);
    try {
      const res = await api.createGame({
        name: draft.name.trim(),
        adminName: draft.adminName.trim(),
        adminAvatar: draft.adminAvatar,
        categoryIds: draft.categoryIds,
        password: draft.password.trim() || undefined,
        skipThreshold: draft.skipThreshold,
      });
      onCreated({ token: res.adminToken, seatId: res.adminSeatId, code: res.code, gameName: draft.name.trim() });
    } catch (err) {
      onError((err as Error).message || 'Nie udało się utworzyć gry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card admin-create">
      <div className="row">
        <h1>Nowa gra</h1>
        <button className="btn btn--ghost" onClick={onLogout}>
          Wyloguj
        </button>
      </div>
      <form onSubmit={(e) => void create(e)} className="form">
        <label>
          Nazwa gry
          <input value={draft.name} onChange={(e) => set('name', e.currentTarget.value)} placeholder="np. Piątek u Basi" />
        </label>
        <label>
          Twoje imię
          <input value={draft.adminName} onChange={(e) => set('adminName', e.currentTarget.value)} placeholder="Jak się przedstawisz?" />
        </label>

        <div className="avatar-row">
          <span className="muted">Twój awatar</span>
          <div className="avatars">
            {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((a) => (
              <button
                key={a}
                type="button"
                className={`avatar-btn ${draft.adminAvatar === a ? 'avatar-btn--on' : ''}`}
                onClick={() => set('adminAvatar', a)}
                aria-label={`Awatar ${a}`}
              >
                <Avatar avatar={a} />
              </button>
            ))}
          </div>
        </div>

        <label>
          Hasło (opcjonalnie)
          <input type="password" value={draft.password} onChange={(e) => set('password', e.currentTarget.value)} placeholder="Hasło chroniące grę" />
        </label>

        <fieldset className="cats">
          <legend>Kategorie</legend>
          {categories.length === 0 && <p className="muted">Brak dostępnych kategorii.</p>}
          {categories.map((c) => {
            const on = draft.categoryIds.includes(c.id);
            return (
              <label key={c.id} className="cat">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => set('categoryIds', on ? draft.categoryIds.filter((x) => x !== c.id) : [...draft.categoryIds, c.id])}
                />
                {c.name}
              </label>
            );
          })}
        </fieldset>

        <label>
          Ile zgód na pominięcie
          <select value={draft.skipThreshold} onChange={(e) => set('skipThreshold', Number(e.currentTarget.value))}>
            <option value={1}>1 zgoda</option>
            <option value={2}>2 zgody</option>
            <option value={3}>3 zgody</option>
          </select>
        </label>

        <button className="btn btn--primary" type="submit" disabled={busy || !draft.name.trim() || !draft.adminName.trim() || draft.categoryIds.length === 0}>
          Utwórz grę
        </button>
      </form>
    </div>
  );
}