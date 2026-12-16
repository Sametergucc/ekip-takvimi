"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { ChevronRight } from "lucide-react";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { noteContentLimit, noteSectionLabels, noteSections, noteTitleLimit, type NoteSection, type PersonalNote } from "@/lib/personal-notes";
import styles from "./personal-notes.module.css";

function displayTitle(note: PersonalNote) {
  return note.title || note.content.split("\n", 1)[0].slice(0, 120) || "Başlıksız not";
}

export function PersonalNotes({ timeZone }: { timeZone: string }) {
  const [notes, setNotes] = useState<PersonalNote[] | null>(null);
  const [section, setSection] = useState<NoteSection>("general");
  const [editing, setEditing] = useState<PersonalNote | null>(null);
  const [destination, setDestination] = useState<NoteSection>("general");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const newNoteId = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    client.personalNotes(controller.signal).then((records) => {
      if (!controller.signal.aborted) setNotes(records);
    }).catch((failure) => {
      if (!controller.signal.aborted) setLoadError(errorText(failure));
    });
    return () => controller.abort();
  }, [attempt]);

  const dateFormat = new Intl.DateTimeFormat("tr-TR", { timeZone, day: "numeric", month: "short", year: "numeric" });
  const sectionNotes = notes?.filter((note) => note.section === section);
  const dirty = title !== (editing?.title ?? "") || content !== (editing?.content ?? "") || Boolean(editing && destination !== editing.section);

  function reloadNotes() {
    setLoadError("");
    setNotes(null);
    setAttempt((value) => value + 1);
  }

  function resetEditor() {
    setEditing(null);
    setTitle("");
    setContent("");
    newNoteId.current = null;
  }

  function openNote(note: PersonalNote) {
    if (editing?.id === note.id && editing.version === note.version) {
      textArea.current?.focus();
      return;
    }
    if (dirty && !window.confirm("Kaydedilmemiş değişiklikler bırakılıp bu not açılsın mı?")) return;
    newNoteId.current = null;
    setEditing(note);
    setDestination(note.section);
    setTitle(note.title);
    setContent(note.content);
    setError("");
    setNotice("");
    textArea.current?.focus();
  }

  function showFailure(failure: unknown) {
    setError(errorText(failure));
    if (failure instanceof RequestFailure && (failure.status === 404 || failure.status === 409)) reloadNotes();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !notes || !content.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    const fields = { section: editing ? destination : section, title, content };
    try {
      const saved = editing
        ? await client.updateNote(editing.id, editing.version, fields)
        : await client.createNote(newNoteId.current ??= crypto.randomUUID(), fields);
      setNotes((previous) => [saved, ...(previous ?? []).filter((note) => note.id !== saved.id)]);
      setSection(saved.section);
      resetEditor();
      setNotice("Not kaydedildi.");
    } catch (failure) {
      showFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || busy || !notes || !window.confirm("Bu not silinsin mi?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await client.deleteNote(editing.id, editing.version);
      setNotes((previous) => (previous ?? []).filter((note) => note.id !== editing.id));
      resetEditor();
      setNotice("Not silindi.");
    } catch (failure) {
      showFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`workspace-section ${styles.page}`} aria-labelledby="notes-heading">
      <header className="section-title">
        <Heading level={1} id="notes-heading">Notlarım</Heading>
      </header>
      <nav className={styles.sections} aria-label="Not bölümleri">
        {noteSections.map((item) => <button key={item} type="button" aria-pressed={section === item} disabled={busy}
          onClick={() => { setSection(item); setNotice(""); }}>
          {noteSectionLabels[item]}
        </button>)}
      </nav>

      <section className={styles.layout}>
        <form className={styles.editor} aria-labelledby="note-editor-heading" onSubmit={save}>
          <Heading level={2} id="note-editor-heading">{editing ? "Notu düzenle" : "Yeni not"}</Heading>
          <label className={styles.field}>
            Başlık (isteğe bağlı)
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={noteTitleLimit} disabled={busy} />
          </label>
          {editing && <label className={styles.field}>
            Bölüm
            <select value={destination} onChange={(event) => setDestination(event.target.value as NoteSection)} disabled={busy}>
              {noteSections.map((item) => <option key={item} value={item}>{noteSectionLabels[item]}</option>)}
            </select>
          </label>}
          <label className={styles.field}>
            Not
            <textarea ref={textArea} value={content} onChange={(event) => setContent(event.target.value)} rows={6}
              required disabled={busy} placeholder="Notunu buraya yaz…" maxLength={noteContentLimit} />
          </label>

          {error && <p className="workspace-message error" role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <footer className={styles.actions}>
            <Button label={busy ? "İşleniyor…" : "Notu kaydet"} type="submit" variant="primary" isDisabled={busy || !notes || !content.trim()} />
            {editing && <>
              <button type="button" className="ghost-button" disabled={busy} onClick={() => { resetEditor(); setError(""); }}>Vazgeç</button>
              <button type="button" className="danger-button" disabled={busy || !notes} onClick={remove}>Notu sil</button>
            </>}
          </footer>
        </form>

        <section className={styles.library} aria-labelledby="saved-notes-heading">
          <Heading level={2} id="saved-notes-heading">Kayıtlı notlar</Heading>
          {loadError ? <p className="workspace-message error" role="alert">{loadError} <button type="button" onClick={reloadNotes}>Tekrar dene</button></p>
            : !sectionNotes ? <p className={styles.empty} role="status">Notlar yükleniyor…</p>
              : sectionNotes.length === 0 ? <p className={styles.empty}>Bu bölümde henüz not yok.</p>
                : <ul className={styles.list}>
                  {sectionNotes.map((note) => <li key={note.id}>
                    <button type="button" className={styles.row} aria-current={editing?.id === note.id ? "true" : undefined}
                      aria-label={`${displayTitle(note)} notunu aç`} disabled={busy} onClick={() => openNote(note)}>
                      <strong>{displayTitle(note)}</strong>
                      {note.title && note.content && <small>{note.content}</small>}
                      <time dateTime={note.updated_at}>{dateFormat.format(new Date(note.updated_at))}</time>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </li>)}
                </ul>}
        </section>
      </section>
    </section>
  );
}
