"use client";

import { useMemo, useState } from "react";
import {
  STATUSES,
  TOOLS,
  categoryOf,
  statusProgress,
  type Status,
  type Tool,
} from "../data/tools";
import styles from "./Shelf.module.css";

type StatusFilter = Status | "all";

function matches(tool: Tool, status: StatusFilter, query: string) {
  if (status !== "all" && tool.status !== status) return false;
  if (!query) return true;
  const haystack = [tool.name, tool.blurb, tool.engine, ...tool.soundsLike]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

function ToolCard({ tool }: { tool: Tool }) {
  const category = categoryOf(tool.category);
  return (
    <li className={styles.card}>
      <article className={styles.cardBody}>
        <p className={styles.cardKind}>
          <span
            className={styles.lamp}
            style={{ background: category.color }}
          />
          {category.label}
        </p>
        <h3 className={styles.cardName}>
          {tool.href ? (
            <a href={tool.href} className={styles.cardLink}>
              {tool.name}
            </a>
          ) : (
            tool.name
          )}
        </h3>
        <p className={styles.cardBlurb}>{tool.blurb}</p>
        <div className={styles.cardStatus}>
          <p className={styles.cardStatusRow}>
            <span>Status</span>
            <span data-status={tool.status}>{tool.status}</span>
          </p>
          <div className={styles.meterTrack} aria-hidden="true">
            <div
              className={styles.meterFill}
              style={{ width: statusProgress(tool.status) }}
            />
          </div>
        </div>
        <ul className={styles.cardTags} aria-label="Sounds like">
          {tool.soundsLike.map((tag) => (
            <li key={tag} className={styles.tag}>
              {tag}
            </li>
          ))}
        </ul>
        {tool.joins && (
          <a href={`/?plugin=${tool.id}`} className={styles.join}>
            Play it with your song
          </a>
        )}
      </article>
    </li>
  );
}

export function Shelf() {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  const visible = useMemo(
    () => TOOLS.filter((t) => matches(t, status, query.trim().toLowerCase())),
    [status, query],
  );
  const shippedCount = TOOLS.filter((t) => t.status === "Shipped").length;

  return (
    <section aria-labelledby="shelf-heading" className={styles.shelf}>
      <div className={styles.shelfHead}>
        <div>
          <h2 id="shelf-heading" className={styles.shelfTitle}>
            Plugins
          </h2>
          <p className={styles.count} aria-live="polite">
            {TOOLS.length} on the shelf · {shippedCount} shipped · showing{" "}
            {visible.length}
          </p>
        </div>
        <div className={styles.search}>
          <label htmlFor="shelf-search" className={styles.label}>
            Search the shelf
          </label>
          <input
            id="shelf-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="kick, tape, fm…"
            className={styles.searchInput}
          />
        </div>
      </div>

      <div role="group" aria-label="Filter by status" className={styles.chips}>
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === status}
            onClick={() => setStatus(s)}
            className={s === status ? styles.chipActive : styles.chip}
          >
            {s === "all" ? "Any status" : s}
          </button>
        ))}
      </div>

      {visible.length > 0 ? (
        <ul className={styles.grid}>
          {visible.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </ul>
      ) : (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Nothing on this shelf yet</p>
          <p>Try another status or clear the search.</p>
        </div>
      )}
    </section>
  );
}
