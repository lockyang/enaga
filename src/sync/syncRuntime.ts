import { repos } from '../db/singleton';
import { WorkerAuthProvider } from './authProvider';
import { GoogleDriveClient } from './driveClient';
import { createSyncEngine } from './syncEngine';

export const authProvider = new WorkerAuthProvider();

export const driveClient = new GoogleDriveClient(async () => {
  const token = await authProvider.getAccessToken();
  return token?.accessToken ?? null;
});

export const syncController = createSyncEngine({
  repos,
  authProvider,
  driveClient,
});
