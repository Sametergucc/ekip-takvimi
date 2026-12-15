"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { AvatarGroup, AvatarGroupOverflow } from "@astryxdesign/core/AvatarGroup";
import { Badge } from "@astryxdesign/core/Badge";
import { Switch } from "@astryxdesign/core/Switch";
import { Check, ChevronDown, CodeXml, Copy, KeyRound, Plus, RefreshCw, ShieldCheck, UserMinus, UsersRound } from "lucide-react";
import type { Member, Team } from "@/lib/contracts";
import { client, errorText } from "@/lib/client/api";
import { TeamHackathons } from "./team-hackathons";

type Props = {
  teams: Team[];
  onChanged: () => Promise<void>;
  showHackathons: boolean;
  onSectionChange: (showHackathons: boolean) => void;
};

export function TeamSettings({ teams, onChanged, showHackathons, onSectionChange }: Props) {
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

  const teamPicker = teams.length > 1 && team && (
    <label className={showHackathons ? "team-filter team-picker" : "team-filter"}>
      <span>Ekip seç</span>
      <span className="select-shell select-shell-full">
        <select aria-label="Ekip seç" value={team.id} onChange={(event) => setSelected(event.target.value)}>
          {teams.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <ChevronDown className="select-chevron" size={14} aria-hidden="true" />
      </span>
    </label>
  );

  return (
    <section className="workspace-section settings-grid">
      <header className="section-title section-intro">
        <h1>Ekibim</h1>
        <p className="muted">Ortak takvimler oluştur, davet koduyla katıl ve müsaitlik paylaşımını yönet.</p>
        <nav aria-label="Ekip bölümleri" className="team-sections row">
          <button type="button" aria-current={!showHackathons ? "page" : undefined} onClick={() => onSectionChange(false)}>
            <UsersRound size={16} aria-hidden="true" />Genel
          </button>
          <button type="button" aria-current={showHackathons ? "page" : undefined} onClick={() => onSectionChange(true)}>
            <CodeXml size={16} aria-hidden="true" />Hackathonlar
          </button>
        </nav>
      </header>

      {showHackathons ? <>
        {teamPicker}
        {team ? <TeamHackathons key={team.id} team={team} /> : <section className="team-hackathons panel stack">
          <h2>Hackathonlar</h2>
          <p className="muted">Hackathon eklemek için bir ekip oluştur veya bir ekibe katıl.</p>
          <p><button type="button" onClick={() => onSectionChange(false)}>Ekip ayarlarına git</button></p>
        </section>}
      </> : <>
        <section className="stack">
          <form className="panel stack" onSubmit={create}>
            <header className="card-heading">
              <span className="card-icon"><Plus size={16} aria-hidden="true" /></span>
              <div>
                <h2>Yeni ekip</h2>
                <p className="muted">Paylaşımlı takvim ve davet kodu oluştur.</p>
              </div>
            </header>
            <label>
              Yeni ekip adı
              <input name="name" placeholder="Örn. Tasarım Ekibi" required maxLength={120} />
            </label>
            <div>
              <button className="primary" disabled={busy}>
                <Plus size={16} aria-hidden="true" />Ekip oluştur
              </button>
            </div>
          </form>

          <form className="panel stack" onSubmit={join}>
            <header className="card-heading">
              <span className="card-icon"><KeyRound size={16} aria-hidden="true" /></span>
              <div>
                <h2>Kodla katıl</h2>
                <p className="muted">Yöneticinin paylaştığı ekip kodunu gir.</p>
              </div>
            </header>
            <label>
              Ekip kodu
              <input
                name="code"
                className="code-input"
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                required
                maxLength={64}
                autoCapitalize="characters"
                spellCheck={false}
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
              />
            </label>
            <div>
              <button disabled={busy}>
                <KeyRound size={16} aria-hidden="true" />Ekibe katıl
              </button>
            </div>
          </form>
        </section>

        <section className="stack">
          {team ? (
            <>
              {teamPicker}
              <TeamMembers
                key={team.id}
                team={team}
                code={issued?.teamId === team.id ? issued.code : undefined}
                onChanged={onChanged}
                onCodeChanged={(code) => setIssued(code ? { teamId: team.id, code } : undefined)}
              />
            </>
          ) : (
            <section className="panel team-empty">
              <span className="team-empty-badge" aria-hidden="true">
                <UsersRound size={24} />
              </span>
              <h2>Henüz ekibin yok</h2>
              <p className="muted">Soldaki karttan yeni bir ekip oluşturabilir veya yöneticinin paylaştığı kodla mevcut bir ekibe katılabilirsin.</p>
            </section>
          )}
        </section>

        {error ? <p role="alert" className="workspace-message error">{error}</p> : null}
      </>}
    </section>
  );
}

function TeamMembers({ team, code, onChanged, onCodeChanged }: {
  team: Team;
  code?: string;
  onChanged: () => Promise<void>;
  onCodeChanged: (code?: string) => void;
}) {
  const [members, setMembers] = useState<Member[]>();
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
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
      setCopied(false);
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
      setCopied(true);
      setNotice("Ekip kodu kopyalandı.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Ekip kodunu yukarıdaki alandan seçip kopyalayabilirsin.");
    }
  }

  const displayName = (member: Member) =>
    [member.first_name, member.last_name].filter(Boolean).join(" ") || member.email;

  return (
    <section className="panel stack team-detail-card">
      <header className="team-detail-header">
        <div>
          <h2>{team.name}</h2>
          <p className="muted">
            {members ? `${members.length} ekip üyesi` : "Ekip üyeleri"}
          </p>
        </div>
        {members && members.length > 0 ? (
          <AvatarGroup size="sm">
            {members.slice(0, 4).map((member) => (
              <Avatar key={member.user_id} name={displayName(member)} tooltip={false} />
            ))}
            {members.length > 4 ? <AvatarGroupOverflow count={members.length - 4} /> : null}
          </AvatarGroup>
        ) : null}
      </header>

      <section className="availability-box" aria-label="Planlama müsaitliği">
        <Switch
          label="Müsaitliğimi bu ekiple paylaş"
          description="Saat önerilerinde uygun kişi sayısı görünür. Kişisel etkinlik ayrıntıların gizli kalır."
          value={team.share_availability}
          isDisabled={busy}
          onChange={(share) => {
            void change(async () => {
              await client.shareAvailability(team.id, share);
              await onChanged();
            });
          }}
        />
      </section>

      {!members && !error ? <p role="status" className="muted">Üyeler yükleniyor…</p> : null}

      <ul className="members">
        {members?.map((member) => {
          const fullName = displayName(member);
          return (
            <li className="member-row" key={member.user_id}>
              <span className="member-identity">
                <Avatar name={fullName} size="sm" tooltip={false} />
                <span className="member-info">
                  <strong>{fullName}</strong>
                  <Badge
                    variant={member.role === "admin" ? "blue" : "neutral"}
                    label={member.role === "admin" ? "Yönetici" : "Üye"}
                  />
                </span>
              </span>
              {admin && member.role === "member" ? (
                <button className="ghost-button member-remove" disabled={busy} onClick={() => remove(member)}>
                  <UserMinus size={14} aria-hidden="true" />Üyeyi çıkar
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {admin ? (
        <section className="invite-code-box stack">
          <header className="invite-code-head">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Ekip davet kodu</span>
          </header>
          {shareCode ? (
            <label>
              Paylaşılacak ekip kodu
              <input
                className="code-input"
                readOnly
                value={shareCode}
                onFocus={(event) => event.target.select()}
              />
            </label>
          ) : null}
          <p className="row">
            {shareCode ? (
              <button type="button" onClick={copy}>
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                Kodu kopyala
              </button>
            ) : null}
            <button type="button" disabled={busy} onClick={rotateCode}>
              <RefreshCw size={15} aria-hidden="true" />Yeni ekip kodu oluştur
            </button>
          </p>
        </section>
      ) : null}

      {notice ? <p role="status" className="workspace-message">{notice}</p> : null}
      {error ? <p role="alert" className="workspace-message error">{error}</p> : null}
    </section>
  );
}
