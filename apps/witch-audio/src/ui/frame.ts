// One clock for everything that moves on screen.
import { feed } from "../pictures/feed.ts";

const jobs = new Set<(ms: number) => void>();
let running = false;

function step(ms: number) {
  feed.tick(ms);
  for (const job of jobs) job(ms);
  if (running) requestAnimationFrame(step);
}

/** Runs a job with every picture, and hands back a way to stop it. */
export function onFrame(job: (ms: number) => void): () => void {
  jobs.add(job);
  if (!running) {
    running = true;
    requestAnimationFrame(step);
  }
  return () => jobs.delete(job);
}
