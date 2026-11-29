import { pool } from '../config';
import type { AppPage, CreateUserInput, ManagedUser, UpdateUserInput, UserRole } from '@pump/shared';

interface UserRow extends ManagedUser {
  password_hash?: string;
}

export async function listUsers(): Promise<ManagedUser[]> {
  const result = await pool.query<UserRow>(
    `SELECT id, username, name, role, active, permissions, created_at
     FROM app_users ORDER BY created_at DESC, id DESC`,
  );
  return result.rows.map((row) => ({ ...row, permissions: normalizePermissions(row.permissions) }));
}

export async function getUserById(id: number): Promise<UserRow | null> {
  const result = await pool.query<UserRow>(
    'SELECT id, username, name, role, active, permissions, created_at FROM app_users WHERE id = $1',
    [id],
  );
  const row = result.rows[0];
  return row ? { ...row, permissions: normalizePermissions(row.permissions) } : null;
}

export async function findUserForLogin(username: string): Promise<(UserRow & { password_hash: string }) | null> {
  const result = await pool.query<UserRow & { password_hash: string }>(
    `SELECT id, username, name, role, active, permissions, created_at, password_hash
     FROM app_users WHERE username = $1 AND active = TRUE`,
    [username],
  );
  const row = result.rows[0];
  return row ? { ...row, permissions: normalizePermissions(row.permissions) } : null;
}

export async function getAuthUserById(id: number): Promise<(ManagedUser & { active: boolean }) | null> {
  const result = await pool.query<UserRow>(
    'SELECT id, username, name, role, active, permissions, created_at FROM app_users WHERE id = $1',
    [id],
  );
  const row = result.rows[0];
  return row ? { ...row, permissions: normalizePermissions(row.permissions) } : null;
}

export async function insertUser(input: CreateUserInput, passwordHash: string): Promise<ManagedUser> {
  const result = await pool.query<UserRow>(
    `INSERT INTO app_users (username, name, password_hash, role, permissions)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id, username, name, role, active, permissions, created_at`,
    [input.username, input.name, passwordHash, input.role, JSON.stringify(input.permissions)],
  );
  const row = result.rows[0];
  return { ...row, permissions: normalizePermissions(row.permissions) };
}

export async function updateUser(id: number, input: UpdateUserInput, passwordHash?: string): Promise<ManagedUser | null> {
  const result = await pool.query<UserRow>(
    `UPDATE app_users SET
       name = COALESCE($2, name),
       role = COALESCE($3, role),
       permissions = COALESCE($4::jsonb, permissions),
       active = COALESCE($5, active),
       password_hash = COALESCE($6, password_hash)
     WHERE id = $1
     RETURNING id, username, name, role, active, permissions, created_at`,
    [
      id,
      input.name ?? null,
      input.role ?? null,
      input.permissions === undefined ? null : JSON.stringify(input.permissions),
      input.active ?? null,
      passwordHash ?? null,
    ],
  );
  const row = result.rows[0];
  return row ? { ...row, permissions: normalizePermissions(row.permissions) } : null;
}

export async function countActiveAdmins(): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM app_users WHERE role = 'admin' AND active = TRUE`,
  );
  return result.rows[0].count;
}

function normalizePermissions(value: unknown): AppPage[] {
  if (Array.isArray(value)) return value as AppPage[];
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed as AppPage[] : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function isUserRole(value: unknown): value is UserRole {
  return value === 'salesman' || value === 'manager' || value === 'admin';
}
