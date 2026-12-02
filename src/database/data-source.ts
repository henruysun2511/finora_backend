import * as path from 'path';
import { DataSource } from 'typeorm';
import { DatabaseConfig } from '../config/database.config';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: DatabaseConfig.URL,
  ssl:
    DatabaseConfig.URL.includes('sslmode=require') ||
    DatabaseConfig.URL.includes('neon.tech')
      ? { rejectUnauthorized: false }
      : false,
  entities: [path.join(__dirname, '..', '**', '*.entity{.ts,.js}').replace(/\\/g, '/')],
  migrations: [path.join(__dirname, 'migrations', '*{.ts,.js}').replace(/\\/g, '/')],
  migrationsTransactionMode: 'each',
  synchronize: false,
  logging: true,
});
