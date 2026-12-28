import { DocumentStatus } from './ma-tool-document.constants';
import { assertBackDateRules, canChangeStatus, hasValidationErrors, verbForStatus } from './ma-tool-document-rules.helper';

const { DRAFT, SUBMIT, APPROVAL, REJECTED } = DocumentStatus;
const doc = (document_status: string, validation_status = 'sucessfully', logs: any[] = null) => ({
  document_status,
  validation_status,
  logs,
});

describe('canChangeStatus', () => {
  it('submits only a draft that passed validation', () => {
    expect(canChangeStatus(doc(DRAFT), [{ logs: [] }], SUBMIT)).toBe(true);
    expect(canChangeStatus(doc(DRAFT, 'successfully'), [], SUBMIT)).toBe(true);
    expect(canChangeStatus(doc(DRAFT, 'processing'), [], SUBMIT)).toBe(false);
    expect(canChangeStatus(doc(DRAFT, 'sucessfully', ['bad file']), [], SUBMIT)).toBe(false);
    expect(canChangeStatus(doc(DRAFT), [{ logs: [] }, { logs: ['row 1'] }], SUBMIT)).toBe(false);
    expect(canChangeStatus(doc(REJECTED), [], SUBMIT)).toBe(false);
  });

  it.each([APPROVAL, REJECTED])('moves only a submitted document to %s', (status) => {
    expect(canChangeStatus(doc(SUBMIT), [], status)).toBe(true);
    for (const from of [DRAFT, APPROVAL, REJECTED]) expect(canChangeStatus(doc(from), [], status)).toBe(false);
  });
});

it('asks uploaders to submit and approvers to decide', () => {
  expect([SUBMIT, APPROVAL, REJECTED].map(verbForStatus)).toEqual([
    'du_document_upload',
    'du_document_approve',
    'du_document_approve',
  ]);
});

it('treats missing logs as no errors', () => {
  expect(hasValidationErrors(null, [{ logs: null }])).toBe(false);
});

describe('assertBackDateRules', () => {
  const now = new Date(2026, 0, 10, 12);
  const check = (extra: object) => () => assertBackDateRules(extra as any, now);

  it('accepts no back date and a complete one', () => {
    expect(check({})).not.toThrow();
    expect(check({ backDateMode: true, backDateType: 'REUPDATE', backDateTime: '2026-01-09' })).not.toThrow();
  });

  it('rejects today, the future and an incomplete back date', () => {
    expect(check({ backDateTime: '2026-01-10' })).toThrow('before today');
    expect(check({ backDateTime: '2026-02-01' })).toThrow('before today');
    expect(check({ backDateMode: true, backDateType: 'REUPDATE' })).toThrow('needs');
  });
});
