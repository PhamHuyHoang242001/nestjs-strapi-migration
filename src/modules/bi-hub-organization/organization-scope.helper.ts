import type { DataScope } from '@common/authorization/types/data-scope.types';
import { RequestWithInfo } from '@common/types/request-with-info';
import { UserType } from '@modules/databases/user.entity';

const NOTHING: DataScope = { explicit: [], ownedRoots: null };

// `null` = no limit, only for a super admin. A missing scope closes everything instead of opening it.
export const departmentScopeOf = (req: RequestWithInfo): DataScope | null =>
  req.info?.user?.type === UserType.SUPER_ADMIN ? null : (req.info?.dataScope ?? NOTHING);
