import { DataScope } from '@common/authorization/types/data-scope.types';
import { RequestWithInfo } from '@common/types/request-with-info';
import { UserType } from '@modules/databases/user.entity';

export const callerId = (req: RequestWithInfo): number => Number(req.info?.user?.id);

// Data scope for applyDataScope(): null = every record. Only a super admin gets null; the interceptor lists
// just the records named in data_access rules, and a missing scope must mean "nothing", not "everything".
export function scopeOf(req: RequestWithInfo): DataScope | null {
  if (req.info?.user?.type === UserType.SUPER_ADMIN) return null;
  return req.info?.dataScope ?? { explicit: [], ownedRoots: null };
}
