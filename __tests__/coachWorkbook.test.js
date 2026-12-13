import { Workbook } from 'exceljs';
import { buildDailyWorkbook } from '../utils/coachWorkbook';

test('daily Excel round trip keeps assignments, comments, editable cells and role counts', async () => {
  const day = {
    event: '7',
    date: '2026-12-11',
    tournament: 'Tournament',
    referees: [{ id: '101', name: 'Test One', federation: 'ITA' }],
    games: [
      {
        time: '09:00',
        court: '2',
        gender: 'W',
        number: '1',
        teams: ['BRA', 'CAN'],
        pair: ['101', ''],
        warning: '',
      },
    ],
  };
  const bytes = await buildDailyWorkbook(
    new Workbook(),
    day,
  ).xlsx.writeBuffer();
  const book = new Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet('Matches');
  expect(sheet.getCell('A2').value).toContain('11 Dec 2026');
  expect(sheet.getCell('C3').value).toBe('Division');
  expect(sheet.getCell('G3').note).toContain('First referee');
  expect(book.getWorksheet('Referees').getCell('C4').formula).toContain(
    'Matches!',
  );
  expect(sheet.rowCount).toBe(4);
  expect(sheet.getCell('G4').value).toBe('Test One');
  expect(sheet.getCell('H4').fill.fgColor.argb).toBe('FFFFF2A6');
  expect(sheet.getCell('G3').note).toBeTruthy();
  expect(sheet.getCell('G4').dataValidation.formulae).toEqual(['RefereeList']);
  expect(book.getWorksheet('Referees').getCell('E4').result).toBe(1);
});
