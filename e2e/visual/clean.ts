// Before the visual run: remove the last run's screenshots (visual/out is generated, never kept).
import { rmSync } from 'node:fs';
import { OUT } from './support';

export default function clean() {
  rmSync(OUT, { recursive: true, force: true });
}
