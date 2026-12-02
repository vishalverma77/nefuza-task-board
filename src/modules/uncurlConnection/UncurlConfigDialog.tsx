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
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import { useSnackbar } from 'notistack';
import { setUncurlConfig } from '../azureConnection/connectionSlice';
import { fetchUncurlWorkItems } from '../../services/uncurlApi';
import type { UncurlConnectionConfig } from '../../types/azureDevOps';
import { TasqueeConnectPanel } from '../tasqueeAuth/TasqueeConnectPanel';

interface UncurlConfigDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const UncurlConfigDialog: React.FC<UncurlConfigDialogProps> = ({
  open,
  onClose,
  onSuccess
}) => {
  const dispatch = useDispatch();
  const { enqueueSnackbar } = useSnackbar();

  const openBoard = (config: UncurlConnectionConfig) => {
    dispatch(setUncurlConfig(config));
    onSuccess?.();
    onClose();
  };

  const handleConnected = async (config: UncurlConnectionConfig) => {
    // Verify the session can actually read the board before switching to it
    try {
      await fetchUncurlWorkItems(config);
    } catch (err) {
      enqueueSnackbar((err as Error)?.message || 'Connected, but could not load Tasquee tasks.', { variant: 'warning' });
    }
    openBoard(config);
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
            display: 'flex',
            flexDirection: 'column',
            maxHeight: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 64px)' },
            m: { xs: 1, sm: 2 },
          }
        }
      }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          bgcolor: '#356854',
          color: '#FFFFFF',
          py: 2,
          px: { xs: 2, sm: 3 },
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <VpnKeyIcon sx={{ color: '#FFFFFF', fontSize: 24 }} />
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#FFFFFF', lineHeight: 1.2, fontSize: { xs: '1rem', sm: '1.25rem' } }}>
              Connect Tasquee Board
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255, 255, 255, 0.85)', fontWeight: 500 }}>
              Sign in once — the session refreshes automatically
            </Typography>
          </Box>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: '#FFFFFF' }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, flex: 1, overflowY: 'auto' }}>
        <TasqueeConnectPanel
          onConnected={handleConnected}
          onContinue={openBoard}
          continueLabel="Open Tasquee Board"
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
