import { type ChangeEvent, useState } from "react";

import { formatMutezAsTez } from "../amount";
import { type TzelViewStatus, parseTzelViewStatus } from "../watchOnly";

const MAX_WATCH_STATUS_BYTES = 5 * 1024 * 1024;
const NOTES_PER_PAGE = 10;
const WATCH_GUIDE = "https://github.com/trilitech/tzel/blob/main/docs/wallet_detection_service.md";

export const TzelWatchView = () => {
  const [status, setStatus] = useState<TzelViewStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);

  const importStatus = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }
    setLoading(true);
    setError(null);
    setStatus(null);
    setPage(0);
    try {
      if (file.size > MAX_WATCH_STATUS_BYTES) {
        throw new Error("Choose a watch-wallet status file under 5 MB.");
      }
      setStatus(parseTzelViewStatus(await file.text()));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not read the status file.");
    } finally {
      setLoading(false);
    }
  };

  const firstNote = page * NOTES_PER_PAGE;
  const visibleNotes = status?.notes.slice(firstNote, firstNote + NOTES_PER_PAGE) ?? [];

  return (
    <section
      aria-label="TzEL watch wallet"
      className="maroni-tzel-card"
      data-testid="tzel-vault-card"
    >
      <h3 className="maroni-tzel-title">TzEL watch wallet</h3>
      <p className="maroni-tzel-banner">Shadownet only. Experimental and view-only.</p>
      <p>
        Import the JSON output from <code>tzel-wallet watch show</code> for a watch wallet in view
        mode. The app reads the status file locally. Keep wallet files and viewing keys in the
        native wallet.
      </p>
      <details>
        <summary>Prepare a status file</summary>
        <ol>
          <li>
            On the original device, use <code>export-view</code> to export viewing material.
          </li>
          <li>
            On the second device, use <code>watch init</code> with the export and configure the
            Shadownet profile.
          </li>
          <li>
            Run <code>watch sync</code>, then save the JSON from <code>watch show</code>.
          </li>
        </ol>
        <a href={WATCH_GUIDE} rel="noreferrer" target="_blank">
          Upstream watch-wallet instructions
        </a>
      </details>
      <label className="maroni-tzel-field">
        Watch-wallet status file
        <input
          accept=".json,application/json"
          className="maroni-tzel-input"
          data-umami-control="Import TzEL Watch Status"
          disabled={loading}
          onChange={event => void importStatus(event)}
          type="file"
        />
      </label>
      {loading && <p role="status">Reading status file…</p>}
      {error && (
        <p className="maroni-tzel-error" role="alert">
          {error}
        </p>
      )}
      {status && (
        <section className="maroni-tzel-stack" aria-label="Imported watch-wallet status">
          <div className="maroni-tzel-stack">
            <h4>Incoming total</h4>
            <strong className="maroni-tzel-balance">
              {formatMutezAsTez(status.incomingTotalMutez)}
            </strong>
            <p>
              These are incoming notes, including any you may have spent. Check the original wallet
              for your spendable balance.
            </p>
          </div>
          <div className="maroni-tzel-actions">
            <p>
              {status.notes.length} incoming {status.notes.length === 1 ? "note" : "notes"}
            </p>
            <button className="maroni-tzel-button" onClick={() => setStatus(null)} type="button">
              Clear view
            </button>
          </div>
          {visibleNotes.length > 0 && (
            <ul className="maroni-tzel-list">
              {visibleNotes.map(note => (
                <li className="maroni-tzel-row" key={`${note.index}:${note.commitment}`}>
                  <span>Note {note.index}</span>
                  <strong>{formatMutezAsTez(note.valueMutez)}</strong>
                </li>
              ))}
            </ul>
          )}
          {status.notes.length > NOTES_PER_PAGE && (
            <div className="maroni-tzel-actions" aria-label="Incoming notes pages">
              <button
                className="maroni-tzel-button"
                disabled={page === 0}
                onClick={() => setPage(current => current - 1)}
                type="button"
              >
                Previous
              </button>
              <button
                className="maroni-tzel-button"
                disabled={firstNote + NOTES_PER_PAGE >= status.notes.length}
                onClick={() => setPage(current => current + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
    </section>
  );
};
