import { BIHubDiagnosticReport } from '../databases/bi-diagnostic-report.entity';
import { BIHubDiagnosticHistoryReport } from '../databases/bi-diagnostic-history-report.entity';
import { BiHubDiagnosticReportWriteService } from './bi-hub-diagnostic-report-write.service';

// A new report starts at version 0; only a file change bumps the version.
describe('diagnostic report version', () => {
  const USER_ID = 1;
  const file = { fileUrl: '/uploads/new.pdf', name: 'new.pdf', type: 'pdf' };

  // In-memory report row: update() applies plain values and evaluates the SQL increment.
  const setup = (version: number) => {
    const row: any = { id: 7, name: 'old', code: 'BICC_X_7', version, labels: [], bi_hub_diagnostic_files: [] };
    const histories: any[] = [];
    const manager: any = {
      create: jest.fn((entity: any, data: any) => ({ __entity: entity, ...data })),
      save: jest.fn(async (data: any) => {
        if (data.__entity === BIHubDiagnosticHistoryReport) histories.push(data);
        if (data.__entity === BIHubDiagnosticReport) Object.assign(row, data, { id: 7 });
        return Object.assign(data, { id: 7 });
      }),
      findOne: jest.fn(async (entity: any) => (entity === BIHubDiagnosticReport ? { ...row } : { code: 'X' })),
      update: jest.fn(async (entity: any, _where: any, data: any) => {
        if (entity !== BIHubDiagnosticReport) return;
        const next = typeof data.version === 'function' ? { version: (row.version || 0) + 1 } : {};
        Object.assign(row, data, next);
      }),
    };
    const service = new BiHubDiagnosticReportWriteService(
      { reportRepo: { findOne: jest.fn(async () => ({ ...row })) } } as any,
      { transaction: (run: any) => run(manager) } as any,
      { grantCreatorAccess: jest.fn().mockResolvedValue(false) } as any,
      {} as any,
      {} as any,
    );
    return { service, row, histories };
  };

  it.each([
    ['with a file', file],
    ['without a file', undefined],
  ])('create %s stays at version 0', async (_label, newFile) => {
    const { service, row, histories } = setup(0);
    await service.create({ name: 'r', biccDepartment: 1, file: newFile } as any, USER_ID, true);
    expect(row.version).toBe(0);
    expect(histories.map((h) => h.version)).toEqual([0]);
  });

  it('editing other fields writes history but keeps the version', async () => {
    const { service, row, histories } = setup(2);
    await service.update(7, { name: 'new' } as any, USER_ID, null);
    expect(row.version).toBe(2);
    expect(histories.map((h) => h.version)).toEqual([2]);
  });

  it('editing the file bumps the version by one', async () => {
    const { service, row, histories } = setup(0);
    await service.update(7, { name: 'new', file } as any, USER_ID, null);
    expect(row.version).toBe(1);
    expect(histories.map((h) => h.version)).toEqual([1]);
  });
});
