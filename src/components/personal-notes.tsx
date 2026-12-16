"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import type { Team } from "@/lib/contracts";
import { noteContentLimit, noteSectionLabels, noteSections, noteTitleLimit, type NoteSection, type PersonalNote } from "@/lib/personal-notes";
import styles from "./personal-notes.module.css";

const editorTransition = { type: "spring", bounce: 0.05, duration: 0.3 } as const;
type NoteScope = string | null;
type NoteList = { teamId: NoteScope; records: PersonalNote[] | null; error?: string };

function displayTitle(note: PersonalNote) {
  return note.title || note.content.split("\n", 1)[0].slice(0, 120) || "Başlıksız not";
}

export function PersonalNotes({ timeZone, userId, teams, preferredTeamId }: {
  timeZone: string; userId: string; teams: Team[]; preferredTeamId?: string;
}) {
  const editorId = useId();
  const [editorOpen, setEditorOpen] = useState(false);
  const [list, setList] = useState<NoteList | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<NoteScope>();
  const [section, setSection] = useState<NoteSection>("general");
  const [editing, setEditing] = useState<PersonalNote | null>(null);
  const [destination, setDestination] = useState<NoteSection>("general");
  const [visibility, setVisibility] = useState<NoteScope>();
  const [showTitle, setShowTitle] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const newNoteId = useRef<string | null>(null);

  const defaultTeam = preferredTeamId ?? (teams.length === 1 ? teams[0].id : null);
  const requestedTeam = selectedTeam === undefined ? defaultTeam : selectedTeam;
  const activeTeam = teams.find((team) => team.id === requestedTeam);
  const teamId = activeTeam?.id ?? null;
  const notes = list?.teamId === teamId ? list.records : null;
  const loadError = list?.teamId === teamId ? list.error : undefined;
  const readOnly = Boolean(editing && editing.owner_id !== userId);

  useEffect(() => {
    const controller = new AbortController();
    client.personalNotes(teamId, controller.signal).then((records) => {
      if (!controller.signal.aborted) setList({ teamId, records });
    }).catch((failure) => {
      if (!controller.signal.aborted) setList({ teamId, records: null, error: errorText(failure) });
    });
    return () => controller.abort();
  }, [attempt, teamId]);

  const dateFormat = new Intl.DateTimeFormat("tr-TR", { timeZone, day: "numeric", month: "short", year: "numeric" });
  const sectionNotes = notes?.filter((note) => note.section === section);
  const dirty = title !== (editing?.title ?? "") || content !== (editing?.content ?? "") ||
    Boolean(editing && (destination !== editing.section || visibility !== editing.team_id));

  const resetEditor = useCallback(() => {
    setEditing(null);
    setVisibility(undefined);
    setShowTitle(false);
    setTitle("");
    setContent("");
    newNoteId.current = null;
  }, []);

  const closeEditor = useCallback((restoreFocus: boolean) => {
    setEditorOpen(false);
    if (readOnly) resetEditor();
    if (!restoreFocus) return;
    window.requestAnimationFrame(() => {
      const previous = returnFocus.current;
      const target = previous?.isConnected && !previous.matches(":disabled") ? previous : trigger.current;
      target?.focus();
    });
  }, [readOnly, resetEditor]);

  useEffect(() => {
    if (!editorOpen || busy) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !popover.current?.contains(target) && !trigger.current?.contains(target)) closeEditor(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeEditor(true);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, closeEditor, editorOpen]);

  function reloadNotes() {
    setList(null);
    setAttempt((value) => value + 1);
  }

  function revealEditor(from: HTMLElement) {
    returnFocus.current = from;
    flushSync(() => setEditorOpen(true));
    (textArea.current ?? backButton.current)?.focus();
  }

  function createOrResume(from: HTMLButtonElement) {
    if (visibility === undefined) setVisibility(teamId);
    revealEditor(from);
  }

  function openNote(note: PersonalNote, from: HTMLButtonElement) {
    if (editing?.id === note.id && editing.version === note.version) {
      revealEditor(from);
      return;
    }
    if (dirty && !window.confirm("Kaydedilmemiş değişiklikler bırakılıp bu not açılsın mı?")) return;
    newNoteId.current = null;
    setEditing(note);
    setDestination(note.section);
    setVisibility(note.team_id);
    setTitle(note.title);
    setContent(note.content);
    setError("");
    setNotice("");
    revealEditor(from);
  }

  function showFailure(failure: unknown) {
    setError(errorText(failure));
    if (failure instanceof RequestFailure && (failure.status === 404 || failure.status === 409)) reloadNotes();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || readOnly || !notes || !content.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    const fields = { section: editing ? destination : section, title, content, team_id: visibility ?? null };
    try {
      const saved = editing
        ? await client.updateNote(editing.id, editing.version, fields)
        : await client.createNote(newNoteId.current ??= crypto.randomUUID(), fields);
      if (saved.team_id === teamId) {
        setList({ teamId, records: [saved, ...notes.filter((note) => note.id !== saved.id)] });
      } else {
        setList(null);
      }
      setSelectedTeam(saved.team_id);
      setSection(saved.section);
      resetEditor();
      closeEditor(true);
      setNotice(saved.team_id && editing?.team_id !== saved.team_id ? "Not ekiple paylaşıldı." : "Not kaydedildi.");
    } catch (failure) {
      showFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || readOnly || busy || !notes || !window.confirm("Bu not silinsin mi?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await client.deleteNote(editing.id, editing.version);
      setList({ teamId, records: notes.filter((note) => note.id !== editing.id) });
      resetEditor();
      closeEditor(true);
      setNotice("Not silindi.");
    } catch (failure) {
      showFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`workspace-section ${styles.page}`} aria-labelledby="notes-heading">
      <header className={`section-title ${styles.toolbar}`}>
        <Heading level={1} id="notes-heading">Notlarım</Heading>
        <MotionConfig reducedMotion="user" transition={editorTransition}>
          <motion.button ref={trigger} type="button" layoutId={editorId} className={styles.trigger}
            style={{ borderRadius: "var(--radius)" }} aria-haspopup="dialog" aria-expanded={editorOpen}
            aria-controls={editorOpen ? editorId : undefined} tabIndex={editorOpen ? -1 : 0}
            onClick={(event) => createOrResume(event.currentTarget)}>
            <Plus size={16} aria-hidden="true" />
            <motion.span layoutId={`${editorId}-label`}>{editing ? "Nota dön" : "Not ekle"}</motion.span>
          </motion.button>
          <AnimatePresence initial={false}>
            {editorOpen && <motion.section key="editor" ref={popover} id={editorId} layoutId={editorId}
              className={styles.popover} style={{ borderRadius: "var(--panel-radius)" }}
              role="dialog" aria-labelledby={`${editorId}-heading`}>
              <form className={styles.editor} onSubmit={save}>
                <section className={styles.editorHeader}>
                  <motion.h2 id={`${editorId}-heading`} layoutId={`${editorId}-label`} layout="position">
                    {readOnly ? "Ekip notu" : editing ? "Notu düzenle" : "Not ekle"}
                  </motion.h2>
                  {!showTitle && !editing && <button type="button" className="text-button" disabled={busy} onClick={() => {
                    flushSync(() => setShowTitle(true));
                    titleInput.current?.focus();
                  }}>Başlık ekle</button>}
                </section>
                {readOnly ? <>
                  {editing?.title && <strong className={styles.noteText}>{editing.title}</strong>}
                  <p className={styles.noteText}>{editing?.content}</p>
                </> : <>
                  {(showTitle || editing) && <label className={styles.field}>
                    Başlık (isteğe bağlı)
                    <input ref={titleInput} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={noteTitleLimit} disabled={busy} />
                  </label>}
                  {editing && <label className={styles.field}>
                    Bölüm
                    <select value={destination} onChange={(event) => setDestination(event.target.value as NoteSection)} disabled={busy}>
                      {noteSections.map((item) => <option key={item} value={item}>{noteSectionLabels[item]}</option>)}
                    </select>
                  </label>}
                  <textarea className={styles.noteInput} ref={textArea} aria-label="Not" value={content}
                    onChange={(event) => setContent(event.target.value)} rows={4} required disabled={busy}
                    placeholder="Notunu buraya yaz…" maxLength={noteContentLimit} />
                  {teams.length > 0 && <label className={styles.field}>
                    Kimler görebilir?
                    <select value={visibility ?? ""} onChange={(event) => setVisibility(event.target.value || null)} disabled={busy}>
                      <option value="">Yalnızca ben</option>
                      {teams.map((team) => <option key={team.id} value={team.id}>{team.name} üyeleri</option>)}
                    </select>
                  </label>}
                </>}
                {error && <p className="workspace-message error" role="alert">{error}</p>}
                <footer className={styles.actions}>
                  <button ref={backButton} type="button" className={styles.back} aria-label="Not penceresini kapat"
                    disabled={busy} onClick={() => closeEditor(true)}><ArrowLeft size={17} aria-hidden="true" /></button>
                  {editing && !readOnly && <>
                    <button type="button" className="ghost-button" disabled={busy}
                      onClick={() => { resetEditor(); setError(""); closeEditor(true); }}>Vazgeç</button>
                    <button type="button" className="danger-button" disabled={busy || !notes} onClick={remove}>Notu sil</button>
                  </>}
                  {!readOnly && <Button label="Notu kaydet" type="submit" variant="primary" isLoading={busy} isDisabled={!notes || !content.trim()} />}
                </footer>
              </form>
            </motion.section>}
          </AnimatePresence>
        </MotionConfig>
      </header>
      <section className={styles.filters} aria-label="Not filtreleri">
        <nav className={styles.sections} aria-label="Not bölümleri">
          {noteSections.map((item) => <button key={item} type="button" aria-pressed={section === item} disabled={busy}
            onClick={() => { setSection(item); setNotice(""); }}>
            {noteSectionLabels[item]}
          </button>)}
        </nav>
        {teams.length > 0 && <label className={`${styles.field} ${styles.scope}`}>
          Not alanı
          <select value={teamId ?? ""} disabled={busy} onChange={(event) => {
            setSelectedTeam(event.target.value || null);
            setNotice("");
          }}>
            <option value="">Kişisel notlar</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>}
      </section>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <section className={styles.library} aria-labelledby="saved-notes-heading">
        <Heading level={2} id="saved-notes-heading">{activeTeam ? "Ekip notları" : "Kişisel notlar"}</Heading>
        {loadError ? <p className="workspace-message error" role="alert">{loadError} <button type="button" onClick={reloadNotes}>Tekrar dene</button></p>
          : !sectionNotes ? <p className={styles.empty} role="status">Notlar yükleniyor…</p>
            : sectionNotes.length === 0 ? <p className={styles.empty}>Bu bölümde henüz not yok.</p>
              : <ul className={styles.list}>
                {sectionNotes.map((note) => <li key={note.id}>
                  <button type="button" className={styles.row} aria-current={editorOpen && editing?.id === note.id ? "true" : undefined}
                    aria-label={`${displayTitle(note)} notunu aç`} disabled={busy} onClick={(event) => openNote(note, event.currentTarget)}>
                    <strong>{displayTitle(note)}</strong>
                    {note.title && note.content && <small>{note.content}</small>}
                    <time dateTime={note.updated_at}>{dateFormat.format(new Date(note.updated_at))}</time>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>)}
              </ul>}
      </section>
    </section>
  );
}
