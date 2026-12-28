import { formatDocument } from './ma-tool-document-format.helper';

const document = (extra: object = {}) =>
  ({
    id: 1,
    document_name: 'a.xlsx',
    notes: 'note',
    uploaded_by_id: 5,
    approved_by_id: 6,
    portal_file_url: '/uploads/x/a_1.xlsx',
    s3_destination_path: 'portal/ma/append/T/a.b__1_2026.xlsx',
    s3_upload_success: [{ description: 'Finance', id: 3 }],
    validate_mode: 'excel',
    validation_status: 'sucessfully',
    convert_status: 'processing',
    template: { workspace: { id: 9, name: 'W', fullname: 'WW', status: 'active' } },
    ...extra,
  }) as any;
const extras = (logs: any[] = []) => ({
  users: new Map([[5, { id: 5, email: 'u@test.local' }]]),
  sheetLogs: [{ sheet_name: 'S', logs, total_row: 2, total_column: 3 }],
  template: { id: 7, name: 'T' },
});

describe('formatDocument', () => {
  it('uses the field names the client knows', () => {
    const result = formatDocument(document(), extras());
    expect(result).toMatchObject({
      id: 1,
      name: 'a.xlsx',
      description: 'note',
      template: { id: 7, name: 'T', workspace: { id: 9, name: 'W', fullname: 'WW' } },
      document_created_by: { id: 5, email: 'u@test.local' },
      approved_by: null,
      portal_file_name: 'a_1.xlsx',
      portal_file_rename: 'a.b__1_2026',
      s3_upload_success: ['Finance'],
      s3_upload_failed: [],
      is_exist_validation_log: false,
    });
    expect(result).not.toHaveProperty('s3_portal_destination_path');
  });

  it('shows the convert status of an Excel file until it has errors', () => {
    expect(formatDocument(document(), extras()).validation_status).toBe('processing');
    expect(formatDocument(document(), extras(['row 1'])).validation_status).toBe('sucessfully');
    expect(formatDocument(document({ validate_mode: 'csv' }), extras()).validation_status).toBe('sucessfully');
  });
});
