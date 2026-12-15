"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Link } from "@astryxdesign/core/Link";
import { Pencil, Plus } from "lucide-react";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import type { Hackathon, HackathonFields, Team } from "@/lib/contracts";
import { dateOf } from "@/lib/dates";

const dateFormat = { day: "numeric", month: "long", year: "numeric" } as const;

export function TeamHackathons({ team }: { team: Team }) {
  const [result, setResult] = useState<{ records: Hackathon[]; error: string }>();
  const [editor, setEditor] = useState<Hackathon | "new" | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    client.hackathons(team.id, controller.signal).then((records) => {
      if (!controller.signal.aborted) setResult({ records, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ records: [], error: errorText(error) });
    });
    return () => controller.abort();
  }, [team.id, revision]);

  function reload() {
    setEditor(null);
    setResult(undefined);
    setRevision((number) => number + 1);
  }

  return <section className="team-hackathons panel stack" aria-labelledby="team-hackathons-title">
    <header className="row between">
      <section className="hackathon-header-copy">
        <h2 id="team-hackathons-title">Hackathonlar</h2>
        <p className="muted">{team.name}</p>
      </section>
      <button type="button" className="primary" disabled={!result || Boolean(result.error)} onClick={() => setEditor("new")}>
        <Plus size={17} aria-hidden="true" />Yeni hackathon
      </button>
    </header>
    {!result && <p role="status" className="muted">Hackathonlar yükleniyor…</p>}
    {result?.error && <section className="row">
      <p role="alert" className="error">{result.error}</p>
      <button type="button" onClick={reload}>Tekrar dene</button>
    </section>}
    {result && !result.error && result.records.length === 0 && <p className="muted">Bu ekipte henüz hackathon yok.</p>}
    {result && result.records.length > 0 && <ul className="hackathon-list">
      {result.records.map((record) => <li className="hackathon-row" key={record.id}>
        <section className="hackathon-details">
          <h3>{record.title}</h3>
          {record.note && <p className="hackathon-note muted">{record.note}</p>}
        </section>
        <dl className="hackathon-dates">
          <dt>Son başvuru</dt>
          <dd><time dateTime={record.application_deadline}>{dateOf(record.application_deadline).toLocaleString("tr-TR", dateFormat)}</time></dd>
          <dt>Son teslim</dt>
          <dd><time dateTime={record.submission_deadline}>{dateOf(record.submission_deadline).toLocaleString("tr-TR", dateFormat)}</time></dd>
        </dl>
        <section className="hackathon-actions row">
          {record.application_url && <Link href={record.application_url} isExternalLink newTabLabel="(yeni sekmede açılır)" hasUnderline>
            Başvuru bağlantısı
          </Link>}
          <button type="button" aria-label={record.title + " kaydını düzenle"} onClick={() => setEditor(record)}>
            <Pencil size={15} aria-hidden="true" />Düzenle
          </button>
        </section>
      </li>)}
    </ul>}
    {editor && <HackathonEditor teamId={team.id} record={editor === "new" ? undefined : editor}
      onClose={() => setEditor(null)} onChanged={reload} />}
  </section>;
}

function HackathonEditor({ teamId, record, onClose, onChanged }: {
  teamId: string;
  record?: Hackathon;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch (failure) {
      setError(errorText(failure));
      setStale(failure instanceof RequestFailure && (failure.status === 409 || (Boolean(record) && failure.status === 404)));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const fields: HackathonFields = {
      title: value("title"),
      application_deadline: value("application_deadline"),
      submission_deadline: value("submission_deadline"),
      note: value("note") || null,
      application_url: value("application_url") || null,
    };
    if (fields.submission_deadline < fields.application_deadline) {
      setError("Son teslim tarihi son başvuru tarihinden önce olamaz.");
      return;
    }
    void change(() => record
      ? client.updateHackathon(teamId, record.id, { ...fields, version: record.version })
      : client.createHackathon(teamId, fields));
  }

  function remove() {
    if (record && window.confirm(`“${record.title}” kaydı silinsin mi?`)) {
      void change(() => client.deleteHackathon(teamId, record.id, record.version));
    }
  }

  return <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) onClose(); }}
    purpose={busy ? "required" : "form"} width="min(34rem, calc(100vw - 2rem))" maxHeight="90dvh" padding={3}>
    <DialogHeader title={record ? "Hackathonu düzenle" : "Yeni hackathon"} />
    <form className="calendar-editor" onSubmit={save}>
      <label>Hackathon adı<input name="title" defaultValue={record?.title} required maxLength={200} /></label>
      <section className="row">
        <label>Son başvuru tarihi<input type="date" name="application_deadline" defaultValue={record?.application_deadline} required max="9999-12-31" /></label>
        <label>Son teslim tarihi<input type="date" name="submission_deadline" defaultValue={record?.submission_deadline} required max="9999-12-31" /></label>
      </section>
      <label>Hackathon notu<textarea name="note" defaultValue={record?.note ?? ""} maxLength={5000} /></label>
      <label>Başvuru bağlantısı<input type="url" name="application_url" defaultValue={record?.application_url ?? ""} maxLength={2048} placeholder="https://" /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <footer className="row">
        <button className="primary" disabled={busy || stale}>Kaydet</button>
        {record && <button type="button" onClick={remove} disabled={busy || stale}>Sil</button>}
        {stale && <button type="button" onClick={onChanged}>Güncel listeyi yükle</button>}
        <button type="button" onClick={onClose} disabled={busy}>Kapat</button>
      </footer>
    </form>
  </Dialog>;
}
