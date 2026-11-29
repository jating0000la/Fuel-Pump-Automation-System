import bcrypt from 'bcryptjs';
import type { AppPage, AuthUser, CreateUserInput, ManagedUser, UpdateUserInput } from '@pump/shared';
import * as userModel from '../models/userModel';

const APP_PAGES: AppPage[] = ['payments', 'fuel-rates', 'contractors', 'products', 'expenses', 'iocl', 'reports', 'users'];
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,100}$/;

function validatePermissions(value: unknown): AppPage[] {
  if (!Array.isArray(value) || value.some((page) => !APP_PAGES.includes(page))) {
    throw new Error('Permissions must contain valid page names');
  }
  return [...new Set(value)] as AppPage[];
}

export async function listUsers(): Promise<ManagedUser[]> {
  return userModel.listUsers();
}

export async function createUser(input: CreateUserInput): Promise<ManagedUser> {
  const username = input.username?.trim();
  const name = input.name?.trim();
  if (!username || !USERNAME_PATTERN.test(username)) throw new Error('Username must be 3-100 characters (letters, numbers, dot, underscore or hyphen)');
  if (!name) throw new Error('Name is required');
  if (typeof input.password !== 'string' || input.password.length < 8) throw new Error('Password must be at least 8 characters');
  if (!userModel.isUserRole(input.role)) throw new Error('Select a valid role');
  const permissions = input.role === 'admin'
    ? APP_PAGES
    : input.permissions === undefined
      ? input.role === 'manager'
        ? ['payments', 'fuel-rates', 'contractors', 'products', 'expenses', 'iocl', 'reports'] as AppPage[]
        : ['payments', 'products', 'expenses', 'iocl'] as AppPage[]
      : validatePermissions(input.permissions);

  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    return await userModel.insertUser({ username, name, password: input.password, role: input.role, permissions }, passwordHash);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw new Error('That username is already in use');
    throw error;
  }
}

export async function updateUser(id: number, input: UpdateUserInput, actor: AuthUser): Promise<ManagedUser> {
  if (!Number.isInteger(id) || id < 1) throw new Error('Invalid user id');
  const current = await userModel.getUserById(id);
  if (!current) throw new Error('User not found');
  if (actor.id === id && input.active === false) throw new Error('You cannot deactivate your own account');
  if (current.role === 'admin' && current.active && (input.active === false || input.role && input.role !== 'admin')) {
    if (await userModel.countActiveAdmins() <= 1) throw new Error('At least one active administrator must remain');
  }

  if (input.name !== undefined && !input.name.trim()) throw new Error('Name cannot be empty');
  if (input.role !== undefined && !userModel.isUserRole(input.role)) throw new Error('Select a valid role');
  if (input.password !== undefined && input.password.length < 8) throw new Error('Password must be at least 8 characters');

  const normalized: UpdateUserInput = { ...input };
  if (input.name !== undefined) normalized.name = input.name.trim();
  if (input.permissions !== undefined) {
    normalized.permissions = input.role === 'admin' || (input.role === undefined && current.role === 'admin')
      ? APP_PAGES
      : validatePermissions(input.permissions);
  } else if (input.role === 'admin') {
    normalized.permissions = APP_PAGES;
  }

  const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;
  const updated = await userModel.updateUser(id, normalized, passwordHash);
  if (!updated) throw new Error('User not found');
  return updated;
}

export function getAllowedPages(role: AuthUser['role'], permissions?: AppPage[]): AppPage[] {
  return role === 'admin' ? APP_PAGES : (permissions ?? []);
}

export function isAppPage(value: unknown): value is AppPage {
  return typeof value === 'string' && APP_PAGES.includes(value as AppPage);
}
