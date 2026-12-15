"use client";

import { useEffect, useState } from "react";

type Props = { label: string; text: string; revision: number; onCreateNew: () => void };

export default function PlatformCopyCard({ label, text, revision, onCreateNew }: Props) {
  const [draft, setDraft] = useState(text), [editing, setEditing] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { setDraft(text); }, [text]);
  async function copy() { await navigator.clipboard.writeText(draft); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
  return <div className="copy-card platform-copy-card">
    <h3>{label}{revision > 0 ? ` · Version ${revision + 1}` : ""}</h3>
    {editing ? <textarea className="platform-copy-editor" value={draft} onChange={event => setDraft(event.target.value)} autoFocus /> : <p>{draft}</p>}
    <div className="platform-copy-actions">
      <button type="button" className={copied ? "copy-confirmed" : ""} onClick={() => void copy()}>{copied ? "Copied ✓" : `Copy ${label}`}</button>
      <button type="button" className="edit-copy" onClick={() => setEditing(value => !value)}>{editing ? "Save edit" : "Edit"}</button>
      <button type="button" className="reject-copy" onClick={() => { setEditing(false); onCreateNew(); }}>Reject &amp; create new</button>
    </div>
  </div>;
}
