export const storageLimits = Object.freeze({ pages: 2000, title: 160, revisions: 20000, backups: 24, profiles: 24, bytes: 64 * 1024 * 1024 });
export const workspaceErrors = {
  DENIED: 'Operation unavailable.',
  STALE: 'This page or profile changed. Reload before saving again.',
  CYCLE: 'A page cannot be moved inside itself or one of its children.',
  CHILDREN: 'Move or archive the child pages first.',
  LIMIT: 'This synthetic workspace has reached its storage limit.',
  CORRUPT: 'Backup failed its integrity check. Your current profile is unchanged.',
  BUSY: 'Recovery is in progress. Try again when it finishes.',
  UNAVAILABLE: 'Could not complete the operation. Reload pages to check the saved state.',
} as const;
export type WorkspaceError = keyof typeof workspaceErrors;
export class WorkspaceFault extends Error {
  constructor(readonly code: WorkspaceError) { super(workspaceErrors[code]); }
}

