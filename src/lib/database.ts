/**
 * Cliente de Banco de Dados Oficial - MongoDB Atlas (EE Clóvis de Lucca)
 * Gerencia persistência, consultas e coleções com o cluster Atlas.
 */

export * from './mongoDatabaseBridge';
import { initializeDatabase, getDatabaseClient, MongoDatabaseClient } from './mongoDatabaseBridge';

export const db: MongoDatabaseClient = initializeDatabase();

export function getDb(): MongoDatabaseClient {
  return getDatabaseClient();
}

if (typeof window !== 'undefined') {
  (window as any).reactDb = db;
  (window as any).db = db;
}
