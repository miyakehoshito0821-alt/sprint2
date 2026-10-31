import { createTheme } from '@mui/material/styles';
import { tokens } from './tokens';

const c = tokens.color;

export const theme = createTheme({
  palette: {
    primary: { main: c.ink, dark: c.inkStrong, light: c.inkSoft, contrastText: c.surface },
    secondary: { main: c.amber, light: c.amberSoft, contrastText: c.surface },
    error: { main: c.danger, light: c.dangerSoft },
    success: { main: c.success, light: c.successSoft },
    warning: { main: c.amber, light: c.amberSoft },
    text: { primary: c.text, secondary: c.textMuted },
    background: { default: c.canvas, paper: c.surface },
    divider: c.line,
  },
  shape: { borderRadius: tokens.radius },
  typography: {
    fontFamily: tokens.font.family,
    fontSize: tokens.font.base - 1,
    h1: { fontSize: '1.5rem', fontWeight: 700, letterSpacing: 0 },
    h2: { fontSize: '1.2rem', fontWeight: 700, letterSpacing: 0 },
    h3: { fontSize: '1.05rem', fontWeight: 700, letterSpacing: 0 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { border: `1px solid ${c.line}` } } },
    MuiAppBar: { styleOverrides: { root: { border: 'none' } } },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 700, color: c.textMuted, whiteSpace: 'nowrap' } } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiSelect: { defaultProps: { size: 'small' } },
  },
});
