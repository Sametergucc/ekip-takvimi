"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Profile, Team } from "@/lib/contracts";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { Calendar } from "./calendar";
import { TeamSettings } from "./team-settings";

type Panel = "personal" | "combined" | "teams";

export function Workspace() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [teams, setTeams] = useState<Team[]>([]);
  const [panel, setPanel] = useState<Panel>("personal");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pendingCode, setPendingCode] = useState("");
  const [joinedTeamId, setJoinedTeamId] = useState("");

  const refreshTeams = useCallback(async () => {
    setTeams(await client.teams());
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const user = await client.profile();
      setProfile(user);
      await refreshTeams();
    } catch (failure) {
      if (failure instanceof RequestFailure && failure.status === 401) {
        setProfile(null);
        return;
      }
      setError(errorText(failure));
      setProfile((current) => current ?? null);
    }
  }, [refreshTeams]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  async function finishSignIn(code: string) {
    setError("");
    if (code) {
      setPanel("teams");
      try {
        const { team_id } = await client.joinTeam(code);
        setJoinedTeamId(team_id);
        setNotice("Ekibe katıldın.");
      } catch (failure) {
        setPendingCode(code);
        setError(errorText(failure));
      }
    }
    await refreshProfile();
  }

  async function signOut() {
    setError("");
    try {
      await client.signOut();
      setProfile(null);
      setPanel("personal");
      setTeams([]);
      setNotice("");
      setPendingCode("");
      setJoinedTeamId("");
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <div className="stack">
    <header className="row between">
      <h1>Ekip Takvimi</h1>
      {profile ? <div className="row"><span>{profile.email}</span><button onClick={signOut}>Çıkış yap</button></div> : null}
    </header>
    {notice ? <p role="status">{notice}</p> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
    {profile === undefined ? <p role="status">Oturum kontrol ediliyor…</p> : null}
    {profile === null ? <AuthForm onAuthenticated={finishSignIn} /> : null}
    {profile ? <>
      <nav className="row" aria-label="Takvim alanları">
        <button aria-pressed={panel === "personal"} onClick={() => setPanel("personal")}>Kişisel Takvim</button>
        <button aria-pressed={panel === "combined"} onClick={() => setPanel("combined")}>Büyük Takvim</button>
        <button aria-pressed={panel === "teams"} onClick={() => { setPanel("teams"); void refreshTeams().catch((failure) => setError(errorText(failure))); }}>Ekipler</button>
      </nav>
      {panel === "teams" ? <TeamSettings teams={teams} initialJoinCode={pendingCode} initialTeamId={joinedTeamId} onChanged={async () => {
        await refreshTeams();
        setPendingCode("");
        setError("");
      }} /> :
        <Calendar key={panel + "-" + profile.time_zone} teams={teams} personal={panel === "personal"} timeZone={profile.time_zone} />}
      <TimeZoneForm current={profile.time_zone} onSave={setProfile} />
    </> : null}
  </div>;
}

function AuthForm({ onAuthenticated }: { onAuthenticated: (code: string) => Promise<void> }) {
  const [signingUp, setSigningUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const code = String(form.get("code")).trim();
    setBusy(true);
    setError("");
    try {
      if (signingUp) await client.signUp(email, password);
      else await client.signIn(email, password);
      await onAuthenticated(code);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel narrow stack">
    <h2>{signingUp ? "Kayıt ol" : "Giriş yap"}</h2>
    <form onSubmit={submit}>
      <label>E-posta<input name="email" type="email" autoComplete="email" required /></label>
      <label>Parola<input name="password" type="password" minLength={signingUp ? 8 : undefined} autoComplete={signingUp ? "new-password" : "current-password"} required /></label>
      <label>Ekip kodu (isteğe bağlı)<input name="code" maxLength={64} autoCapitalize="characters" spellCheck={false} /></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="row">
        <button className="primary" disabled={busy}>{signingUp ? "Hesap oluştur" : "Giriş yap"}</button>
        <button type="button" disabled={busy} onClick={() => {
          setSigningUp(!signingUp);
          setError("");
        }}>
          {signingUp ? "Giriş ekranına dön" : "Kayıt ekranına geç"}
        </button>
      </div>
    </form>
  </section>;
}

function TimeZoneForm({ current, onSave }: { current: string; onSave: (profile: Profile) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const zone = String(new FormData(event.currentTarget).get("zone"));
    setError("");
    setBusy(true);
    try {
      onSave(await client.setTimeZone(zone));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <form className="panel narrow" onSubmit={save}>
    <div className="row">
      <label>Saat dilimi<input key={current} name="zone" defaultValue={current} placeholder="Europe/Istanbul" required /></label>
      <button disabled={busy}>Saat dilimini kaydet</button>
    </div>
    {error ? <p className="error" role="alert">{error}</p> : null}
  </form>;
}
