"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Copy, KeyRound, Plus, UsersRound } from "lucide-react";
import type { Member, Team } from "@/lib/contracts";
import { client, errorText } from "@/lib/client/api";

type Props = {
  teams: Team[];
  onChanged: () => Promise<void>;
};

export function TeamSettings({ teams, onChanged }: Props) {
  const [selected, setSelected] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [issued, setIssued] = useState<{ teamId: string; code: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const team = teams.find(({ id }) => id === selected) ?? teams[0];

  async function change(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      await onChanged();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name"));
    void change(async () => {
      const created = await client.createTeam(name);
      setIssued({ teamId: created.id, code: created.code });
      setSelected(created.id);
      form.reset();
    });
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(async () => {
      const { team_id } = await client.joinTeam(joinCode);
      setJoinCode("");
      setSelected(team_id);
    });
  }

  return <section className="workspace-section settings-grid">
    <header className="section-title"><h1>Ekibim</h1></header>
    <section className="stack">
      <form className="panel stack" onSubmit={create}>
        <h2>Yeni ekip</h2>
        <label>Yeni ekip adı<input name="name" required maxLength={120} /></label>
        <div><button className="primary" disabled={busy}><Plus size={17} aria-hidden="true" />Ekip oluştur</button></div>
      </form>
      <form className="panel stack" onSubmit={join}>
        <h2>Kodla katıl</h2>
        <label>Ekip kodu<input name="code" required maxLength={64} autoCapitalize="characters" spellCheck={false}
          value={joinCode} onChange={(event) => setJoinCode(event.target.value)} /></label>
        <div><button disabled={busy}><KeyRound size={17} aria-hidden="true" />Ekibe katıl</button></div>
      </form>
    </section>
    <section className="stack">
    {team ? <>
      {teams.length > 1 && <label className="team-filter">Ekip seç
        <select value={team.id} onChange={(event) => setSelected(event.target.value)}>
          {teams.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <TeamMembers
        key={team.id} team={team} code={issued?.teamId === team.id ? issued.code : undefined}
        onCodeChanged={(code) => setIssued(code ? { teamId: team.id, code } : undefined)}
      />
    </> : <section className="panel team-empty"><UsersRound aria-hidden="true" size={26} /><h2>Henüz ekibin yok</h2><p className="muted">Bir ekip oluştur ya da yöneticinin paylaştığı kodla katıl.</p></section>}
    </section>
    {error ? <p role="alert" className="error">{error}</p> : null}
  </section>;
}

function TeamMembers({ team, code, onCodeChanged }: {
  team: Team;
  code?: string;
  onCodeChanged: (code?: string) => void;
}) {
  const [members, setMembers] = useState<Member[]>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const admin = team.role === "admin";
  const shareCode = code?.match(/.{4}/g)?.join("-");

  useEffect(() => {
    const controller = new AbortController();
    client.members(team.id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setMembers(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorText(failure));
    });
    return () => controller.abort();
  }, [team.id]);

  async function change(operation: () => Promise<void>) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await operation();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  function rotateCode() {
    if (!window.confirm("Yeni kod oluşturulsun mu? Önceki kod geçersiz olur.")) return;
    void change(async () => {
      const next = await client.rotateCode(team.id);
      onCodeChanged(next.code);
    });
  }

  function remove(member: Member) {
    if (!window.confirm(member.email + " ekipten çıkarılsın mı? Ekip kodu da geçersiz olur.")) return;
    void change(async () => {
      await client.removeMember(team.id, member.user_id);
      setMembers((current) => current?.filter((entry) => entry.user_id !== member.user_id));
      onCodeChanged();
      setNotice("Üye çıkarıldı. Yeni kişileri almak için yeni ekip kodu oluşturabilirsin.");
    });
  }

  async function copy() {
    if (!shareCode) return;
    try {
      await navigator.clipboard.writeText(shareCode);
      setNotice("Ekip kodu kopyalandı.");
    } catch {
      setNotice("Ekip kodunu yukarıdaki alandan seçip kopyalayabilirsin.");
    }
  }

  return <section className="panel stack">
    <header><h2>{team.name}</h2><p className="muted">Ekip üyeleri</p></header>
    {!members && !error ? <p role="status">Üyeler yükleniyor…</p> : null}
    <ul className="members">
      {members?.map((member) => <li className="row between" key={member.user_id}>
        <span className="member-info">
          <strong>{[member.first_name, member.last_name].filter(Boolean).join(" ") || member.email}</strong>
          <small>{member.role === "admin" ? "Yönetici" : "Üye"}</small>
        </span>
        {admin && member.role === "member" ? <button disabled={busy} onClick={() => remove(member)}>Üyeyi çıkar</button> : null}
      </li>)}
    </ul>
    {admin ? <>
      {shareCode ? <label>Paylaşılacak ekip kodu<input readOnly value={shareCode} onFocus={(event) => event.target.select()} /></label> : null}
      <p className="row">
        {shareCode ? <button onClick={copy}><Copy size={16} aria-hidden="true" />Kodu kopyala</button> : null}
        <button disabled={busy} onClick={rotateCode}>Yeni ekip kodu oluştur</button>
      </p>
    </> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {error ? <p role="alert" className="error">{error}</p> : null}
  </section>;
}
