import { describe, expect, it } from 'vitest';
import { detectDelimiter, runCli } from '../src/cli';
import type { CliIo } from '../src/cli';
import { VERSION } from '../src/version';
import pkg from '../package.json';

function makeIo(files: Record<string, string> = {}, stdin = '') {
  const out: string[] = [];
  const err: string[] = [];
  const written: Record<string, string> = {};
  const io: CliIo = {
    readFile: (p) => {
      if (!(p in files)) throw new Error(`ENOENT: ${p}`);
      return files[p] as string;
    },
    readStdin: () => stdin,
    writeFile: (p, d) => {
      written[p] = d;
    },
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
  };
  return { io, out: () => out.join(''), err: () => err.join(''), written };
}

const CSV = `name,Mobile,city
Rahim,01712345678,Dhaka
Karim,"+880 1812-345678",Sylhet
Dup,8801712345678,Dhaka
Bad,12345,Khulna
Bangla,০১৯১২৩৪৫৬৭৮,Rajshahi
`;

describe('cli', () => {
  it('version matches package.json', () => {
    expect(VERSION).toBe(pkg.version);
    const t = makeIo();
    expect(runCli(['--version'], t.io)).toBe(0);
    expect(t.out()).toBe(`${pkg.version}\n`);
  });

  it('prints help', () => {
    const t = makeIo();
    expect(runCli(['--help'], t.io)).toBe(0);
    expect(t.out()).toContain('Usage:');
  });

  it('cleans a CSV, auto-detecting the phone column', () => {
    const t = makeIo({ 'in.csv': CSV });
    expect(runCli(['in.csv'], t.io)).toBe(0);
    const lines = t.out().trim().split('\n');
    expect(lines[0]).toBe('name,Mobile,city,phone_clean,phone_valid,phone_category,phone_operator,phone_error');
    expect(lines[1]).toBe('Rahim,01712345678,Dhaka,+8801712345678,true,mobile,grameenphone,');
    expect(lines[2]).toBe('Karim,+880 1812-345678,Sylhet,+8801812345678,true,mobile,robi,');
    expect(lines[3]).toContain('+8801712345678,true');
    expect(lines[4]).toBe('Bad,12345,Khulna,,false,,,too_short');
    expect(lines[5]).toContain('+8801912345678,true,mobile,banglalink');
    expect(lines).toHaveLength(6);
  });

  it('dedupes and drops invalid rows', () => {
    const t = makeIo({ 'in.csv': CSV });
    runCli(['in.csv', '--dedupe', '--only-valid', '-f', 'local', '--summary'], t.io);
    const lines = t.out().trim().split('\n');
    expect(lines).toHaveLength(4); // header + 3 unique valid
    expect(lines[1]).toContain(',01712345678,true');
    expect(t.err()).toBe('total=5 valid=4 invalid=1 duplicates=1 unique=3\n');
  });

  it('selects a column by name or index', () => {
    const csv = 'a,b\n01712345678,01812345678\n';
    const t1 = makeIo({ 'x.csv': csv });
    runCli(['x.csv', '-c', 'b'], t1.io);
    expect(t1.out().split('\n')[1]).toContain('+8801812345678');
    const t2 = makeIo({ 'x.csv': csv });
    runCli(['x.csv', '--column', '0'], t2.io);
    expect(t2.out().split('\n')[1]).toContain('+8801712345678');
  });

  it('reads plain text lines from stdin', () => {
    const t = makeIo({}, '01712345678\n+8801812345678\nnope\n');
    expect(runCli([], t.io)).toBe(0);
    expect(t.out().trim().split('\n')).toEqual([
      'input,phone_clean,phone_valid,phone_category,phone_operator,phone_error',
      '01712345678,+8801712345678,true,mobile,grameenphone,',
      '+8801812345678,+8801812345678,true,mobile,robi,',
      'nope,,false,,,invalid_characters',
    ]);
  });

  it('supports --no-header', () => {
    const t = makeIo({ 'n.csv': '01712345678,x\n' });
    runCli(['n.csv', '--no-header'], t.io);
    expect(t.out().trim().split('\n')).toEqual(['01712345678,x,+8801712345678,true,mobile,grameenphone,']);
  });

  it('masks output', () => {
    const t = makeIo({ 'in.csv': 'phone\n01712345678\n' });
    runCli(['in.csv', '--mask', '-f', 'local'], t.io);
    expect(t.out().trim().split('\n')[1]).toBe('017******78,017******78,true,mobile,grameenphone,');
  });

  it('writes to a file with --output', () => {
    const t = makeIo({ 'in.csv': CSV });
    expect(runCli(['in.csv', '-o', 'out.csv'], t.io)).toBe(0);
    expect(t.out()).toBe('');
    expect(t.written['out.csv']).toContain('phone_clean');
  });

  it('accepts other categories with --allow', () => {
    const t = makeIo({}, '0222334455\n999\n');
    runCli(['--allow', 'landline,shortcode'], t.io);
    expect(t.out()).toContain('0222334455,+880222334455,true,landline');
    expect(t.out()).toContain('999,999,true,shortcode');
  });

  it.each([
    [['--bogus']],
    [['--format', 'weird']],
    [['--allow', 'cats']],
    [['a.csv', 'b.csv']],
    [['--column']],
  ])('usage error for %j', (argv) => {
    const t = makeIo({ 'a.csv': 'phone\n1\n', 'b.csv': 'phone\n1\n' });
    expect(runCli(argv, t.io)).toBe(2);
    expect(t.err()).toContain('bd-phone:');
  });

  it('reports missing files and columns', () => {
    const t = makeIo();
    expect(runCli(['missing.csv'], t.io)).toBe(2);
    const t2 = makeIo({ 'c.csv': 'phone\n01712345678\n' });
    expect(runCli(['c.csv', '-c', 'nope'], t2.io)).toBe(2);
    expect(runCli(['c.csv', '-c', '9'], makeIo({ 'c.csv': 'phone\n1\n' }).io)).toBe(2);
  });

  it('--json outputs objects with typed phone fields', () => {
    const t = makeIo({ 'in.csv': CSV });
    expect(runCli(['--json', '--only-valid', '--dedupe', 'in.csv'], t.io)).toBe(0);
    const rows = JSON.parse(t.out()) as Record<string, unknown>[];
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      name: 'Rahim',
      phone_clean: '+8801712345678',
      phone_valid: true,
      phone_category: 'mobile',
      phone_error: null,
    });
  });

  it('--json keeps invalid rows with null clean value and error code', () => {
    const t = makeIo({}, '12345\n');
    expect(runCli(['--json'], t.io)).toBe(0);
    const rows = JSON.parse(t.out()) as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ input: '12345', phone_clean: null, phone_valid: false });
    expect(typeof rows[0]?.phone_error).toBe('string');
  });

  describe('--extract', () => {
    const TEXT = `Chat export
Rahim: call me on 01712-345678 after 5
Karim: office +880 1812 345678, order 20240117
Rahim: again 01712345678 or ০১৯১২৩৪৫৬৭৮
`;

    it('lists every number with its line and column', () => {
      const t = makeIo({ 'chat.txt': TEXT });
      expect(runCli(['--extract', 'chat.txt'], t.io)).toBe(0);
      expect(t.out().trim().split('\n')).toEqual([
        'line,column,match,phone_clean,phone_category,phone_operator',
        '2,19,01712-345678,+8801712345678,mobile,grameenphone',
        '3,15,+880 1812 345678,+8801812345678,mobile,robi',
        '4,14,01712345678,+8801712345678,mobile,grameenphone',
        '4,29,০১৯১২৩৪৫৬৭৮,+8801912345678,mobile,banglalink',
      ]);
    });

    it('supports --dedupe, --format and --summary from stdin', () => {
      const t = makeIo({}, TEXT);
      expect(runCli(['--extract', '--dedupe', '-f', 'local', '--summary'], t.io)).toBe(0);
      expect(t.out().trim().split('\n').slice(1)).toEqual([
        '2,19,01712-345678,01712345678,mobile,grameenphone',
        '3,15,+880 1812 345678,01812345678,mobile,robi',
        '4,29,০১৯১২৩৪৫৬৭৮,01912345678,mobile,banglalink',
      ]);
      expect(t.err()).toBe('found=4 unique=3 duplicates=1\n');
    });

    it('outputs JSON with numeric positions', () => {
      const t = makeIo({ 'chat.txt': TEXT });
      expect(runCli(['--extract', '--json', '--dedupe', 'chat.txt'], t.io)).toBe(0);
      const data = JSON.parse(t.out());
      expect(data).toHaveLength(3);
      expect(data[0]).toEqual({
        line: 2,
        column: 19,
        match: '01712-345678',
        phone_clean: '+8801712345678',
        phone_category: 'mobile',
        phone_operator: 'grameenphone',
      });
    });

    it('masks both the match and the clean value', () => {
      const t = makeIo({}, 'call 01712-345678');
      expect(runCli(['--extract', '--mask', '-f', 'local'], t.io)).toBe(0);
      expect(t.out().trim().split('\n')[1]).toBe('1,6,017******78,017******78,mobile,grameenphone');
    });

    it('honours --allow and writes to --output', () => {
      const t = makeIo({}, 'Dial 999 or 02-22334455');
      expect(runCli(['--extract', '--allow', 'landline,shortcode', '-o', 'out.csv'], t.io)).toBe(0);
      expect(t.out()).toBe('');
      expect((t.written['out.csv'] as string).trim().split('\n').slice(1)).toEqual([
        '1,6,999,999,shortcode,',
        '1,13,02-22334455,+880222334455,landline,',
      ]);
    });

    it('prints only the header when nothing is found', () => {
      const t = makeIo({}, 'no numbers, just 12345');
      expect(runCli(['--extract', '--summary'], t.io)).toBe(0);
      expect(t.out().trim()).toBe('line,column,match,phone_clean,phone_category,phone_operator');
      expect(t.err()).toBe('found=0 unique=0 duplicates=0\n');
    });

    it('rejects --column', () => {
      const t = makeIo({}, 'x');
      expect(runCli(['--extract', '-c', 'phone'], t.io)).toBe(2);
      expect(t.err()).toContain('--column cannot be used with --extract');
    });
  });
  describe('delimiters', () => {
    const SEMI = 'name;Mobile;city\nRahim;01712345678;Dhaka\nKarim;"+880 1812-345678";Sylhet\nBad;12345;Khulna\n';

    it('detects the separator from the first line', () => {
      expect(detectDelimiter('a,b,c')).toBe(',');
      expect(detectDelimiter('a;b;c')).toBe(';');
      expect(detectDelimiter('a\tb\tc')).toBe('\t');
      expect(detectDelimiter('"Rahim, Dhaka";01712345678;x')).toBe(';');
      expect(detectDelimiter('01712345678')).toBeUndefined();
      expect(detectDelimiter('+880 1712-345678')).toBeUndefined();
    });

    it('auto-detects semicolon separated files and keeps the separator in the output', () => {
      const t = makeIo({ 'in.csv': SEMI });
      expect(runCli(['in.csv'], t.io)).toBe(0);
      const lines = t.out().trim().split('\n');
      expect(lines[0]).toBe('name;Mobile;city;phone_clean;phone_valid;phone_category;phone_operator;phone_error');
      expect(lines[1]).toBe('Rahim;01712345678;Dhaka;+8801712345678;true;mobile;grameenphone;');
      expect(lines[2]).toBe('Karim;+880 1812-345678;Sylhet;+8801812345678;true;mobile;robi;');
      expect(lines[3]).toBe('Bad;12345;Khulna;;false;;;too_short');
    });

    it('auto-detects semicolon separated stdin', () => {
      const t = makeIo({}, SEMI);
      expect(runCli(['-f', 'local'], t.io)).toBe(0);
      expect(t.out().split('\n')[1]).toBe('Rahim;01712345678;Dhaka;01712345678;true;mobile;grameenphone;');
    });

    it('auto-detects tab separated files', () => {
      const t = makeIo({ 'in.tsv': 'name\tphone\nRahim\t01712345678\n' });
      expect(runCli(['in.tsv'], t.io)).toBe(0);
      expect(t.out().split('\n')[1]).toBe('Rahim\t01712345678\t+8801712345678\ttrue\tmobile\tgrameenphone\t');
    });

    it('uses the tab separator for .tsv files even with a single column', () => {
      const t = makeIo({ 'in.tsv': 'phone\n01712345678\n' });
      expect(runCli(['in.tsv'], t.io)).toBe(0);
      expect(t.out().split('\n')[0]).toBe('phone\tphone_clean\tphone_valid\tphone_category\tphone_operator\tphone_error');
    });

    it('accepts an explicit --delimiter by name or character', () => {
      const pipe = makeIo({}, 'name|phone\nRahim|01712345678\n');
      expect(runCli(['-d', 'pipe'], pipe.io)).toBe(0);
      expect(pipe.out().split('\n')[1]).toBe('Rahim|01712345678|+8801712345678|true|mobile|grameenphone|');

      const semi = makeIo({}, 'name;phone,extra\nRahim;01712345678,x\n');
      expect(runCli(['--delimiter', ';', '-c', 'phone,extra'], semi.io)).toBe(0);
      expect(semi.out().split('\n')[1]).toBe('Rahim;01712345678,x;;false;;;invalid_characters');

      const tab = makeIo({}, 'phone\n01712345678\n');
      expect(runCli(['-d', 'tab', '-c', 'phone'], tab.io)).toBe(0);
      expect(tab.out().split('\n')[1]).toBe('01712345678\t+8801712345678\ttrue\tmobile\tgrameenphone\t');
    });

    it('quotes fields that contain the chosen separator', () => {
      const t = makeIo({}, 'name;phone\n"Rahim; Dhaka";01712345678\n');
      expect(runCli([], t.io)).toBe(0);
      expect(t.out().split('\n')[1]).toBe('"Rahim; Dhaka";01712345678;+8801712345678;true;mobile;grameenphone;');
    });

    it('uses the delimiter for --extract output', () => {
      const t = makeIo({}, 'call 01712345678');
      expect(runCli(['--extract', '-d', ';'], t.io)).toBe(0);
      expect(t.out().split('\n')[0]).toBe('line;column;match;phone_clean;phone_category;phone_operator');
    });

    it('rejects invalid delimiters', () => {
      for (const bad of ['ab', '"', '']) {
        const t = makeIo({}, '01712345678');
        expect(runCli(['-d', bad], t.io)).toBe(2);
        expect(t.err()).toContain('invalid delimiter');
      }
    });

    it('keeps one-number-per-line text as plain text', () => {
      const t = makeIo({}, '01712345678\n+880 1812-345678\n');
      expect(runCli([], t.io)).toBe(0);
      expect(t.out().split('\n')[0]).toBe('input,phone_clean,phone_valid,phone_category,phone_operator,phone_error');
    });
  });
});
