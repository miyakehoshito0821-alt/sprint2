# ADR-001: フロントエンドの土台の版と、TypeScript を 6 系に留める判断

## Status
Accepted（暫定 — 第1回レビュー会でチームが確認する）

## Date
2026-10-18

## Context
L3 画面構成のモックを、本番スタックの UI シェルとして `frontend/` に作った。Material UI の見た目は実行時に emotion で生成されるため、単一 HTML では同じ見た目を再現できない（`ui-mockup-design` の媒体の判断）。

版は要求定義書 §6 の与件（React 19、Material UI v9、TanStack Query v5）に従い、それ以外は 2026-10-18 に npm レジストリで現行の安定版と peerDependencies を確かめて選んだ。

- `@mui/material@9.5.0` の peerDependencies: react `^17 || ^18 || ^19`、@emotion/react `^11.5.0`、@emotion/styled `^11.3.0`
- `@vitejs/plugin-react@6.1.2` の peerDependencies: vite `^8.0.0`
- `vite@8.3.4` の engines: node `^20.19.0 || >=22.12.0`（作業環境は Node 22.23.3）
- `react-router-dom@7.18.4` の peerDependencies: react `>=18`
- `@tanstack/react-query@5.104.4` の peerDependencies: react `^18 || ^19`

TypeScript だけは、レジストリの最新が 7.0.2 である一方、公式のスターター（`create-vite@9.2.1` の `react-ts` テンプレート）は `typescript: ~6.0.2` を指定している。

## Decision
土台は `create-vite@9.2.1` の `react-ts` テンプレートで作り、次の版を入れる（正はロックファイル `frontend/package-lock.json`）。

| パッケージ | 版 |
|---|---|
| react / react-dom | 19.3.1 |
| @mui/material / @mui/icons-material | 9.5.0 |
| @emotion/react / @emotion/styled | 11.14.0 / 11.14.1 |
| react-router-dom | 7.18.4 |
| @tanstack/react-query | 5.104.4 |
| vite | 8.3.4 |
| @vitejs/plugin-react | 6.1.2 |
| typescript | 6.0.3（テンプレートの `~6.0.2` に従う） |

TypeScript は最新の 7 系ではなく、テンプレートが指定する 6 系に留める。

## Alternatives Considered

### TypeScript 7.0.2（レジストリの最新）
- Pros: 最新の安定版
- Cons: 公式スターターがまだ 6 系を指定しており、Vite・プラグイン・型定義との組み合わせはスターターの側で確かめられているのが 6 系
- Rejected: モックの段階で、検証されていない組み合わせを持ち込む理由がない。実装に入るとき（土台を製品として整えるとき）に、7 系へ上げられるかをもう一度確かめる

## Consequences
- 要求定義書 §6 の「選定した版」の行に、この表を書き写す
- 実装の開始時に、TypeScript 7 系への更新を確かめ直す
- Material UI v9 の書き方は公式の移行ガイドで確かめた。system props は `sx` へ移し、`TextField` の `InputProps`／`inputProps` は `slotProps` を使う: https://mui.com/material-ui/migration/upgrade-to-v9/

## Update 2026-10-30: TypeScript 7 系へ上げた（実装 task 4）

Consequences の「実装の開始時に、TypeScript 7 系への更新を確かめ直す」を行なった。

- 公式のスターター `create-vite@9.3.3`（2026-10-30 時点の最新）の `react-ts` テンプレートは、`typescript: ~7.0.2` を指定するようになった。6 系に留めた理由（スターターがまだ 6 系を指定している）は無くなった
- テンプレートの `tsconfig.json`・`tsconfig.app.json`・`tsconfig.node.json`・`vite.config.ts` は、このリポジトリのものと同一（差分なし）
- TypeScript だけを 7.0.2 に上げ、`tsc -b`・`vite build`・oxlint・Vitest がすべて通ることを確かめた。ほかのパッケージの版は変えていない
- テストの道具（Vitest 5.0.5 など）の peerDependencies は TypeScript 7 と両立する（msw: `typescript >=5.9.x`）

**決定**: TypeScript 7.0.2（`~7.0.2`）を使う。正はロックファイル `frontend/package-lock.json`。
