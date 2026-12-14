"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, LogOut, UserRound, UsersRound } from "lucide-react";
import type { Profile, Team } from "@/lib/contracts";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { AuthScreen, Brand } from "./auth-screen";
import { Calendar } from "./calendar";
import { ProfilePanel } from "./profile-panel";
import { TeamSettings } from "./team-settings";

type Panel = "takvimim" | "ekibim" | "profilim";

const navigation = [
  { id: "takvimim", label: "Takvimim", Icon: CalendarDays },
  { id: "ekibim", label: "Ekibim", Icon: UsersRound },
  { id: "profilim", label: "Profilim", Icon: UserRound },
] as const;

export function Workspace() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [teams, setTeams] = useState<Team[]>([]);
  const [panel, setPanel] = useState<Panel>("takvimim");
  const [error, setError] = useState("");

  const refreshTeams = useCallback(async () => {
    setTeams(await client.teams());
  }, []);

  const refreshProfile = useCallback(async () => {
    setError("");
    try {
      setProfile(await client.profile());
      void refreshTeams().catch((failure) => setError(errorText(failure)));
    } catch (failure) {
      setProfile(null);
      if (!(failure instanceof RequestFailure && failure.status === 401)) setError(errorText(failure));
    }
  }, [refreshTeams]);

  useEffect(() => {
    function restoreView() {
      const view = new URLSearchParams(window.location.search).get("gorunum");
      setPanel(view === "ekibim" || view === "profilim" ? view : "takvimim");
    }
    restoreView();
    window.addEventListener("popstate", restoreView);
    void refreshProfile();
    return () => window.removeEventListener("popstate", restoreView);
  }, [refreshProfile]);

  function goTo(next: Panel, replace = false) {
    setPanel(next);
    const url = new URL(window.location.href);
    if (next === "takvimim") url.searchParams.delete("gorunum");
    else url.searchParams.set("gorunum", next);
    if (url.href !== window.location.href) {
      if (replace) history.replaceState(null, "", url);
      else history.pushState(null, "", url);
    }
  }

  async function signOut() {
    if (profile?.needs_password && !window.confirm("Hesabına tekrar giriş yapabilmek için çıkmadan önce Profilim ekranında parola belirle. Yine de çıkış yapılsın mı?")) return;
    try {
      await client.signOut();
      setError("");
      setProfile(null);
      setTeams([]);
      goTo("takvimim", true);
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  if (profile === undefined) return <section className="initial-state"><Brand /><p role="status">Takvimin açılıyor…</p></section>;

  if (!profile) return <>
    {error && <p className="session-error error" role="alert">{error}</p>}
    <AuthScreen onAuthenticated={async () => { goTo("takvimim", true); await refreshProfile(); }} />
  </>;

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email;
  const initials = ((profile.first_name?.[0] ?? "") + (profile.last_name?.[0] ?? "") || profile.email[0]).toLocaleUpperCase("tr-TR");

  return <div className="workspace">
    <header className="app-header">
      <div className="app-header-inner">
        <Brand />
        <nav className="app-navigation" aria-label="Çalışma alanı">
          {navigation.map(({ id, label, Icon }) => <button type="button" key={id}
            aria-current={panel === id ? "page" : undefined} onClick={() => goTo(id)}>
            <Icon aria-hidden="true" size={17} />{label}
          </button>)}
        </nav>
        <div className="account-actions">
          <button type="button" className="account-button" aria-label="Profilimi aç" onClick={() => goTo("profilim")}>
            <span className="avatar" aria-hidden="true">{initials}</span><span className="account-name">{name}</span>
          </button>
          <button type="button" className="icon-button logout-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={signOut}>
            <LogOut aria-hidden="true" size={17} />
          </button>
        </div>
      </div>
    </header>
    <div className="app-content">
      {error && <p className="workspace-message error" role="alert">{error}</p>}
      {panel === "ekibim" ? <TeamSettings teams={teams} onChanged={refreshTeams} /> :
        panel === "profilim" ? <ProfilePanel profile={profile} onSave={setProfile} /> :
          <Calendar key={profile.time_zone} teams={teams} timeZone={profile.time_zone} />}
    </div>
  </div>;
}
