// After the visual run: visual/out/index.html puts every pair side by side (mock left,
// implementation right) in the order of 07 §4b, with the data-id values the implementation lacks.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { OUT } from './support';

interface Row {
  tc: string;
  state: string;
  width: number;
  note: string;
  missing: string[];
  omitted?: string[];
  implOnly?: boolean;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);

export default function report() {
  if (!existsSync(OUT)) return;
  const sections = readdirSync(OUT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((tc) => {
      const rows = readdirSync(path.join(OUT, tc))
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => ({ file: f.replace(/\.json$/, ''), ...(JSON.parse(readFileSync(path.join(OUT, tc, f), 'utf8')) as Row) }));
      const pairs = rows
        .map(
          (r) => `
      <section class="pair" id="${tc}-${r.file}">
        <h3>${escape(tc)} · ${escape(r.state)} · ${r.width}px</h3>
        ${r.note ? `<p class="note">${escape(r.note)}</p>` : ''}
        ${r.missing.length ? `<p class="missing">実装に無い data-id（要判定）: ${r.missing.map(escape).join(', ')}</p>` : ''}
        ${r.omitted?.length ? `<p class="note">Scope 1 で出さない data-id（03 で合意済み）: ${r.omitted.map(escape).join(', ')}</p>` : ''}
        <div class="shots">
          ${r.implOnly ? '<figure><figcaption>モック（78ae841）</figcaption><p class="note">モックではこの状態を出せない。03 の文言と照らして判定する。</p></figure>' : `<figure><figcaption>モック（78ae841）</figcaption><img loading="lazy" src="${tc}/${r.file}.mock.png" alt=""></figure>`}
          <figure><figcaption>実装</figcaption><img loading="lazy" src="${tc}/${r.file}.impl.png" alt=""></figure>
        </div>
      </section>`,
        )
        .join('');
      return `<h2>${escape(tc)}</h2>${pairs}`;
    })
    .join('');
  writeFileSync(
    path.join(OUT, 'index.html'),
    `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>見た目の一致</title>
<style>
  body { margin: 0; padding: 16px 24px; font-family: system-ui, sans-serif; background: #f4f4f2; color: #222; }
  h1 { font-size: 20px; } h2 { margin-top: 40px; border-bottom: 2px solid #1F5A6E; } h3 { font-size: 15px; margin: 0 0 6px; }
  .pair { background: #fff; padding: 12px; margin: 16px 0; border-radius: 6px; }
  .shots { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
  figure { margin: 0; } figcaption { font-size: 12px; color: #555; margin-bottom: 4px; }
  img { width: 100%; border: 1px solid #ccc; }
  .note { font-size: 13px; color: #444; margin: 0 0 6px; } .missing { font-size: 13px; color: #B3261E; margin: 0 0 6px; }
</style>
<h1>見た目の一致（07 §4b、TC-V-*）</h1>
<p>左がモック（タグ mock-agreed に索引 §5 の凍結後の変更を入れた、コミット 78ae841 の frontend/）、右が実装。データはモックと同じで、日付だけが「モックの今日（2026-10-19）→ 実行した日」の差だけずれる。78ae841 より後の索引 §5 の変更（2026-10-31 の amber の色など）と、Scope 1 で出さない要素（03 の各画面の「Scope による違い」）は合意済みの差。</p>
${sections}
</html>
`,
  );
}
