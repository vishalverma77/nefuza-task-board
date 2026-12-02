import { configureStore } from '@reduxjs/toolkit';
import connectionReducer, { updateUncurlToken } from '../modules/azureConnection/connectionSlice';
import { onTasqueeTokenRefreshed, startTasqueeAutoRefresh } from '../services/tasqueeAuth';

export const store = configureStore({
  reducer: {
    connection: connectionReducer,
  },
});

// Keep Redux in sync whenever the Tasquee access token is auto-refreshed,
// and refresh it in the background before it expires.
onTasqueeTokenRefreshed((token) => store.dispatch(updateUncurlToken(token)));
startTasqueeAutoRefresh(() => store.getState().connection.uncurlConfig?.apiKey);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
