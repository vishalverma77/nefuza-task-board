import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  IconButton,
  InputAdornment,
  Paper,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import LoginIcon from '@mui/icons-material/Login';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import LogoutIcon from '@mui/icons-material/Logout';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import TuneIcon from '@mui/icons-material/Tune';
import { useSnackbar } from 'notistack';
import type { RootState } from '../../app/store';
import type { UncurlConnectionConfig } from '../../types/azureDevOps';
import { DEFAULT_UNCURL_CONFIG } from '../../services/uncurlApi';
import { updateUncurlToken } from '../azureConnection/connectionSlice';
import {
  clearTasqueeSession,
  getJwtEmail,
  getJwtExpiry,
  getValidTasqueeAccessToken,
  hasTasqueeAutoRefresh,
  parseTasqueeTokenInput,
  refreshTasqueeAccessToken,
  setStoredRefreshToken,
  signInToTasquee,
  TASQUEE_COPY_SESSION_SNIPPET,
  TASQUEE_SESSION_STORAGE_KEY,
} from '../../services/tasqueeAuth';

const BRAND = '#356854';

interface TasqueeConnectPanelProps {
  /** Called with a ready-to-use config after a successful sign-in / paste. */
  onConnected: (config: UncurlConnectionConfig) => void | Promise<void>;
  /** Label of the main action for the "connected" state (e.g. "Open Tasquee Board"). */
  continueLabel?: string;
  /** Optional action when already connected (e.g. open the board / add the task). */
  onContinue?: (config: UncurlConnectionConfig) => void;
  /** Start with the sign-in form open even if a session exists. */
  forceForm?: boolean;
  /** Tighter layout (slim status row, shorter texts) for places that must fit on one screen. */
  compact?: boolean;
}

const formatTime = (epochSeconds: number) =>
  new Date(epochSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * Single, shared Tasquee connection UI used everywhere a Tasquee token is needed.
 * - Option 1: Sign in with Tasquee email/password (own session, auto-refresh)
 * - Option 2: Paste the session JSON from the Tasquee tab (auto-refresh) or a plain Bearer token
 * - Shows the current session status, with "Refresh now" and "Sign out"
 */
export const TasqueeConnectPanel: React.FC<TasqueeConnectPanelProps> = ({
  onConnected,
  continueLabel,
  onContinue,
  forceForm = false,
  compact = false,
}) => {
  const dispatch = useDispatch();
  const { enqueueSnackbar } = useSnackbar();
  const uncurlConfig = useSelector((state: RootState) => state.connection.uncurlConfig);

  const [mode, setMode] = useState<'signin' | 'paste'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pasteValue, setPasteValue] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showManualPaste, setShowManualPaste] = useState(!compact);
  const [apiKey, setApiKey] = useState(uncurlConfig?.apiKey || DEFAULT_UNCURL_CONFIG.apiKey);
  const [requestUrl, setRequestUrl] = useState(uncurlConfig?.requestUrl || DEFAULT_UNCURL_CONFIG.requestUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(forceForm);
  // Re-render periodically so the expiry countdown / status stays accurate
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(id);
  }, []);

  const token = uncurlConfig?.bearerToken || '';
  const session = useMemo(() => {
    if (!token) return null;
    const exp = getJwtExpiry(token);
    return {
      email: getJwtEmail(token),
      exp,
      expired: exp ? exp <= now : false,
      autoRefresh: hasTasqueeAutoRefresh(),
    };
  }, [token, now]);

  const isConnected = !!session && (!session.expired || session.autoRefresh);
  const formVisible = showForm || !isConnected;

  const buildConfig = (accessToken: string): UncurlConnectionConfig => ({
    organization: 'uncurl:health',
    requestUrl: requestUrl.trim() || DEFAULT_UNCURL_CONFIG.requestUrl,
    apiKey: apiKey.trim() || DEFAULT_UNCURL_CONFIG.apiKey,
    bearerToken: accessToken,
  });

  const finishConnect = async (accessToken: string, autoRefresh: boolean) => {
    await onConnected(buildConfig(accessToken));
    setShowForm(false);
    setPassword('');
    setPasteValue('');
    setNow(Math.floor(Date.now() / 1000));
    enqueueSnackbar(
      autoRefresh
        ? 'Connected to Tasquee — the token will now refresh automatically.'
        : 'Connected with a plain token. It expires in about 1 hour — use Sign in for auto-refresh.',
      { variant: autoRefresh ? 'success' : 'warning' }
    );
  };

  const handleSignIn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your Tasquee email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { accessToken } = await signInToTasquee(email, password, apiKey.trim() || DEFAULT_UNCURL_CONFIG.apiKey);
      await finishConnect(accessToken, true);
    } catch (err) {
      setError(
        `Sign-in failed: ${(err as Error)?.message || 'unknown error'}. ` +
          'If you log in to Tasquee with Google / SSO, use the "Copy from Tasquee" tab instead.'
      );
    } finally {
      setBusy(false);
    }
  };

  const connectWithPasted = async (raw: string) => {
    const parsed = parseTasqueeTokenInput(raw);
    if (!parsed.accessToken) {
      setError('Nothing to connect — paste the copied Tasquee session or a Bearer token.');
      return;
    }
    if (!getJwtExpiry(parsed.accessToken)) {
      setError('That does not look like a Tasquee token. Copy it again using the steps below.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let accessToken = parsed.accessToken;
      if (parsed.refreshToken) {
        setStoredRefreshToken(parsed.refreshToken);
        // If the copied access token is already old, swap it for a fresh one right away
        accessToken = await getValidTasqueeAccessToken(accessToken, apiKey.trim() || DEFAULT_UNCURL_CONFIG.apiKey);
      } else {
        // Plain token: forget any refresh token from a different, older session
        setStoredRefreshToken(null);
        const exp = getJwtExpiry(accessToken);
        if (exp && exp <= Math.floor(Date.now() / 1000)) {
          setError('This token has already expired. Copy the full session instead (see steps below) so it can auto-refresh.');
          return;
        }
      }
      await finishConnect(accessToken, !!parsed.refreshToken);
    } catch (err) {
      setError((err as Error)?.message || 'Could not connect with this token.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setPasteValue(text.trim());
        await connectWithPasted(text.trim());
      } else {
        setError('Clipboard is empty. Copy the session from Tasquee first.');
      }
    } catch {
      setError('Clipboard access was blocked by the browser. Paste into the box below instead.');
    }
  };

  const handleRefreshNow = async () => {
    setBusy(true);
    setError(null);
    try {
      await refreshTasqueeAccessToken(uncurlConfig?.apiKey || DEFAULT_UNCURL_CONFIG.apiKey);
      enqueueSnackbar('Tasquee token refreshed.', { variant: 'success' });
    } catch (err) {
      setError((err as Error)?.message || 'Refresh failed. Please sign in again.');
    } finally {
      setBusy(false);
      setNow(Math.floor(Date.now() / 1000));
    }
  };

  const handleSignOut = () => {
    clearTasqueeSession();
    dispatch(updateUncurlToken(''));
    setShowForm(true);
    setError(null);
    enqueueSnackbar('Signed out of Tasquee in this app.', { variant: 'info' });
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    enqueueSnackbar(`${label} copied`, { variant: 'info' });
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: compact ? 1.5 : 2 }}>
      {/* ---------- Slim "expired" row (compact mode) ---------- */}
      {session && compact && !isConnected && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.2,
            py: 0.6,
            borderRadius: 2,
            border: '1px solid rgba(239, 68, 68, 0.35)',
            bgcolor: 'rgba(239, 68, 68, 0.05)',
          }}
        >
          <WarningAmberIcon sx={{ color: '#dc2626', fontSize: 18, flexShrink: 0 }} />
          <Typography
            variant="caption"
            sx={{ flex: 1, minWidth: 0, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={session.email}
          >
            Session expired{session.email ? ` · ${session.email}` : ''}
          </Typography>
          <Button
            size="small"
            color="error"
            onClick={handleSignOut}
            sx={{ textTransform: 'none', fontWeight: 700, minWidth: 0, py: 0, flexShrink: 0 }}
          >
            Sign out
          </Button>
        </Box>
      )}

      {/* ---------- Current session status ---------- */}
      {session && !(compact && !isConnected) && (
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 1.5, sm: 1.8 },
            borderRadius: 2,
            borderColor: isConnected ? 'rgba(53, 104, 84, 0.35)' : 'rgba(239, 68, 68, 0.4)',
            bgcolor: isConnected ? 'rgba(53, 104, 84, 0.06)' : 'rgba(239, 68, 68, 0.05)',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.2 }}>
            {isConnected ? (
              <VerifiedUserIcon sx={{ color: BRAND, mt: 0.2, flexShrink: 0 }} />
            ) : (
              <WarningAmberIcon sx={{ color: '#dc2626', mt: 0.2, flexShrink: 0 }} />
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.3 }}>
                  {isConnected ? 'Connected to Tasquee' : 'Tasquee session expired'}
                </Typography>
                <Chip
                  size="small"
                  icon={session.autoRefresh ? <AutorenewIcon sx={{ fontSize: '0.95rem !important' }} /> : undefined}
                  label={session.autoRefresh ? 'Auto-refresh' : session.expired ? 'Expired' : 'Manual'}
                  sx={{
                    height: 22,
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    bgcolor: session.autoRefresh ? BRAND : session.expired ? '#dc2626' : '#d97706',
                    color: '#fff',
                    '& .MuiChip-icon': { color: '#fff' },
                  }}
                />
              </Box>
              {session.email && (
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 600, color: 'text.primary', fontSize: '0.8rem', overflowWrap: 'anywhere', mt: 0.2 }}
                >
                  {session.email}
                </Typography>
              )}
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.4, lineHeight: 1.4 }}>
                {session.autoRefresh
                  ? 'Auto-refresh is ON — you will not need to enter a token again.'
                  : session.expired
                    ? 'This was a plain token without auto-refresh. Please sign in again below.'
                    : `Plain token (no auto-refresh) — expires at ${session.exp ? formatTime(session.exp) : 'unknown'}.`}
              </Typography>
            </Box>
          </Box>
          <Box
            sx={{
              display: 'flex',
              gap: 1,
              mt: 1.5,
              flexWrap: 'wrap',
              '& > .MuiButton-root': { flex: { xs: '1 1 auto', sm: '0 0 auto' } },
            }}
          >
            {isConnected && onContinue && uncurlConfig && (
              <Button
                size="small"
                variant="contained"
                onClick={() => onContinue(uncurlConfig)}
                disabled={busy}
                sx={{ textTransform: 'none', fontWeight: 800, bgcolor: BRAND, '&:hover': { bgcolor: '#24483a' } }}
              >
                {continueLabel || 'Continue'}
              </Button>
            )}
            {session.autoRefresh && (
              <Button
                size="small"
                variant="outlined"
                startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <AutorenewIcon />}
                onClick={() => void handleRefreshNow()}
                disabled={busy}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: BRAND, color: BRAND }}
              >
                Refresh now
              </Button>
            )}
            {isConnected && (
              <Button
                size="small"
                variant="text"
                onClick={() => setShowForm((v) => !v)}
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                {showForm ? 'Hide' : 'Switch account'}
              </Button>
            )}
            <Button
              size="small"
              color="error"
              startIcon={<LogoutIcon />}
              onClick={handleSignOut}
              sx={{ textTransform: 'none', fontWeight: 700, ml: { sm: 'auto' } }}
            >
              Sign out
            </Button>
          </Box>
        </Paper>
      )}

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {/* ---------- Connect form ---------- */}
      <Collapse in={formVisible} unmountOnExit>
        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <Tabs
            value={mode}
            onChange={(_, v) => {
              setMode(v);
              setError(null);
            }}
            variant="fullWidth"
            sx={{
              borderBottom: '1px solid',
              borderColor: 'divider',
              minHeight: 42,
              '& .MuiTab-root': {
                textTransform: 'none',
                fontWeight: 700,
                minHeight: 42,
                minWidth: 0,
                px: { xs: 0.5, sm: 2 },
                fontSize: { xs: '0.8rem', sm: '0.875rem' },
                gap: { xs: 0.5, sm: 1 },
              },
              '& .MuiTab-iconWrapper': { m: 0 },
              '& .Mui-selected': { color: `${BRAND} !important` },
              '& .MuiTabs-indicator': { bgcolor: BRAND },
            }}
          >
            <Tab
              value="signin"
              label={
                <span>
                  Sign in
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    {' '}(recommended)
                  </Box>
                </span>
              }
              icon={<LoginIcon fontSize="small" />}
              iconPosition="start"
            />
            <Tab
              value="paste"
              label={
                <span>
                  Copy
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    {' '}from Tasquee
                  </Box>
                  <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                    {' '}session
                  </Box>
                </span>
              }
              icon={<ContentPasteIcon fontSize="small" />}
              iconPosition="start"
            />
          </Tabs>

          <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
            {mode === 'signin' ? (
              <Box component="form" onSubmit={handleSignIn} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>
                  {compact
                    ? 'Sign in once — stays connected automatically. Password is never stored.'
                    : 'Use your Tasquee login. This app gets its own session that refreshes automatically — your password is used once and never stored.'}
                </Typography>
                <TextField
                  size="small"
                  label="Tasquee email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  fullWidth
                />
                <TextField
                  size="small"
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  fullWidth
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton size="small" edge="end" onClick={() => setShowPassword((v) => !v)}>
                            {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={busy || !email.trim() || !password}
                  startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <LoginIcon />}
                  sx={{ textTransform: 'none', fontWeight: 800, bgcolor: BRAND, '&:hover': { bgcolor: '#24483a' } }}
                >
                  {busy ? 'Signing in...' : 'Sign in to Tasquee'}
                </Button>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {!compact && (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    For Google / SSO logins. Do this once — the session auto-refreshes afterwards.
                  </Typography>
                )}
                <Box
                  component="ol"
                  sx={{
                    m: 0,
                    pl: 2.5,
                    '& li': { mb: compact ? 0.4 : 0.8, fontSize: compact ? '0.78rem' : '0.82rem', lineHeight: 1.4 },
                  }}
                >
                  <li>Open Tasquee (logged in), press <b>F12</b> → <b>Console</b>.</li>
                  <li>
                    Run this line (copies your session):
                    <Box
                      sx={{
                        mt: 0.6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        p: 0.8,
                        pl: 1.2,
                        borderRadius: 1.5,
                        bgcolor: 'action.hover',
                        fontFamily: 'monospace',
                        fontSize: '0.75rem',
                        wordBreak: 'break-all',
                      }}
                    >
                      <Box sx={{ flex: 1 }}>{TASQUEE_COPY_SESSION_SNIPPET}</Box>
                      <Tooltip title="Copy command">
                        <IconButton size="small" onClick={() => copyText(TASQUEE_COPY_SESSION_SNIPPET, 'Command')}>
                          <ContentCopyIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </li>
                  <li>Come back and click <b>Paste &amp; Connect</b>.</li>
                </Box>
                <Button
                  variant="contained"
                  onClick={() => void handlePasteFromClipboard()}
                  disabled={busy}
                  startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <ContentPasteIcon />}
                  sx={{ textTransform: 'none', fontWeight: 800, bgcolor: BRAND, '&:hover': { bgcolor: '#24483a' } }}
                >
                  Paste &amp; Connect
                </Button>
                {!showManualPaste && (
                  <Button
                    size="small"
                    color="inherit"
                    onClick={() => setShowManualPaste(true)}
                    sx={{ textTransform: 'none', fontSize: '0.75rem', color: 'text.secondary', alignSelf: 'flex-start', py: 0 }}
                  >
                    Paste manually instead
                  </Button>
                )}
                {showManualPaste && (
                <TextField
                  size="small"
                  multiline
                  minRows={2}
                  maxRows={4}
                  label="…or paste here manually"
                  placeholder={`Value of ${TASQUEE_SESSION_STORAGE_KEY}, or a Bearer token`}
                  value={pasteValue}
                  onChange={(e) => setPasteValue(e.target.value)}
                  disabled={busy}
                  sx={{ '& textarea': { fontFamily: 'monospace', fontSize: '0.78rem' } }}
                />
                )}
                {pasteValue.trim() && (
                  <Button
                    variant="outlined"
                    onClick={() => void connectWithPasted(pasteValue)}
                    disabled={busy}
                    sx={{ textTransform: 'none', fontWeight: 700, borderColor: BRAND, color: BRAND }}
                  >
                    Connect
                  </Button>
                )}
                <Typography variant="caption" sx={{ color: 'text.secondary', display: compact ? 'none' : 'block' }}>
                  Note: this shares the session with your Tasquee tab. If Tasquee ever logs you out, just sign in there
                  and repeat these steps — or use <b>Sign in</b> for a fully independent session.
                </Typography>
              </Box>
            )}

            {/* Advanced settings */}
            <Box sx={{ mt: 1.5 }}>
              <Button
                size="small"
                color="inherit"
                startIcon={<TuneIcon sx={{ fontSize: 14 }} />}
                onClick={() => setShowAdvanced((v) => !v)}
                sx={{ textTransform: 'none', fontSize: '0.75rem', color: 'text.secondary' }}
              >
                {showAdvanced ? 'Hide advanced settings' : 'Advanced settings'}
              </Button>
              <Collapse in={showAdvanced}>
                <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <TextField
                    size="small"
                    label="Supabase API key (anon)"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    disabled={busy}
                    fullWidth
                  />
                  <TextField
                    size="small"
                    label="Board cards request URL"
                    value={requestUrl}
                    onChange={(e) => setRequestUrl(e.target.value)}
                    disabled={busy}
                    fullWidth
                  />
                </Box>
              </Collapse>
            </Box>
          </Box>
        </Paper>
      </Collapse>
    </Box>
  );
};
