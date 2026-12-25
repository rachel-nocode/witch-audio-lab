import type { Metadata } from "next";
import { Shelf } from "../components/Shelf";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Plugins · witch.audio" };

export default function Plugins() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        {/* The DAW is an app of its own, so this has to load a new page. */}
        <a href="/" className={styles.back}>
          <span aria-hidden="true">‹</span> Studio
        </a>
        <h1 className={styles.logo}>
          witch<i>.</i>audio
        </h1>
      </header>
      <main>
        <Shelf />
      </main>
      <footer className={styles.footer}>
        Free software under the AGPL.{" "}
        <a href="https://github.com/rachel-nocode/witch-audio-lab">Source code</a>
        {" · "}
        <a href="/witch-audio/licenses.txt">Licenses</a>
      </footer>
    </div>
  );
}
