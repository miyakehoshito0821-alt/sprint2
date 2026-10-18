// 確認用メニュー: user switch, screen-state switch and the feature checklist.
// Styled outside the product tokens on purpose so it reads as a tool, not as the design.
import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUser } from '../mock/adapter';
import { useAuth } from '../mock/session';
import { features, reviewUsers } from './features';
import { stateLabels, useReview, type ScreenState } from './ReviewContext';

const tool = {
  bg: '#26282B',
  fg: '#F2F2F2',
  muted: '#A9AEB3',
  accent: '#7FD1AE',
};

export function ReviewMenu() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem('mock-review-seen') === '1';
    } catch {
      return false;
    }
  });
  const { screenState, setScreenState, checked, toggleChecked } = useReview();
  const { user, setUser } = useAuth();
  const navigate = useNavigate();

  const toggle = () => {
    setOpen((o) => !o);
    if (!seen) {
      setSeen(true);
      try {
        localStorage.setItem('mock-review-seen', '1');
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable="true"]')) return;
      if (e.key === '?') toggle();
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const switchUser = async (id: string) => {
    const u = await getUser(id);
    setUser({ ...u, mustChangePassword: false });
    navigate('/todos');
  };

  const done = features.filter((f) => checked[f.id]).length;

  return (
    <div data-review-aid style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 2000, fontFamily: 'system-ui, sans-serif' }}>
      {!seen && !open && (
        <div style={{ position: 'absolute', right: 0, bottom: 72, width: 260, background: '#FFF8C5', color: '#3A3000', border: '1px solid #D4C25A', borderRadius: 6, padding: '8px 10px', fontSize: 13, lineHeight: 1.5, boxShadow: '0 2px 8px rgba(0,0,0,.15)' }}>
          ここを押すと、利用者の切替・画面の状態・機能一覧が出ます（確認用。本番には出ません）
        </div>
      )}
      {open && (
        <div role="dialog" aria-label="確認用メニュー" style={{ position: 'absolute', right: 0, bottom: 72, width: 380, maxHeight: '75vh', overflowY: 'auto', background: tool.bg, color: tool.fg, borderRadius: 10, padding: 16, boxShadow: '0 6px 24px rgba(0,0,0,.35)', fontSize: 13 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>確認用メニュー — 本番には表示されません</div>

          <section style={{ marginBottom: 14 }}>
            <div style={{ color: tool.muted, marginBottom: 6 }}>利用者を切り替える</div>
            {reviewUsers.map((r) => (
              <button key={r.userId} onClick={() => switchUser(r.userId)} style={btn(user?.id === r.userId)}>
                <strong>{r.label}</strong>
                <span style={{ color: tool.muted, marginLeft: 6 }}>{r.note}</span>
              </button>
            ))}
            <button onClick={() => { setUser(null); navigate('/login'); }} style={btn(false)}>
              ログアウトしてログイン画面へ（初回ログインの確認は 山本 さくら で）
            </button>
          </section>

          <section style={{ marginBottom: 14 }}>
            <div style={{ color: tool.muted, marginBottom: 6 }}>画面の状態を切り替える（この画面）</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(Object.keys(stateLabels) as ScreenState[]).map((s) => (
                <button key={s} onClick={() => setScreenState(s)} style={{ ...chip, background: screenState === s ? tool.accent : 'transparent', color: screenState === s ? '#111' : tool.fg }}>
                  {stateLabels[s]}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div style={{ color: tool.muted, marginBottom: 6 }}>機能一覧（確認できたら押して ✅ に）— {done} / {features.length}</div>
            {features.map((f) => (
              <button key={f.id} onClick={() => toggleChecked(f.id)} style={{ ...btn(false), display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <span>{checked[f.id] ? '✅' : '⬜'}</span>
                <span>
                  <strong>{f.id}</strong> {f.name}
                  {f.scope === 2 && <span style={{ color: tool.muted }}>（Scope 2）</span>}
                  <br />
                  <span style={{ color: tool.muted }}>{f.where}</span>
                </span>
              </button>
            ))}
          </section>
        </div>
      )}
      <button onClick={toggle} aria-expanded={open} style={{ background: tool.bg, color: tool.fg, border: '2px dashed #9AA0A6', borderRadius: 999, padding: '10px 18px', minHeight: 52, cursor: 'pointer', textAlign: 'left', lineHeight: 1.3, boxShadow: '0 2px 10px rgba(0,0,0,.25)' }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>確認用メニュー</div>
        <div style={{ fontSize: 11, color: tool.muted }}>利用者・画面の状態を切り替える</div>
      </button>
    </div>
  );
}

const btn = (active: boolean): CSSProperties => ({
  display: 'block',
  width: '100%',
  textAlign: 'left',
  background: active ? '#3A3F44' : 'transparent',
  color: tool.fg,
  border: `1px solid ${active ? tool.accent : '#44484D'}`,
  borderRadius: 6,
  padding: '6px 8px',
  marginBottom: 4,
  cursor: 'pointer',
  fontSize: 13,
});

const chip: CSSProperties = {
  border: '1px solid #5A5F64',
  borderRadius: 999,
  padding: '3px 10px',
  cursor: 'pointer',
  fontSize: 12,
};
