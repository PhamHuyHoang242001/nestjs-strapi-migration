import { adhocProgress, assertCreateRules, resolveFile } from './descriptive-report-rules.helper';
import { CreateDescriptiveReportDto } from './dto';

describe('descriptive report rules', () => {
  const regular = { reportType: 'regular', frequency: 'monthly', regularType: 'manual', sendingDate: '2026-01-01' };
  const check = (dto: object) => () => assertCreateRules(dto as CreateDescriptiveReportDto);

  it('asks a manual regular report for its ending date', () => {
    expect(check(regular)).toThrow('endingDate');
    expect(check({ ...regular, endingDate: '2026-02-01' })).not.toThrow();
    expect(check({ ...regular, regularType: 'auto' })).not.toThrow();
  });

  it('accepts only http links, on an allowed prefix when prefixes are set', () => {
    const link = (fileUrl: string) => ({ fileUrl, type: 'power_bi', name: 'r' });
    expect(() => resolveFile(link('javascript:alert(1)'), [])).toThrow('Invalid report link');
    expect(resolveFile(link('https://any.test/r'), [])?.file_url).toBe('https://any.test/r');
    expect(() => resolveFile(link('https://other.test/r'), ['https://bi.test/'])).toThrow('allowed host');
    expect(resolveFile(link('https://bi.test/r'), ['https://bi.test/'])?.type).toBe('power_bi');
  });

  it('reads an empty url as removing the file, and names a file after its url', () => {
    expect(resolveFile({ fileUrl: null } as never)).toBeNull();
    expect(resolveFile({ fileUrl: '/uploads/a.xlsx', type: '.XLSX' } as never)).toEqual({
      file_url: '/uploads/a.xlsx',
      file_name: 'a.xlsx',
      type: '.xlsx',
    });
  });

  it('lets a file complete the report, otherwise the due date decides', () => {
    const now = new Date('2026-06-01');
    expect(adhocProgress(true, '2026-01-01', now)).toBe('completed');
    expect(adhocProgress(false, '2026-01-01', now)).toBe('overdue');
    expect(adhocProgress(false, '2026-12-01', now)).toBe('inprogress');
    expect(adhocProgress(false, null, now)).toBe('inprogress');
  });
});
