// Common frame: navigation (F-13 / meetings / 検索 F-21 / admin) and the account menu (F-03, F-01
// logout).
import { Alert, AppBar, Box, Button, Divider, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader, Menu, MenuItem, Toolbar, Typography, useMediaQuery, useTheme } from '@mui/material';
import AssignmentTurnedInOutlined from '@mui/icons-material/AssignmentTurnedInOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import PeopleOutlined from '@mui/icons-material/PeopleOutlined';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import AccountCircleOutlined from '@mui/icons-material/AccountCircleOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLogout } from '../api/generated/endpoints';
import { isAdmin, isPm, useAuth } from '../api/session';
import { tokens } from '../theme/tokens';

interface NavEntry {
  id: string;
  label: string;
  to: string;
  icon: ReactNode;
  f?: string;
}

export function AppLayout() {
  const { user, checking, failed } = useAuth();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('md'));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  if (checking) return null;
  if (failed) {
    return (
      <Alert severity="error" sx={{ m: 2 }} action={<Button color="inherit" onClick={() => window.location.reload()}>再読み込み</Button>}>
        読み込めませんでした。通信状態を確かめて、もう一度お試しください。
      </Alert>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword && location.pathname !== '/password') return <Navigate to="/password" replace />;

  const main: NavEntry[] = [
    { id: 'NAV.E-01', label: '自分の ToDo', to: '/todos', icon: <AssignmentTurnedInOutlined />, f: 'F-13' },
    { id: 'NAV.E-02', label: '会議', to: '/meetings', icon: <GroupsOutlined /> },
    { id: 'NAV.E-03', label: '検索', to: '/search', icon: <SearchOutlined />, f: 'F-21' },
  ];
  const admin: NavEntry[] = [
    { id: 'NAV.E-05', label: '利用者', to: '/admin/users', icon: <PeopleOutlined />, f: 'F-17' },
    { id: 'NAV.E-06', label: '会議の設定', to: '/admin/meetings', icon: <TuneOutlined />, f: 'F-05' },
    { id: 'NAV.E-07', label: 'AI 抽出', to: '/admin/ai', icon: <AutoAwesomeOutlined />, f: 'F-08' },
  ];
  const go = (to: string) => {
    navigate(to);
    setDrawerOpen(false);
  };
  // API-02: S-01 whatever the answer (05)
  const signOut = () => {
    setAnchor(null);
    logout.mutate(undefined, {
      onSettled: () => {
        navigate('/login', { replace: true });
        queryClient.clear();
      },
    });
  };
  const selected = (to: string) => location.pathname === to || (to !== '/todos' && location.pathname.startsWith(to + '/'));

  const nav = (
    <Box component="nav" aria-label="メインメニュー" sx={{ width: tokens.layout.navWidth, pt: 1 }}>
      <List>
        {main.map((n) => (
          <ListItemButton key={n.to} data-id={n.id} data-f={n.f} selected={selected(n.to)} onClick={() => go(n.to)}>
            <ListItemIcon sx={{ minWidth: 36 }}>{n.icon}</ListItemIcon>
            <ListItemText primary={n.label} />
          </ListItemButton>
        ))}
      </List>
      {isAdmin(user) && (
        <>
          <Divider />
          <List data-id="NAV.E-04" subheader={<ListSubheader sx={{ bgcolor: 'transparent' }}>管理（システム管理者）</ListSubheader>}>
            {admin.map((n) => (
              <ListItemButton key={n.to} data-id={n.id} data-f={n.f} selected={selected(n.to)} onClick={() => go(n.to)}>
                <ListItemIcon sx={{ minWidth: 36 }}>{n.icon}</ListItemIcon>
                <ListItemText primary={n.label} />
              </ListItemButton>
            ))}
          </List>
        </>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar position="fixed" color="inherit" sx={{ borderBottom: 1, borderColor: 'divider', zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar>
          {narrow && (
            <IconButton data-id="NAV.E-08" edge="start" aria-label="メニューを開く" onClick={() => setDrawerOpen(true)} sx={{ mr: 1 }}>
              <MenuIcon />
            </IconButton>
          )}
          <Typography data-id="NAV.E-09" sx={{ fontWeight: 800, color: 'primary.main', flexGrow: 1, cursor: 'pointer' }} onClick={() => go('/todos')}>
            議事録タスク
          </Typography>
          <IconButton data-id="NAV.E-10" aria-label="アカウントメニュー" onClick={(e) => setAnchor(e.currentTarget)} sx={{ borderRadius: 1, gap: 1 }}>
            <AccountCircleOutlined />
            {!narrow && (
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {user.name}
                {isPm(user) && '（PM）'}
                {isAdmin(user) && '（管理者）'}
              </Typography>
            )}
          </IconButton>
          <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            <MenuItem data-id="NAV.E-11" data-f="F-03" onClick={() => { setAnchor(null); go('/password'); }}>
              パスワードを変更
            </MenuItem>
            <MenuItem data-id="NAV.E-12" data-f="F-01" onClick={signOut}>
              ログアウト
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
      {narrow ? (
        <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
          <Toolbar />
          {nav}
        </Drawer>
      ) : (
        <Drawer variant="permanent" sx={{ width: tokens.layout.navWidth, '& .MuiDrawer-paper': { width: tokens.layout.navWidth, borderRight: 1, borderColor: 'divider', bgcolor: 'background.default' } }}>
          <Toolbar />
          {nav}
        </Drawer>
      )}
      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, px: { xs: 2, md: 4 }, py: 3, pb: 12 }}>
        <Toolbar />
        <Box sx={{ maxWidth: tokens.layout.contentMax, mx: 'auto' }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}

export function PageHeader({ screen, title, sub, actions }: { screen: string; title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: { xs: 'flex-start', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5, mb: 2.5 }}>
      <Box sx={{ flexGrow: 1 }}>
        <Typography data-id={`${screen}.E-TITLE`} variant="h1">
          {title}
        </Typography>
        {sub && <Box sx={{ color: 'text.secondary', mt: 0.5 }}>{sub}</Box>}
      </Box>
      {actions}
    </Box>
  );
}
