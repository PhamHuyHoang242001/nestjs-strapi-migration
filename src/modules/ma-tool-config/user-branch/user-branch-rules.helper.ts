import { UserRef } from '../common/ma-tool-people.helper';

export interface BranchRef {
  id: number;
  branch_sbv_code: string;
  branch_name: string;
}

export interface UserBranchRow extends BranchRef {
  user_id: number;
  is_primary: boolean;
}

// A user may reach other branches only when the primary branch is the whole-bank one
export function mayUseCrossBranches(primary: BranchRef, crossIds: number[], wholeBankCode: string): boolean {
  if (crossIds.length === 1 && crossIds[0] === primary.id) return true;
  return !!wholeBankCode && primary.branch_sbv_code === wholeBankCode;
}

const toBranch = ({ id, branch_sbv_code, branch_name }: BranchRef): BranchRef => ({ id, branch_sbv_code, branch_name });

// The branches of one user as stored in the change history. Assigning stores the primary branch as an object and
// editing stores it as a list; the history screen already reads both, so both are kept.
export function snapshotOf(user: UserRef, rows: UserBranchRow[], mode: 'assign' | 'edit') {
  const own = rows.filter((row) => row.user_id === user.id);
  const primary = own.filter((row) => row.is_primary).map(toBranch);
  return {
    user,
    primaryBranch: mode === 'edit' ? primary : (primary[0] ?? null),
    crossBranch: own.filter((row) => !row.is_primary).map(toBranch),
  };
}

export const changeLogOf = (oldData: object, newData: object) => ({
  change_description: Object.keys(oldData),
  new_data: newData,
  old_data: oldData,
});

export const toBranchInfo = (row: BranchRef) => ({
  id: row.id,
  branchCode: row.branch_sbv_code,
  branchName: row.branch_name,
});

export function groupBranches(rows: UserBranchRow[], userId: number) {
  const own = rows.filter((row) => row.user_id === userId);
  const primary = own.find((row) => row.is_primary);
  return {
    primaryBranch: primary ? toBranchInfo(primary) : null,
    crossBranches: own.filter((row) => !row.is_primary).map(toBranchInfo),
  };
}
