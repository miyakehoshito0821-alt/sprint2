// Review aids for the mock (確認用メニュー). Not part of the product; never shipped.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

export type ScreenState = 'initial' | 'loading' | 'empty' | 'error' | 'success' | 'forbidden';

export const stateLabels: Record<ScreenState, string> = {
  initial: '初期',
  loading: '読込中',
  empty: '空',
  error: 'エラー',
  success: '成功',
  forbidden: '権限なし',
};

interface ReviewState {
  screenState: ScreenState;
  setScreenState: (s: ScreenState) => void;
  checked: Record<string, boolean>;
  toggleChecked: (f: string) => void;
}

const Ctx = createContext<ReviewState | null>(null);

export function ReviewProvider({ children }: { children: ReactNode }) {
  const [screenState, setScreenState] = useState<ScreenState>('initial');
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('mock-review-checked') ?? '{}');
    } catch {
      return {};
    }
  });
  const location = useLocation();
  useEffect(() => setScreenState('initial'), [location.pathname]);
  const toggleChecked = (f: string) =>
    setChecked((prev) => {
      const next = { ...prev, [f]: !prev[f] };
      try {
        localStorage.setItem('mock-review-checked', JSON.stringify(next));
      } catch {
        // per-viewer convenience only
      }
      return next;
    });
  return <Ctx.Provider value={{ screenState, setScreenState, checked, toggleChecked }}>{children}</Ctx.Provider>;
}

export function useReview() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('ReviewProvider missing');
  return ctx;
}
