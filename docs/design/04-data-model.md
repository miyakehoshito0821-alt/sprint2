# データモデル設計書: 議事録タスク抽出アシスタント

> V モデル: L4 詳細設計・データモデル / 確かめるもの: 単体テスト（制約・状態遷移）
> 機能（02）・画面（03）が扱う全データを、テーブル・カラム・制約・関係として決める。
> DDL・ORM のモデル・マイグレーションは実装成果物（`database-and-schema-design` がこの文書から作る）。ここではこの表が正。

**版の状態**: 済（2026-10-29）。L4 データモデルの分岐点 Q1〜Q29 を6ラウンドで決めた（すべて推奨案で合意、2026-10-29）。抜け漏れチェックで見つかった穴1件（確定後の T-09 の行の扱い）は、確定のときに物理削除することで合意した（2026-10-29）。操作の ID（API-xx）は画面設計書 §5 の仮 ID で、L4 API・IPO 契約で確定する（索引 §4 の保留リンク）。

## 0. 全体の方針

**ストアの種類**: リレーショナル（1つだけ。すべての事実の正はこのデータベース）
**エンジン**: PostgreSQL 18（01 §6 技術前提。ローカルは Docker Compose、本番は Amazon RDS for PostgreSQL）。データアクセスは SQLAlchemy 2・psycopg 3、マイグレーションは Alembic（01 §6）。正確な版は土台作成時に選び、01 §6「選定した版」とロックファイルに残す
**ID 方針**: 主キーは全テーブル `uuid`。既定値は DB の `uuidv7()`（例外: T-07 は API-14・API-20 で画面が送った v4、T-09 は画面が送った v4 を使う。05 Q5, API-18）（PostgreSQL 18 の標準関数。時刻順に並ぶ）。URL と API にそのまま出す。連番は使わない — 参加していない会議体の ID を推測して存在を確かめられないようにするため（R-04-2）。例外: 中間テーブル（T-06, T-08）は2つの外部キーの複合主キー、T-04 は1行だけの表なので `smallint` の固定値 1（Q1, Q19）
**時刻**: 日時はすべて `timestamp with time zone`（以下 timestamptz）で、UTC で保存する。開催日・期限は時刻を持たない `date`。「今日」（期限切れの判定。R-13-3, R-14-2, AC-13-4）は **Asia/Tokyo の日付**で、サーバーで判定する。期限切れ = 期限が今日より前、かつ ToDo が未完了（Q18）
**削除**: 利用者は削除せず無効にする（R-17-1）。下書きの候補（T-09）は、確定のときに T-10・T-11 へ写してから物理削除する（同じ事実を2か所に残さないため）。会議体は削除せず終了にする（取り消せない。Q20）。確定した開催回とその項目・外した候補は削除しない（R-11-7）。下書きの開催回（Scope 2）だけ物理削除し、その候補と参加者の行は CASCADE で消える（Q24）。ログイン状態（T-03）は、ログインが成功するたび（API-01。05 JOB-01、ゲート3 G3-6）に、失効済み・期限切れの行を物理削除する（Q25）。それ以外の外部キーはすべて ON DELETE RESTRICT
**マルチテナント・所有**: テナントは無い（プロダクトチーム8名のみ。02 §3 Out of Scope）。会議の中身（開催回・原文・候補・項目・外した候補）は**会議体**に属し、閲覧・編集できるのはその会議体の参加者（T-06）だけ（R-00-1, R-00-2）。T-10 は `meeting_id` を自分で持ち（Q26）、T-07・T-08・T-09・T-11 は開催回を通して会議体に属する。システム管理者が参加者でない会議体について読めるのは T-05・T-06 と利用者（T-01・T-02）・T-04 だけ（R-00-2）
**列挙値**: 種類・進捗・開催回の状態・候補の出どころは、`text` に CHECK 制約で値を限る。PostgreSQL の ENUM 型は使わない（値の追加で Alembic の手書きの移行を要らなくするため。ORM 側では Python の Enum に対応づける。Q29）。値はモックの型（`frontend/src/mock/types.ts`）と同じ綴りにする
**同時編集**: 後から保存したほうが勝つ。版の列（楽観ロック）は持たない。最後に誰が変えたかは最終更新者・更新日時で分かる（Q10, R-20-2）
**文字列の長さ**: CHECK 制約の `char_length`（Unicode のコードポイント数）で数える。画面・API の検証を同じ数え方にそろえることは、API・IPO 契約で決める（索引 §4 の保留リンク）

## 1. テーブル一覧

| ID | テーブル | 目的 | 所有者（誰の行か） | 由来 (F- / S- / API- / N-) | Scope | 想定行数 |
|----|---------|------|-------------------|---------------------------|-------|---------|
| T-01 | users | 利用者のアカウント・役割・ログインの制限 | システム（システム管理者が管理） | F-01, F-02, F-03, F-17, F-23, N-06, N-07, N-14, S-11 | 1 | 10 件程度 |
| T-02 | user_call_names | 利用者の会議での呼ばれ方（AI の担当者推定に使う） | 利用者（システム管理者が管理） | F-02, F-07, F-17, R-07-2, R-17-7, N-14, S-11.E-09 | 1（Scope 1 は初期データだけ） | 数十件 |
| T-03 | auth_sessions | ログイン状態（7日の操作なしで終了・ログアウト・無効化の拒否） | 利用者 | F-01, R-01-3, R-00-4, AC-01-4, AC-01-6, AC-17-8, N-06 | 1 | 数十件（ログインのたびに削除） |
| T-04 | system_settings | システム全体の設定（AI 抽出の有効・無効） | システム | F-08, R-08-1, S-13 | 1 | 1 件固定 |
| T-05 | meetings | 会議体 | システム（PM・システム管理者が作る） | F-05, F-24, S-04, S-05, S-06, S-12 | 1 | 10 件程度 |
| T-06 | meeting_participants | 会議体の参加者（閲覧・編集の範囲を決める） | 会議体 | F-04, F-05, R-00-1, R-04-3, S-06, S-12 | 1 | 100 件程度 |
| T-07 | sessions | 開催回（開催日・原文・状態・確定の記録） | 会議体 | F-06, F-11, F-19, F-22, R-15-2, S-05.E-31, S-07, S-08, S-09 | 1（下書きの行は Scope 2） | 数百件 |
| T-08 | session_participants | 開催回の参加者 | 開催回 | F-06, R-06-2, S-07, S-08.E-36 | 1 | 数千件 |
| T-09 | candidates | 下書きの開催回の候補 | 開催回（下書き） | F-09, F-10, F-18, F-19, S-08 | 2 | 数百件 |
| T-10 | items | 確定した決定事項・ToDo・未決事項 | 会議体（最初に確定した開催回の会議体。R-15-3） | F-11, F-12, F-13, F-14, F-15, F-16, F-20, F-21, F-26, S-03, S-05, S-09, S-14 | 1 | 数千件 |
| T-11 | excluded_candidates | 確定時に「不要として外す」とした候補の記録 | 開催回（確定済み） | F-10, R-10-4, AC-10-4, S-09.E-35 | 1 | 数百件 |

想定行数は 8名・3週間の演習と、その後の運用（会議体ごとに週1回程度の開催）を見込んだ桁。

## 2. ER 図

```mermaid
erDiagram
    T01_USERS ||--o{ T02_USER_CALL_NAMES : "呼ばれ方"
    T01_USERS ||--o{ T03_AUTH_SESSIONS : "ログイン状態"
    T01_USERS |o--o{ T04_SYSTEM_SETTINGS : "最終更新者"
    T01_USERS ||--o{ T06_MEETING_PARTICIPANTS : "参加"
    T05_MEETINGS ||--|{ T06_MEETING_PARTICIPANTS : "参加者"
    T05_MEETINGS ||--o{ T07_SESSIONS : "開催回"
    T07_SESSIONS ||--o{ T08_SESSION_PARTICIPANTS : "出席"
    T01_USERS ||--o{ T08_SESSION_PARTICIPANTS : "出席"
    T07_SESSIONS ||--o{ T09_CANDIDATES : "下書きの候補"
    T07_SESSIONS ||--o{ T10_ITEMS : "確定した項目"
    T05_MEETINGS ||--o{ T10_ITEMS : "属する会議体"
    T01_USERS |o--o{ T10_ITEMS : "担当者"
    T07_SESSIONS ||--o{ T11_EXCLUDED_CANDIDATES : "外した候補"
    T01_USERS ||--o{ T11_EXCLUDED_CANDIDATES : "外した人"
```

T-01 への「作った人・確定した人・終了した人・最終更新者・外した人」の参照（T-05.ended_by, T-07.created_by / updated_by / confirmed_by, T-09.excluded_by, T-10.updated_by）は、図が読めなくなるので T-10 の担当者と T-11 の外した人だけを描いた。すべて下の関係一覧にある。

### 関係一覧

| 親 | 子 | 多重度 | 外部キー | ON DELETE | 理由 |
|----|----|--------|---------|-----------|------|
| T-01 | T-02 | 1 : N | T-02.user_id | RESTRICT | 利用者は削除しない（R-17-1）。呼ばれ方の行は1件ずつ物理削除する（API-31） |
| T-01 | T-03 | 1 : N | T-03.user_id | RESTRICT | 利用者は削除しない。T-03 の失効済み・期限切れの行は、ログインが成功するたびに消える |
| T-01 | T-04 | 1 : N（0 か 1） | T-04.updated_by | RESTRICT | 最終更新者。初期の行は NULL |
| T-01 | T-05 | 1 : N（0 か 1） | T-05.ended_by | RESTRICT | 終了した人。終了していなければ NULL |
| T-05 | T-06 | 1 : N（1 以上） | T-06.meeting_id | RESTRICT | 会議体は削除しない。参加者1名以上（R-05-3）はサービスで守る |
| T-01 | T-06 | 1 : N | T-06.user_id | RESTRICT | 利用者は削除しない。参加者から外すのは行の物理削除（R-04-3） |
| T-05 | T-07 | 1 : N | T-07.meeting_id | RESTRICT | 会議体は削除しない |
| T-01 | T-07 | 1 : N | T-07.created_by, T-07.updated_by, T-07.confirmed_by | RESTRICT | 作った人・最終更新者・確定した人（R-11-2）。confirmed_by は下書きなら NULL |
| T-07 | T-08 | 1 : N | T-08.session_id | CASCADE | 下書きの削除（API-19）で一緒に消す（Q24）。確定した開催回は削除しない（R-11-7）ので、確定済みの行は消えない |
| T-01 | T-08 | 1 : N | T-08.user_id | RESTRICT | 会議体の参加者から外されても行は残す（Q17） |
| T-07 | T-09 | 1 : N | T-09.session_id | CASCADE | 下書きの削除で一緒に消す（Q24） |
| T-01 | T-09 | 1 : N（0 か 1） | T-09.assignee_id, T-09.excluded_by | RESTRICT | 担当者（担当者不明なら NULL）・外した人（外していなければ NULL） |
| T-07 | T-10 | 1 : N | (T-10.session_id, T-10.meeting_id) → (T-07.id, T-07.meeting_id) | RESTRICT | 最初に確定した開催回。複合外部キーで、項目の会議体と開催回の会議体が食い違わないことを保証する（Q26） |
| T-05 | T-10 | 1 : N | T-10.meeting_id | RESTRICT | 項目が属する会議体（R-15-3）。会議体は削除しない |
| T-01 | T-10 | 1 : N（0 か 1） | T-10.assignee_id, T-10.updated_by | RESTRICT | 担当者（ToDo だけ）・最終更新者。無効の担当者の行も残す（R-00-4） |
| T-07 | T-11 | 1 : N | T-11.session_id | RESTRICT | 確定した開催回にだけ付き、削除されない。誤った削除から守る（Q24） |
| T-01 | T-11 | 1 : N | T-11.excluded_by | RESTRICT | 外した人（R-10-4） |

多対多（利用者と会議体、利用者と開催回）は中間テーブル T-06・T-08 で表す。

## 3. テーブル定義

共通: `created_at` と `updated_at` は timestamptz・NOT NULL・既定値 `now()`。`updated_at` はアプリケーションが更新のたびに入れる。

### T-01 users

**目的**: 1行が1人の利用者のアカウント。**由来**: F-01, F-02, F-03, F-17, F-23, N-06, N-07, N-14 **書く操作**: API-01（失敗回数・ロック）, API-04, API-27, API-28, API-29, API-30, 初期データ（§5） **読む操作**: API-01, API-03, API-05, API-07, API-17（担当者推定の候補）, API-22, API-24 ほか担当者名を返す全操作

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー | 方針 |
| name | varchar(100) | NO | — | CHECK (char_length(btrim(name)) BETWEEN 1 AND 100) | 氏名。空白だけは不可 | R-17-6, S-11.E-11, Q14 |
| email | varchar(254) | NO | — | UNIQUE。CHECK (email = lower(email))。CHECK (char_length(email) BETWEEN 3 AND 254) | メールアドレス。保存のときに小文字にそろえる。ログインも小文字にして照合する | R-17-2, R-17-6, F-01, Q15 |
| password_hash | text | NO | — | — | パスワードのハッシュ。平文は保存しない。方式は API・IPO 契約で決める | N-06 |
| must_change_password | boolean | NO | true | — | true の間はパスワード変更以外を使えない。仮パスワードで登録・再発行したら true、本人が変えたら false | R-02-3, R-03-3, R-17-3, R-23-1 |
| is_pm | boolean | NO | false | — | PM の役割 | R-00-3, N-07, Q11 |
| is_admin | boolean | NO | false | — | システム管理者の役割 | R-00-3, N-07, R-02-4, Q11 |
| is_active | boolean | NO | true | — | false なら無効（ログイン不可・既存セッションも拒否） | R-00-4, R-17-1, AC-17-2, AC-17-8 |
| failed_login_count | integer | NO | 0 | CHECK (failed_login_count >= 0) | 連続したログイン失敗の回数。成功で 0 に戻す | R-01-2, Q13 |
| locked_until | timestamptz | YES | — | — | この時刻までログインできない。5回目の失敗で「失敗した時刻＋15分」を入れる。NULL ならロックなし | R-01-2, AC-01-3, Q13 |
| created_at | timestamptz | NO | now() | — | 作成日時 | 方針 |
| updated_at | timestamptz | NO | now() | — | 更新日時 | 方針 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| uq_users_email | (email) | メールアドレスは利用者の間で重複しない（R-17-2）。小文字にそろえて保存するので、大文字・小文字の違いでも重複しない（Q15） |

**R-03-4（新しいパスワードを仮パスワードと同じにできない）**: `must_change_password` が true の間、現在のパスワードは仮パスワードなので、新しいパスワードを `password_hash` と照合して判定する。仮パスワードを別の列には持たない。

**状態遷移**（is_active）

```mermaid
stateDiagram-v2
    [*] --> 有効 : 初期データ / API-27
    有効 --> 無効 : API-28
    無効 --> 有効 : API-28
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → 有効 | 初期データ（F-02）／API-27（Scope 2） | U-04 | 氏名・メールアドレスが必須（R-17-6）、メールアドレスが重複しない（R-17-2） |
| 有効 → 無効 | API-28 | U-04 | 有効なシステム管理者が0名にならない（R-17-4）。担当する未完了の ToDo が残っていても実行できる（R-00-4） |
| 無効 → 有効 | API-28 | U-04 | なし（AC-17-7） |

**状態遷移**（must_change_password）

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → true | 初期データ／API-27 | U-04 | 仮パスワードで登録する（R-02-3, R-17-3） |
| true → false | API-04 | 本人 | 現在のパスワードが一致し（R-03-2）、新しいパスワードが12文字以上で（R-03-1）、仮パスワードと違う（R-03-4） |
| false → true | API-30 | U-04 | 対象が有効な利用者（R-23-3）。新しい仮パスワードのハッシュで password_hash を置き換える（R-23-1） |
| false → false | API-04 | 本人 | 現在のパスワードが一致し、新しいパスワードが12文字以上 |

**ログインの制限**（failed_login_count, locked_until）: API-01 で、`locked_until` が現在より後ならパスワードを照合せずに拒否する。照合に失敗したら回数を1加え、5に達したら `locked_until` を15分後にして回数を0に戻す。成功したら回数を0にし、`locked_until` を NULL にする（R-01-2, AC-01-3）。存在しないメールアドレスでの失敗は行が無いのでロックの対象外で、ログ（N-09）にだけ残る（Q13）。

### T-02 user_call_names

**目的**: 1行が、ある利用者の会議での呼ばれ方1件。**由来**: F-02, F-07, F-17, R-07-2, R-17-7, N-14, AC-02-5, AC-07-15, AC-07-16, AC-17-10 **書く操作**: 初期データ（§5。Scope 1）, API-27, API-31（Scope 2） **読む操作**: API-05（S-11.E-09）, API-17（担当者の推定で、会議体の参加者の呼ばれ方を照合）

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー | 方針 |
| user_id | uuid | NO | — | FK → T-01.id（RESTRICT） | 誰の呼ばれ方か | R-17-7 |
| call_name | varchar(50) | NO | — | CHECK (char_length(btrim(call_name)) BETWEEN 1 AND 50) | 呼ばれ方（例「ヤマちゃん」） | R-17-7, Q14 |
| created_at | timestamptz | NO | now() | — | 登録日時 | 方針 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| uq_user_call_names_user_name | (user_id, call_name) | 同じ利用者に同じ呼ばれ方を2度登録しない。別の利用者との重複は許す（R-17-7。2人以上に当たる呼び方は推定で担当者不明 — R-07-2）（Q12） |

1人10件までは CHECK で書けないので、API-27・API-31 で検証する（§3 末「データベースで守れない業務ルール」）。呼ばれ方の変更（API-31）は、行の追加と物理削除で行なう。変えても、確定済みの担当者は変わらない（AC-17-10）。

**状態遷移**: 該当なし

### T-03 auth_sessions

**目的**: 1行が1つのログイン状態。JWT（httpOnly Cookie。01 §6）にはこの行の `id` を入れる。**由来**: F-01, R-01-3, R-01-5, R-00-4, AC-01-4, AC-01-6, AC-17-8, N-06（Q6） **書く操作**: API-01（作成）, 保護された全操作（last_activity_at の更新）, API-02（失効）, 日次の削除（§6） **読む操作**: 保護された全操作（有効かどうかの判定）

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | セッション ID（JWT に入れる） | Q6 |
| user_id | uuid | NO | — | FK → T-01.id（RESTRICT） | ログインした利用者 | F-01 |
| last_activity_at | timestamptz | NO | now() | — | 最後の操作の時刻。保護された操作のたびに更新する | R-01-3 |
| revoked_at | timestamptz | YES | — | — | ログアウトで失効した時刻。NULL なら失効していない | AC-01-6 |
| created_at | timestamptz | NO | now() | — | ログインした日時 | 方針 |

**有効なログイン状態**: 行があり、`revoked_at` が NULL で、`last_activity_at` が現在から7日以内で、利用者（T-01）の `is_active` が true のとき。利用者を無効にした時点から、その人の既存の行はこの判定で拒否される（R-00-4, AC-17-8）。判定と JWT の扱いの手順は API・IPO 契約で決める（索引 §4）。

**状態遷移**

```mermaid
stateDiagram-v2
    [*] --> 有効 : API-01
    有効 --> 有効 : 保護された操作（last_activity_at を更新）
    有効 --> 失効 : API-02
    有効 --> 期限切れ : 最後の操作から7日
    失効 --> [*] : JOB-01（API-01 の成功のたび）
    期限切れ --> [*] : JOB-01（API-01 の成功のたび）
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → 有効 | API-01 | 有効な利用者（U-01〜U-04） | メールアドレスとパスワードが一致し、ロック中でない（R-01-1, R-01-2, R-01-4） |
| 有効 → 有効 | 保護された全操作 | 本人 | 有効なログイン状態であること |
| 有効 → 失効 | API-02 | 本人 | なし |
| 有効 → 期限切れ | （時間の経過。行は変えない） | — | last_activity_at から7日 |
| 失効・期限切れ → [*] | JOB-01（API-01 の成功のたび。§6） | システム | revoked_at が NULL でない、または last_activity_at から7日を過ぎた |

利用者の無効化は T-03 の行を変えない（判定で T-01.is_active を見る）。

### T-04 system_settings

**目的**: システム全体の設定。常に1行。**由来**: F-08, R-08-1, R-08-2, R-08-3, AC-08-1（Q19） **書く操作**: マイグレーション（§5 の初期行）, API-16 **読む操作**: API-15, API-17

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | smallint | NO | 1 | PK。CHECK (id = 1) | 1行だけであることを保証する | Q19 |
| ai_extraction_enabled | boolean | NO | false | — | AI 抽出が有効か。初期は無効 | F-08, R-08-1 |
| updated_by | uuid | YES | — | FK → T-01.id（RESTRICT） | 最後に切り替えたシステム管理者。初期の行は NULL | R-08-3（いつ誰が有効にしたかをたどる）, Q19 |
| updated_at | timestamptz | NO | now() | — | 最後に切り替えた日時 | Q19 |

**状態遷移**（ai_extraction_enabled）

```mermaid
stateDiagram-v2
    [*] --> 無効 : マイグレーション
    無効 --> 有効 : API-16
    有効 --> 無効 : API-16
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → 無効 | マイグレーション（§5） | システム | — |
| 無効 → 有効 | API-16 | U-04 | 外部 AI への原文送信の許可と取り扱い条件の確認（R-08-3）は運用のルールで、システムは判定しない |
| 有効 → 無効 | API-16 | U-04 | なし |

### T-05 meetings

**目的**: 1行が1つの会議体。**由来**: F-05, F-24, S-04, S-05, S-06, S-12 **書く操作**: API-08, API-10 **読む操作**: API-06, API-07, API-11, API-24（会議体名）

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー | 方針 |
| name | varchar(100) | NO | — | CHECK (char_length(btrim(name)) BETWEEN 1 AND 100) | 会議体の名前。重複を許す | R-05-2, Q14, Q16 |
| ended_at | timestamptz | YES | — | CHECK ((ended_at IS NULL) = (ended_by IS NULL)) | 終了した日時。NULL なら開催中 | F-24, Q20 |
| ended_by | uuid | YES | — | FK → T-01.id（RESTRICT） | 終了した人 | F-24, Q20 |
| created_at | timestamptz | NO | now() | — | 作成日時 | 方針 |
| updated_at | timestamptz | NO | now() | — | 更新日時 | 方針 |

画面の状態（S-04.E-03「終了」、S-12.E-02「開催中」「終了」）は `ended_at` が NULL かどうかで決まる。

**一意制約・複合制約**: なし（名前の重複を許す。Q16）

**状態遷移**

```mermaid
stateDiagram-v2
    [*] --> 開催中 : API-08
    開催中 --> 終了 : API-10
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → 開催中 | API-08 | U-02, U-04 | 名前が必須（R-05-2）、参加者1名以上・無効の利用者を含まない（R-05-3） |
| 開催中 → 終了 | API-10 | U-02, U-04 | なし（R-24-1）。取り消せない（Q20） |

### T-06 meeting_participants

**目的**: 1行が「ある利用者がある会議体の参加者である」こと。閲覧・編集の範囲を決める。**由来**: F-04, F-05, R-00-1, R-04-3, R-05-3, S-06.E-PARTICIPANTS, S-12 **書く操作**: API-08, API-09 **読む操作**: 会議の中身を扱う全操作（参加者の判定）, API-05, API-06, API-07, API-11, API-24

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| meeting_id | uuid | NO | — | PK の1つ目。FK → T-05.id（RESTRICT） | 会議体 | F-05 |
| user_id | uuid | NO | — | PK の2つ目。FK → T-01.id（RESTRICT） | 参加者 | F-05 |
| created_at | timestamptz | NO | now() | — | 参加者にした日時 | 方針 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| pk_meeting_participants | (meeting_id, user_id) | 同じ利用者を同じ会議体に2度登録しない |

参加者から外すのは行の物理削除。外された時点から、その会議体を見られない（R-04-3）。過去の T-08 の行と、完了した ToDo の担当者は残る（AC-04-7, Q17）。

**状態遷移**: 該当なし（行がある＝参加者）

### T-07 sessions

**目的**: 1行が1つの開催回。**由来**: F-06, F-11, F-19, F-22, R-06-1, R-06-3, R-11-2, R-11-7, R-15-2, S-05.E-31, S-07, S-08, S-09 **書く操作**: API-20（Scope 1: 確定のときに作る）, API-14・API-18（Scope 2: 下書きとして作る・保存する）, API-33（Scope 2: 下書きを確定する）, API-19（下書きの削除） **読む操作**: API-12, API-13, API-22（元の開催回の開催日・確認一覧の範囲 E-19）, API-23, API-26（期間の絞り込み）

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー。API-14・API-20 では、画面が `crypto.randomUUID()` で作って送った UUID v4 を使う（二重送信の防止。05 Q5）。並びは created_at で決めるので v4 でも影響しない | 方針, 05 Q5 |
| meeting_id | uuid | NO | — | FK → T-05.id（RESTRICT） | 属する会議体 | F-06 |
| held_on | date | NO | — | — | 開催日 | R-06-1 |
| status | text | NO | — | CHECK (status IN ('draft', 'confirmed')) | 下書き（Scope 2）／確定済み | F-11, F-19, Q29 |
| raw_text | text | NO | — | CHECK (char_length(raw_text) BETWEEN 1 AND 50000) | 原文。貼り付けたときのまま（改行を保つ） | R-06-3, N-02, F-22, AC-22-1, Q28 |
| created_by | uuid | NO | — | FK → T-01.id（RESTRICT） | 開催回を作った人。Scope 1 は確定した人と同じ。S-05.E-31 の下書きの行に「作成: 氏名」と出す | S-05.E-31, Q27 |
| created_at | timestamptz | NO | now() | — | 作成日時。同じ開催日の開催回の「作成順」（R-15-2）。Scope 1 は確定の時刻、Scope 2 は下書きを作った時刻 | R-15-2, Q8 |
| updated_by | uuid | NO | — | FK → T-01.id（RESTRICT） | 最後に保存した人（下書きは誰でも続けられる — R-19-1） | Q27 |
| updated_at | timestamptz | NO | now() | — | 最後に保存した日時 | Q27 |
| confirmed_by | uuid | YES | — | FK → T-01.id（RESTRICT） | 確定した人 | R-11-2, S-09.E-02 |
| confirmed_at | timestamptz | YES | — | — | 確定日時 | R-11-2, S-09.E-02 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| uq_sessions_id_meeting | (id, meeting_id) | T-10 の複合外部キーの参照先（Q26） |
| ck_sessions_confirmation | CHECK ((status = 'draft' AND confirmed_by IS NULL AND confirmed_at IS NULL) OR (status = 'confirmed' AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)) | 確定済みなら確定した人と日時が必ずある（R-11-2） |

**開催回の順序**（R-15-2, Q8）: 同じ会議体の開催回は (held_on, created_at, id) の昇順で並ぶ。「前回」「これまで」、持ち越しの加算（R-26-2, R-26-5）、確認一覧の範囲（S-05.E-19「確定済みの最新の開催回」）、同じ期限の ToDo の並び（R-15-7 Scope 1）は、すべてこの順序で判定する。

**状態遷移**

```mermaid
stateDiagram-v2
    [*] --> confirmed : API-20（Scope 1）
    [*] --> draft : API-14（Scope 2）
    draft --> draft : API-18
    draft --> confirmed : API-33
    draft --> [*] : API-19（物理削除）
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → confirmed | API-20（Scope 1） | 会議体の参加者（U-01〜U-04） | 会議体が終了していない（R-06-6）。開催日・原文の条件（R-06-1, R-06-3）、確定の条件（R-11-3〜R-11-6）。T-08・T-10・T-11 を同じトランザクションで書く |
| [*] → draft | API-14（Scope 2） | 会議体の参加者 | 会議体が終了していない（R-06-6）、R-06-1, R-06-3 |
| draft → draft | API-18 | 会議体の参加者 | なし（R-19-1） |
| draft → confirmed | API-33 | 会議体の参加者 | 確定の条件（R-11-3〜R-11-6） |
| draft → [*] | API-19 | 会議体の参加者 | status が draft（R-19-2）。T-08・T-09 は CASCADE で消える |

confirmed からの遷移は無い（削除も下書きへの戻しもできない。R-11-7）。

### T-08 session_participants

**目的**: 1行が「ある利用者がある開催回に出席した」こと。**由来**: F-06, R-06-2, AC-06-4, AC-06-5, S-07, S-08.E-36 **書く操作**: API-20（Scope 1）, API-14（Scope 2） **読む操作**: API-13

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| session_id | uuid | NO | — | PK の1つ目。FK → T-07.id（CASCADE） | 開催回 | F-06 |
| user_id | uuid | NO | — | PK の2つ目。FK → T-01.id（RESTRICT） | 出席した利用者 | R-06-2 |
| created_at | timestamptz | NO | now() | — | 登録日時 | 方針 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| pk_session_participants | (session_id, user_id) | 同じ利用者を同じ開催回に2度登録しない |

開催回の参加者は、書くときに会議体の参加者（T-06）であることをサービスで確かめる（R-06-2, AC-06-5）。あとで会議体の参加者から外されても、行は残す（Q17）。

**状態遷移**: 該当なし

### T-09 candidates（Scope 2）

**目的**: 1行が、下書きの開催回の候補1件。Scope 1 では候補を保存しない（確定まで画面の中だけにある。R-06-7, R-11-8）。**由来**: F-09, F-10, F-18, F-19, R-07-4, R-10-3, R-18-1, S-08.E-20〜E-34（Q3） **書く操作**: API-18（下書きの保存）, API-19（CASCADE で削除）, API-33（確定のとき T-10・T-11 に写し、同じトランザクションでその開催回の T-09 の行を物理削除する） **読む操作**: API-13（下書きの再開）

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | — | PK | 主キー。画面が `crypto.randomUUID()` で作って送る（API-18・API-33 で、保存をまたいで同じ候補を見分けるため。05 API-18） | 05 API-18 |
| session_id | uuid | NO | — | FK → T-07.id（CASCADE） | 下書きの開催回 | F-19 |
| kind | text | NO | — | CHECK (kind IN ('decision', 'todo', 'open')) | 種類（決定事項／ToDo／未決事項）。付け替えられる | R-10-2, S-08.E-21, Q29 |
| content | varchar(2000) | NO | '' | CHECK (char_length(content) <= 2000) | 内容。下書きでは空も保存できる（空のまま確定はできない — R-11-4） | S-08.E-22, Q14 |
| assignee_id | uuid | YES | — | FK → T-01.id（RESTRICT） | 担当者。ToDo で NULL なら「担当者不明」 | R-10-3, S-08.E-23 |
| due_on | date | YES | — | — | 期限 | S-08.E-26 |
| ai_assignee_unconfirmed | boolean | NO | false | — | 担当者が AI の推定で、人が確認していない | R-07-4, R-10-6, S-08.E-24 |
| ai_due_unconfirmed | boolean | NO | false | — | 期限が AI の推定で、人が確認していない | R-07-4, R-10-6, S-08.E-27 |
| source | text | NO | — | CHECK (source IN ('ai', 'manual')) | 出どころ（AI 抽出／手で追加）。再抽出で置き換えるのは ai だけ | R-18-1, S-08.E-34, Q29 |
| excluded_by | uuid | YES | — | FK → T-01.id（RESTRICT） | 「不要として外す」を押した人。NULL なら外していない | R-10-4, Q4 |
| excluded_at | timestamptz | YES | — | — | 外した時刻 | R-10-4, Q4 |
| position | integer | NO | — | CHECK (position >= 0) | 開催回の中での並び（S-08 で見ている順） | Q23 |
| created_at | timestamptz | NO | now() | — | 作成日時 | 方針 |
| updated_at | timestamptz | NO | now() | — | 更新日時 | 方針 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| uq_candidates_session_position | (session_id, position) | 1つの開催回の中で並びが重ならない |
| ck_candidates_todo_only | CHECK (kind = 'todo' OR (assignee_id IS NULL AND due_on IS NULL AND ai_assignee_unconfirmed = false AND ai_due_unconfirmed = false)) | 担当者・期限・AI の推定の印は ToDo だけが持つ（S-08.E-23〜E-27 は「ToDo のみ」）。ToDo 以外に付け替えたら、API がこれらを空にして保存する |
| ck_candidates_ai_assignee | CHECK (ai_assignee_unconfirmed = false OR assignee_id IS NOT NULL) | 担当者の推定の印は、担当者があるときだけ付く |
| ck_candidates_ai_due | CHECK (ai_due_unconfirmed = false OR due_on IS NOT NULL) | 期限の推定の印は、期限があるときだけ付く |
| ck_candidates_excluded | CHECK ((excluded_by IS NULL) = (excluded_at IS NULL)) | 外した人と時刻は対で持つ |

「担当者不明」は列を持たず、`kind = 'todo' AND assignee_id IS NULL` で表す（S-08 の「候補を追加」で足した ToDo も担当者不明から始まる）。

**状態遷移**（外した印。excluded_by / excluded_at）

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| 外していない → 外した | API-18（S-08.E-32, E-33 の結果を保存） | 会議体の参加者 | なし。excluded_by に押した人、excluded_at に押した時刻 |
| 外した → 外していない | API-18（S-08.E-31 の結果を保存） | 会議体の参加者 | なし。両方を NULL に戻す |

AI の推定の印（ai_assignee_unconfirmed / ai_due_unconfirmed）は true → false の一方向。人が確認するか値を変えたときに false にする（R-10-6）。再抽出（API-17, F-18）は source が ai の行を置き換え、manual の行は残す（R-18-1）。

### T-10 items

**目的**: 1行が、確定した決定事項・ToDo・未決事項1件。確定した ToDo は、持ち越しても同じ1行のまま追い続ける（R-15-3）。**由来**: F-11, F-12, F-13, F-14, F-15, F-16, F-20, F-21, F-26, R-11-3, R-11-4, R-12-1, R-15-3, R-20-2, R-26 **書く操作**: API-20・API-33（確定で作る・持ち越しを加算する）, API-25（内容・担当者・期限・進捗・解決の更新） **読む操作**: API-06（会議体カードの件数）, API-22, API-23, API-24, API-26

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー | 方針 |
| meeting_id | uuid | NO | — | FK → T-05.id（RESTRICT）。(session_id, meeting_id) で T-07 への複合 FK | 属する会議体。変わらない（R-15-3） | R-00-1, R-15-3, Q26 |
| session_id | uuid | NO | — | (session_id, meeting_id) → T-07 (id, meeting_id)（RESTRICT） | 最初に確定した開催回。「{開催日} の開催回から」（AC-15-6, S-05.E-17・E-TASK-ORIGIN）はこの開催回の held_on | R-15-3, AC-15-6, Q26 |
| kind | text | NO | — | CHECK (kind IN ('decision', 'todo', 'open')) | 種類。確定後は変わらない | F-11, Q2, Q29 |
| content | varchar(2000) | NO | — | CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000) | 内容。空にできない | R-11-3, R-11-4, R-20-4, Q14 |
| assignee_id | uuid | YES | — | FK → T-01.id（RESTRICT） | 担当者（ToDo だけ。必須） | R-11-3, R-12-3 |
| due_on | date | YES | — | — | 期限（ToDo だけ。任意） | R-11-3, AC-12-4 |
| progress | text | YES | — | CHECK (progress IN ('todo', 'doing', 'done')) | 進捗: todo＝未着手、doing＝進行中、done＝完了（ToDo だけ。必須） | R-12-1, Q29 |
| resolved | boolean | YES | — | — | 解決済みか（未決事項だけ。必須） | F-16, Q9 |
| carryover_count | integer | NO | 0 | CHECK (carryover_count >= 0) | 持ち越し回数（ToDo 以外は常に 0）。Scope 1 から数え、表示は Scope 2（F-26） | R-26-1〜R-26-6, AC-11-10, Q5 |
| position | integer | NO | — | CHECK (position >= 0) | 開催回の中での並び。確定のときの候補の並びを残す | S-09, Q23 |
| created_at | timestamptz | NO | now() | — | 確定した日時 | 方針 |
| updated_by | uuid | NO | — | FK → T-01.id（RESTRICT） | 最終更新者。確定のときは確定した人 | R-20-2, S-09.E-14, S-14.E-06, Q21 |
| updated_at | timestamptz | NO | now() | — | 最終更新日時。確定のときは確定日時 | R-20-2, Q21 |

**一意制約・複合制約**

| 名前 | カラム | 意味 |
|------|--------|------|
| fk_items_session_meeting | (session_id, meeting_id) → T-07 (id, meeting_id) | 項目の会議体は、最初に確定した開催回の会議体と同じ（R-15-3, Q26） |
| uq_items_session_position | (session_id, position) | 1つの開催回の中で並びが重ならない |
| ck_items_kind_fields | CHECK ((kind = 'todo' AND assignee_id IS NOT NULL AND progress IS NOT NULL AND resolved IS NULL) OR (kind = 'open' AND resolved IS NOT NULL AND assignee_id IS NULL AND due_on IS NULL AND progress IS NULL AND carryover_count = 0) OR (kind = 'decision' AND assignee_id IS NULL AND due_on IS NULL AND progress IS NULL AND resolved IS NULL AND carryover_count = 0)) | ToDo は担当者と進捗が必須（R-11-3, R-12-3「担当者は空にできない」）。未決事項は解決の状態が必須。それ以外の種類では NULL（Q2） |

**表示に使う計算値**（列を持たない）

| 値 | 計算 | 使う画面 |
|----|------|---------|
| 未完了 | kind = 'todo' AND progress IN ('todo', 'doing') | S-03, S-04.E-02, S-05 |
| 期限切れ | 未完了 AND due_on < Asia/Tokyo の今日 | S-03.E-01, S-04.E-02, S-05.E-12, S-05.E-TASK-LIST（R-13-3, R-14-2） |
| 持ち越し中 | 未完了 AND carryover_count >= 1 | S-05.E-13（Scope 2） |
| 担当者（無効） | T-01.is_active = false の担当者 | S-05.E-TASK-LIST, S-14.E-01（R-00-4, AC-17-2） |
| 元の開催回 | T-07.held_on（session_id の開催回） | S-05.E-17, S-05.TAB-REVIEW.E-TASK-ORIGIN（AC-15-6） |
| 確認一覧の範囲 | その会議体の status = 'confirmed' の開催回のうち、(held_on, created_at, id) が最も後のもの | S-05.E-19（R-15-8） |

**持ち越しの加算**（API-20・API-33 の中で、確定と同じトランザクション。R-26-2〜R-26-6, Q5）: 開催回 S を確定するとき、同じ会議体の T-10 のうち、kind = 'todo' で progress が done でなく、元の開催回が S より前（§T-07 の順序）の行の carryover_count に1を加える。S で新しく確定した行は 0 から始まる（R-26-1）。S より後の開催回の行は加算しない（R-26-5）。過去の進捗の履歴は使わない（R-26-4）。完了から未完了に戻した行も、その時点で未完了なら加算の対象になる（R-26-6）。確定は取り消せないので、1つの開催回で加えるのは1回まで（R-26-3）。

**状態遷移**（ToDo の progress）

```mermaid
stateDiagram-v2
    [*] --> todo : API-20・API-33
    todo --> doing : API-25
    todo --> done : API-25
    doing --> todo : API-25
    doing --> done : API-25
    done --> todo : API-25
    done --> doing : API-25
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → todo | API-20・API-33 | 会議体の参加者 | 確定の条件（R-11-3〜R-11-6）。確定した ToDo は未着手から（F-11） |
| todo・doing・done の間の任意の遷移 | API-25 | 会議体の参加者（R-12-2） | 終了した会議体でも変えられる（R-12-4）。done から戻した行は持ち越しの回数を保つ（R-26-6）。updated_by・updated_at を更新する（R-20-2） |

**状態遷移**（未決事項の resolved）

```mermaid
stateDiagram-v2
    [*] --> 未解決 : API-20・API-33
    未解決 --> 解決済み : API-25
    解決済み --> 未解決 : API-25
```

| 遷移 | 起こす操作 | 許可される利用者 | 条件 |
|------|-----------|----------------|------|
| [*] → 未解決 | API-20・API-33 | 会議体の参加者 | 内容が必須（R-11-4） |
| 未解決 → 解決済み | API-25 | 会議体の参加者（R-16-2） | なし。決定事項は作らない（R-16-1） |
| 解決済み → 未解決 | API-25 | 会議体の参加者 | なし（誤操作の戻し。Q9） |

### T-11 excluded_candidates

**目的**: 1行が、確定のときに「不要として外す」とされていた候補1件の記録。**由来**: F-10, R-10-4, AC-10-4, S-09.E-35（Q4） **書く操作**: API-20, API-33 **読む操作**: API-21

| カラム | 型 | NULL | 既定値 | 制約 | 説明 | 由来 |
|-------|-----|------|--------|------|------|------|
| id | uuid | NO | uuidv7() | PK | 主キー | 方針 |
| session_id | uuid | NO | — | FK → T-07.id（RESTRICT） | 確定した開催回 | R-10-4 |
| kind | text | NO | — | CHECK (kind IN ('decision', 'todo', 'open')) | 外したときの種類 | Q4, Q29 |
| content | varchar(2000) | NO | — | CHECK (char_length(content) <= 2000) | 外したときの内容（空のまま外した候補もそのまま残す） | S-09.E-35, Q14 |
| excluded_by | uuid | NO | — | FK → T-01.id（RESTRICT） | 「不要として外す」を押した人。Scope 1 では、確定まで同じ画面で操作した利用者 | R-10-4, AC-10-4, Q4 |
| excluded_at | timestamptz | NO | — | — | 外した時刻 | R-10-4, Q4 |
| created_at | timestamptz | NO | now() | — | 記録した日時（確定日時） | 方針 |

S-09.E-35 は excluded_at の順に並べる。

**状態遷移**: 該当なし（確定のときに書き、以後は変えない）

### データベースで守れない業務ルール

CHECK・UNIQUE・外部キーで書けない（他の行や他のテーブルの状態を見る）ルールは、サービスの処理の中で守る。どれも単体テストの対象。

| ルール | 守る場所 | 守り方 |
|--------|---------|--------|
| R-00-1, R-00-2, R-04-2 会議の中身は参加者だけ | 会議の中身を扱う全操作 | T-06 に (meeting_id, 自分) の行があることを確かめる。一覧・検索は T-06 で絞ってから引く |
| R-04-3 未完了の ToDo を担当している人は参加者から外せない | API-09 | その会議体の T-10 で、kind = 'todo'・未完了・assignee_id = その人の件数が0のときだけ、T-06 の行を消す |
| R-05-3 参加者1名以上・無効の利用者を加えない | API-08, API-09 | 書いたあとの参加者が1名以上で、加える利用者が is_active であることを確かめる |
| R-06-2 開催回の参加者は会議体の参加者から | API-14, API-20 | T-08 に書く利用者が T-06 にいることを確かめる |
| R-06-6 終了した会議体に開催回を作れない | API-14, API-20（Scope 1 の作成） | T-05.ended_at が NULL であることを確かめる |
| R-09-3, R-10-7, R-12-3 担当者は有効な会議体の参加者 | API-18, API-20, API-25, API-33 | assignee_id が T-06 にいて、T-01.is_active であることを確かめる |
| R-11-5, R-11-6 担当者不明・AI の推定が残っていれば確定できない | API-20, API-33 | 外していない候補に、担当者の無い ToDo と未確認の印が無いことを確かめる |
| R-11-7, R-19-2 確定した開催回は削除できない | API-19 | T-07.status が draft の行だけを消す |
| R-17-4 有効なシステム管理者を0名にしない | API-28, API-29 | T-01 の is_admin・is_active の行をロックして件数を数えてから更新する（Q11） |
| R-17-7 呼ばれ方は1人10件まで | API-27, API-31 | 書いたあとの T-02 の件数を確かめる（Q14） |
| R-23-3 無効の利用者に再発行しない | API-30 | T-01.is_active を確かめる |

## 4. インデックス

主キー・UNIQUE 制約には PostgreSQL が自動でインデックスを作る。外部キーには自動で作られないので、引く形があるものだけを足す。最終的には `database-and-schema-design` が実際のクエリプランを見て判断する。

| テーブル | カラム | 種類 | 対応する操作・画面 | 理由 |
|---------|--------|------|-------------------|------|
| T-01 | (email) | btree（UNIQUE で自動） | API-01 | ログインでメールアドレスから引く |
| T-02 | (user_id, call_name) | btree（UNIQUE で自動） | API-05, API-17 | 利用者ごとの呼ばれ方を引く |
| T-06 | (user_id) | btree | API-06, API-24, 全操作の参加者判定 | 自分が参加する会議体を引く（主キーは meeting_id が先なので使えない） |
| T-07 | (meeting_id, held_on, created_at, id) | btree | API-12, API-20・API-33（持ち越し・前回の判定）, API-22（E-19） | 会議体ごとに開催回の順序で並べる |
| T-10 | (meeting_id, kind) | btree | API-06, API-09（R-04-3）, API-20・API-33（持ち越しの加算）, API-22 | 会議体ごとの ToDo・未決事項を引く |
| T-10 | (assignee_id) WHERE kind = 'todo' AND progress <> 'done' | btree（部分インデックス） | API-24（S-03） | 自分が担当する未完了の ToDo を引く |
| T-10 | (session_id, position) | btree（UNIQUE で自動） | API-23（S-09） | 開催回の項目を並び順で引く |
| T-11 | (session_id) | btree | API-21（S-09.E-35） | 開催回の外した候補を引く |
| T-09 | (session_id, position) | btree（UNIQUE で自動） | API-13（下書きの再開） | 下書きの候補を並び順で引く |

キーワード検索（API-26, F-21）は `items.content` の部分一致（ILIKE）で、インデックスを作らない。参加する会議体で絞ってから照合する（Q22）。T-03 の日次の削除は行数が少ないので、インデックスを作らない。

## 5. 初期データ・マスタ

| テーブル | 内容 | 投入タイミング | 由来 |
|---------|------|--------------|------|
| T-04 | id = 1、ai_extraction_enabled = false、updated_by = NULL の1行 | T-04 を作るマイグレーションの中 | R-08-1, AC-08-1 |
| T-01 | プロダクトチーム8名（氏名・メールアドレス・役割。仮パスワードのハッシュ、must_change_password = true）。少なくとも1名は is_admin = true | 利用開始の前。仮パスワードはリポジトリとログに置かない（N-08）。投入の方法はインフラ・実行環境で決める（索引 §4） | F-02, R-02-1〜R-02-4, AC-02-1〜AC-02-4 |
| T-02 | 8名の会議での呼ばれ方（チーム名簿の値。`docs/samples/` のチーム名簿.csv にある列） | T-01 と同時 | F-02, AC-02-5 |

役割・進捗・種類のマスタ表は持たない（CHECK 制約で値を限る。Q11, Q29）。会議体と開催回の初期データは持たない（利用者が作る）。

## 6. 保持・削除・個人情報

| テーブル | 個人情報カラム | 保持期間 | 削除方法 | 由来 (N-) |
|---------|--------------|---------|---------|-----------|
| T-01 | name, email | 無期限（システムでは削除しない） | 削除しない。無効にする（R-17-1） | N-14, N-06 |
| T-02 | call_name | 無期限 | 利用者の変更（API-31）で物理削除。それ以外は削除しない | N-14 |
| T-03 | なし（user_id だけ） | 失効するか、最後の操作から7日まで | ログインが成功するたび（API-01。05 JOB-01、ゲート3 G3-6）に物理削除（Q25） | N-06 |
| T-04 | なし | 無期限 | 削除しない | — |
| T-05 | なし | 無期限 | 削除しない。終了にする（F-24） | N-14 |
| T-06 | なし（user_id だけ） | 参加者である間 | 参加者から外すときに物理削除（R-04-3） | — |
| T-07 | raw_text（個人情報・共有を制限したい情報を含みうる） | 無期限（演習期間中は削除しない） | 確定済みは削除しない。下書き（Scope 2）は物理削除（API-19） | N-14, N-09（ログに書かない）, R-22-1 |
| T-08 | なし（user_id だけ） | 開催回と同じ | 下書きの削除で CASCADE。確定済みは削除しない | N-14 |
| T-09 | content（人名を含みうる） | 下書きの間 | 下書きの削除で CASCADE。確定のときは T-10・T-11 に写したあと、同じトランザクションで物理削除する | N-14 |
| T-10 | content（人名を含みうる） | 無期限（演習期間中は削除しない） | 削除しない | N-14 |
| T-11 | content（人名を含みうる） | 無期限 | 削除しない | N-14 |

業務データ（T-01・T-02・T-05〜T-11）を、システムが自動で削除することはない。演習期間のあとの扱いは、クライアントとの運用の判断に任せ、システムに削除の機能は持たせない（Q25。要件の範囲外）。原文・パスワード・認証トークンはログに書かない（N-09）。T-01.password_hash は平文ではない（N-06）。

## 7. マイグレーション方針

Alembic で管理する（01 §6）。変更は expand → backfill → contract の順で行ない、どの変更にも戻る道を用意する。この規則は `database-and-schema-design` に従う。T-04 の初期行（§5）は、T-04 を作るマイグレーションに含める。どの環境に、いつ、どの順で適用するかは、インフラ・実行環境設計書で決める。

## 8. 機能とテーブルの対応

| F- | 書くテーブル | 読むテーブル |
|----|-------------|-------------|
| F-01 | T-01（失敗回数・ロック）, T-03 | T-01, T-03 |
| F-02 | T-01, T-02（初期データ） | — |
| F-03 | T-01 | T-01 |
| F-04 | — | T-06（全操作の参加者判定） |
| F-05 | T-05, T-06 | T-01, T-05, T-06 |
| F-06 | T-07, T-08（Scope 1 は F-11 の確定のときに書く） | T-05, T-06 |
| F-07 | —（ジョブも結果も保存しない。Q7） | T-04, T-06, T-01, T-02 |
| F-08 | T-04 | T-04 |
| F-09 | T-09（Scope 2。Scope 1 は保存しない） | T-06, T-01 |
| F-10 | T-09（Scope 2）, T-11（確定のとき） | T-09 |
| F-11 | T-07, T-08, T-10, T-11 | T-05, T-06, T-07, T-10 |
| F-12 | T-10 | T-10, T-06, T-01 |
| F-13 | — | T-10, T-06, T-05, T-07 |
| F-14 | — | T-10, T-06, T-01, T-07 |
| F-15 | — | T-10, T-07, T-06, T-01 |
| F-16 | T-10 | T-10 |
| F-17 | T-01, T-02 | T-01, T-02, T-03（無効化の判定） |
| F-18 | T-09 | T-07, T-04 |
| F-19 | T-07, T-08, T-09 | T-07, T-08, T-09 |
| F-20 | T-10 | T-10, T-01 |
| F-21 | — | T-10, T-07, T-06, T-05 |
| F-22 | — | T-07 |
| F-23 | T-01 | T-01 |
| F-24 | T-05 | T-05 |
| F-25 | — | T-10, T-07, T-01 |
| F-26 | T-10（確定のときに加算） | T-10 |
