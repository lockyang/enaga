import { EnagaDatabase } from './dexie';
import { createRepositories } from './repositories';

export const db = new EnagaDatabase();
export const repos = createRepositories(db);
export type AppRepositories = typeof repos;
