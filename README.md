# SALT_Sprint2

議事録タスク抽出アシスタント（設計中）。設計書は [docs/design/](docs/design/README.md)、画面のモックは [frontend/](frontend/) にあります。

## モックの起動手順

モックは `feature/design-docs` ブランチにあります（`main` と `dev` にはまだ入っていません）。

### 必要なもの

- Node.js `^20.19.0 || >=22.12.0`（`node -v` で確認。古いと起動しません）
- このリポジトリを読める GitHub の権限

### 初めて起動するとき

```bash
git clone https://github.com/mitsushin71-sudo/SALT_Sprint2.git
cd SALT_Sprint2
git switch feature/design-docs
cd frontend
npm ci
npm run dev
```

ブラウザで http://localhost:5173/ を開きます。止めるときはターミナルで `Ctrl + C` を押します。

### 2回目以降（最新のモックにするとき）

```bash
cd SALT_Sprint2
git switch feature/design-docs
git pull
cd frontend
npm ci
npm run dev
```

## モックを触るときの注意

- **ログイン**: ログイン画面の下にある確認用の枠から利用者（メンバー・議事録の担当・PM・システム管理者・初回ログイン）を選ぶと、パスワードは入力済みになります。パスワードに「wrong」と入れると、ログインの失敗を確かめられます。
- **データ**: 画面の中だけのダミーです。どこにも送られず、ほかの人とも共有されません。ページを再読み込みすると初期状態に戻ります。
- **初期データ**: Sprint2 のサンプルデータ（架空）です。整理は [docs/design/sample-data.md](docs/design/sample-data.md)。
- **モックの「今日」**: 2026-10-19 に固定しています。期限切れや「次回会議前の確認」は、この日付を基準に表示されます。
- **確認用メニュー**: 画面の右下のボタンから、利用者の切替・画面の状態（空・エラー・権限なし など）の切替・機能の一覧を開けます。確認用の部品は本番には出ません。
- **AI 抽出**: 本物の AI は呼びません。サンプルの原文ごとに用意したダミーの結果を返します。
