import React from 'react';
import { useDispatch } from 'react-redux';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  IconButton,
  Alert,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import { setUncurlConfig } from '../azureConnection/connectionSlice';
import type { UncurlConnectionConfig, WorkItem } from '../../types/azureDevOps';
import { TasqueeConnectPanel } from './TasqueeConnectPanel';

interface TasqueeAuthDialogProps {
  open: boolean;
  onClose: () => void;
  pendingItem?: WorkItem | null;
  onAuthorized?: (token: string) => void;
  errorMessage?: string | null;
}

export const TasqueeAuthDialog: React.FC<TasqueeAuthDialogProps> = ({
  open,
  onClose,
  pendingItem,
  onAuthorized,
  errorMessage
}) => {
  const dispatch = useDispatch();

  const handleConnected = (config: UncurlConnectionConfig) => {
    dispatch(setUncurlConfig(config));
    onAuthorized?.(config.bearerToken);
    onClose();
  };

  const handleContinue = (config: UncurlConnectionConfig) => {
    onAuthorized?.(config.bearerToken);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.25)',
            maxHeight: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' },
            m: { xs: 1, sm: 2 },
            display: 'flex',
            flexDirection: 'column',
          }
        }
      }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #1e3a2f 0%, #356854 100%)',
          color: '#FFFFFF',
          py: 2,
          px: { xs: 2, sm: 3 },
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              bgcolor: 'rgba(255, 255, 255, 0.15)',
              borderRadius: 2,
              p: 0.8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <VpnKeyIcon sx={{ color: '#FFFFFF', fontSize: 24 }} />
          </Box>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#FFFFFF', lineHeight: 1.2, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
              Connect Tasquee
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255, 255, 255, 0.85)', fontWeight: 500 }}>
              {pendingItem ? `Needed to add Task #${pendingItem.id}` : 'Sign in once — stays connected automatically'}
            </Typography>
          </Box>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: '#FFFFFF' }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, flex: 1, overflowY: 'auto' }}>
        {errorMessage && (
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
            {errorMessage}
          </Alert>
        )}

        {pendingItem && (
          <Box
            sx={{
              p: 1.8,
              mb: 2,
              borderRadius: 2,
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(0, 180, 216, 0.08)' : '#f0f9ff'),
              border: '1px solid #bae6fd',
            }}
          >
            <Typography variant="caption" sx={{ color: '#0369a1', fontWeight: 800, textTransform: 'uppercase' }}>
              Ready to add:
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.primary', mt: 0.3 }}>
              #{pendingItem.id}: {pendingItem.fields['System.Title']}
            </Typography>
          </Box>
        )}

        <TasqueeConnectPanel
          onConnected={handleConnected}
          onContinue={handleContinue}
          continueLabel={pendingItem ? 'Add task with this account' : 'Use this account'}
          forceForm={!!errorMessage}
        />
      </DialogContent>

      <DialogActions sx={{ flexShrink: 0, px: { xs: 2, sm: 3 }, py: 1.5, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'action.hover' }}>
        <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
};
