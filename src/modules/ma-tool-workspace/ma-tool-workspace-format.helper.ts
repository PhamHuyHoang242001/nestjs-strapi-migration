import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolWorkspace } from '@modules/databases/ma-tool-workspace.entity';
import { MaToolS3 } from '@modules/databases/ma-tool-s3.entity';
import { People, PersonRef } from './ma-tool-people.service';

export const toUserRef = (user?: PersonRef | null) => (user ? { id: user.id, email: user.email } : null);
export const toUserRefs = (users: PersonRef[] = []) => users.map((user) => toUserRef(user));

export const formatS3 = (s3?: MaToolS3 | null) =>
  s3 ? { id: s3.id, bucket_name: s3.bucket_name, region: s3.aws_region, endpoint: s3.endpoint_url } : null;

export interface WorkspaceExtras {
  people?: People<'workspace'>;
  createdBy?: PersonRef | null;
  updatedBy?: PersonRef | null;
  templates?: MaToolTemplate[];
  sharingTemplates?: MaToolTemplate[];
}

const toNamed = ({ id, name }: { id: number; name: string }) => ({ id, name });

// Column names of the table become the field names the web app already reads
export function formatWorkspace(workspace: MaToolWorkspace, extras: WorkspaceExtras) {
  return {
    id: workspace.id,
    name: workspace.name,
    fullname: workspace.fullname,
    description: workspace.description,
    s3: formatS3(workspace.s3),
    image_url: workspace.image_url,
    templates: extras.templates?.map((template) => ({
      ...toNamed(template),
      ...(template.exploit_workspaces ? { exploit_workspaces: template.exploit_workspaces.map(toNamed) } : {}),
    })),
    sharing_templates: extras.sharingTemplates?.map(toNamed),
    admins: toUserRefs(extras.people?.admins),
    isBookMark: (workspace.workspace_bookmarks?.length ?? 0) > 0,
    status: workspace.status,
    allowed_users: toUserRefs(extras.people?.allowed_users),
    storage_type: workspace.storage_type,
    createdBy: toUserRef(extras.createdBy),
    updatedBy: toUserRef(extras.updatedBy),
    approvers: toUserRefs(extras.people?.approvers),
    createdAt: workspace.created_at,
    updatedAt: workspace.updated_at,
  };
}

// Values one history row can hold, under the names the history screen reads
export function toWorkspaceSnapshot(workspace: MaToolWorkspace, people: People<'workspace'>) {
  return {
    name: workspace.name,
    fullname: workspace.fullname,
    description: workspace.description,
    image_url: workspace.image_url,
    storage_type: workspace.storage_type,
    s3: workspace.s3 ? { id: workspace.s3.id, bucket_name: workspace.s3.bucket_name } : null,
    workspace_status: workspace.status,
    admin_workspaces: toUserRefs(people.admins),
    allowed_users: toUserRefs(people.allowed_users),
    approvers: toUserRefs(people.approvers),
  };
}

export type WorkspaceSnapshot = ReturnType<typeof toWorkspaceSnapshot>;

// Without `before` the row records a creation; otherwise only the fields the request sent
export function buildWorkspaceChangeLog(
  after: WorkspaceSnapshot,
  before?: WorkspaceSnapshot,
  fields: Array<keyof WorkspaceSnapshot> = [],
) {
  if (!before) return { change_description: [], new_data: after, old_data: null };
  const pick = (snapshot: WorkspaceSnapshot) => Object.fromEntries(fields.map((field) => [field, snapshot[field]]));
  return { change_description: fields, new_data: pick(after), old_data: pick(before) };
}
