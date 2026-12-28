import { buildDocumentEvent, buildNotificationEvent, toJobSheet, toStorageJob } from './ma-tool-document-event.helper';

const user = { id: 1, email: 'an.nguyen@test.local' };
const s3 = { id: 4, bucket_name: 'b', endpoint_url: 'e', role_arn: 'r', aws_region: 'x', description: 'd', prefix: 'p' };
const document = (workspace: object, shared: object[] = [], template: object = {}) =>
  ({
    id: 3,
    s3_destination_path: 'final',
    s3_portal_destination_path: 'original',
    converted_s3_destination_path: 'converted',
    template: { id: 2, name: 'T', is_convert: false, workspace, exploit_workspaces: shared, ...template },
  }) as any;

describe('toStorageJob', () => {
  it('sends the file to the owner and to every shared workspace', () => {
    const job = toStorageJob(document({ storage_type: 's3', s3 }, [{ storage_type: 's3', s3 }, { storage_type: 'sftp' }, {}]));
    expect(job.storage_client).toEqual(['s3', 'sftp']);
    expect(job.listS3).toHaveLength(2);
    expect(job.listS3[0]).toEqual({
      id: 4,
      bucket_name: 'b',
      endpoint: 'e',
      role_arn: 'r',
      region: 'x',
      description: 'd',
      prefix: 'p',
    });
    expect(job.s3_portal_destination_path).toBe('original');
  });

  it('sends the CSV copy for a template that converts', () => {
    expect(toStorageJob(document({ storage_type: 'sftp' }, [], { is_convert: true }))).toMatchObject({
      s3_portal_destination_path: 'converted',
      storage_client: ['sftp'],
      listS3: [],
    });
  });
});

it('merges the rules of a column', () => {
  const column = { id: 1, name: 'c', validation_rules: [{ rule_value: { min: 1 } }, { rule_value: null }, { rule_value: { max: 5 } }] };
  expect(toJobSheet({ id: 1, sheet_columns: [column, { id: 2 }] } as any).columns.map((c) => c.validation_rules)).toEqual([
    { min: 1, max: 5 },
    {},
  ]);
});

it('builds worker and notification events', () => {
  expect(buildDocumentEvent('e', user, { a: 1 }, 9).transform()).toMatchObject({
    id: '9',
    key: '9',
    topic: 'data_validator',
    di_obj: { id: '9', type: 'ma_tool_document', data: { a: 1 } },
  });
  const notice = { documentId: 9, documentName: 'n', approvers: [], listUser: [user] };
  const event: any = buildNotificationEvent('e', user, [notice], 'why').transform();
  expect(event).toMatchObject({ topic: 'notification', subject: { id: '1', name: 'an.nguyen' } });
  expect(event.pr_obj.data).toEqual([{ user, reason: 'why', ...notice }]);
  expect(event.di_obj.data[0].date).toMatch(/^\d\d:\d\d \d\d\/\d\d\/\d{4}$/);
});
