import { Readable } from 'stream';
import { buildPreview, PREVIEW_ROWS, splitCsvLine } from '../data-contract-preview.helper';
import { DataContractS3Service } from '../data-contract-s3.service';

describe('data contract preview', () => {
  const metadata = { columns: [{ column_name: 'b' }, { column_name: 'a' }, { column_name: 'missing' }] };

  it('splits quoted values', () => {
    expect(splitCsvLine('1;"x;y";"say ""hi""";')).toEqual(['1', 'x;y', 'say "hi"', '']);
  });

  it('returns only the described columns, in their order', () => {
    const rows = buildPreview(['\uFEFFa;b;hidden', '1;2;3', ';5;6'], metadata);
    expect(rows).toEqual([
      { b: '2', a: '1', missing: 'Not available' },
      { b: '5', a: 'Not available', missing: 'Not available' },
    ]);
  });

  it('limits the rows and copes with an empty file or no columns', () => {
    const lines = ['a;b', ...Array.from({ length: 80 }, () => '1;2')];
    expect(buildPreview(lines, metadata)).toHaveLength(PREVIEW_ROWS);
    expect(buildPreview([], metadata)).toEqual([]);
    expect(buildPreview(['a', '1'], undefined)).toEqual([{}]);
  });

  describe('readLines', () => {
    const service = new DataContractS3Service();
    const open = (stream: Readable) => jest.spyOn(service, 'openFile').mockResolvedValue(stream);

    it('stops early, also when a character is split over two chunks', async () => {
      const bytes = Buffer.from('tiền\r\n1\n2\n');
      let sent = 0;
      const stream = Readable.from(
        (function* () {
          yield bytes.subarray(0, 4);
          yield bytes.subarray(4);
          for (;;) yield Buffer.from(`${sent++}\n`);
        })(),
      );
      open(stream);
      expect(await service.readLines('b', 'k', 2)).toEqual(['tiền', '1']);
      expect(stream.destroyed).toBe(true);
      expect(sent).toBeLessThan(50);
    });

    it('rejects when the download breaks', async () => {
      open(
        new Readable({
          read() {
            this.destroy(new Error('reset'));
          },
        }),
      );
      await expect(service.readLines('b', 'k', 2)).rejects.toThrow('reset');
    });
  });
});
