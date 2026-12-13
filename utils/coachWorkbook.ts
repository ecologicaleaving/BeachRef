import { assignmentDate } from './assignmentDate';
import type { Workbook, Worksheet } from 'exceljs';

export type DailyExport = {
  event: string;
  date: string;
  tournament: string;
  referees: { id: string; name: string; federation: string }[];
  games: {
    time: string;
    court: string;
    gender: string;
    number: string;
    teams: string[];
    pair: [string, string];
    warning: string;
  }[];
};

export function buildDailyWorkbook(book: Workbook, day: DailyExport) {
  book.creator = 'BeachRef';
  book.calcProperties.fullCalcOnLoad = true;
  function sheet(
    name: string,
    title: string,
    widths: number[],
    headers: string[],
    notes: string[],
  ) {
    const ws = book.addWorksheet(name, {
      views: [{ state: 'frozen', ySplit: 3, xSplit: 2, zoomScale: 90 }],
      pageSetup: {
        orientation: 'landscape',
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: '1:3',
      },
    });
    widths.forEach((width, i) => {
      ws.getColumn(i + 1).width = width;
    });
    [
      title,
      day.tournament +
        '   •   ' +
        assignmentDate(day.date) +
        '   •   Private BeachRef draft',
    ].forEach((v, i) => {
      ws.mergeCells(i + 1, 1, i + 1, widths.length);
      const cell = ws.getCell(i + 1, 1);
      cell.value = v;
      paint(cell, i ? 'FF006B67' : 'FF102F48', true, true);
      ws.getRow(i + 1).height = i ? 22 : 29;
      cell.font = { ...cell.font, size: i ? 11 : 15 };
    });
    const heading = ws.addRow(headers);
    heading.height = 26;
    heading.eachCell((cell, col) => {
      paint(cell, 'FFDEEBF3', true);
      cell.note = notes[col - 1] || '';
    });
    return ws;
  }
  function paint(
    cell: ReturnType<Worksheet['getCell']>,
    argb: string,
    bold = false,
    light = false,
  ) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold,
      color: { argb: light ? 'FFFFFFFF' : 'FF16344A' },
    };
    cell.alignment = { wrapText: true, vertical: 'middle', indent: 1 };
  }
  const ws = sheet(
    'Matches',
    'Referee assignments · Local time',
    [12, 12, 15, 14, 32, 32, 35, 35, 32],
    [
      'Time',
      'Court',
      'Division',
      'Match',
      'Team A',
      'Team B',
      'R1',
      'R2',
      'Warnings',
    ],
    [
      'Scheduled start time in local tournament time',
      'Court number',
      'M for men, W for women',
      'Match number in the tournament',
      'Team A federation and players',
      'Team B federation and players',
      'First referee. Select a name from the list.',
      'Second referee. Select a name from the list.',
      'Warnings reflect the assignments at export time. Excel does not refresh them.',
    ],
  );
  const totals = sheet(
    'Referees',
    'Daily referee workload',
    [38, 20, 15, 15, 15],
    ['Referee', 'Federation', 'R1', 'R2', 'Total'],
    [
      'Name shown in the match assignment lists',
      'Federation code',
      'Matches as first referee',
      'Matches as second referee',
      'Total assignments for the day',
    ],
  );
  const names = new Map(day.referees.map((r) => [r.id, r.name]));
  const display = (id: string) =>
    id ? names.get(id) || 'Not on roster ' + id : '';
  book.definedNames.add(
    'Referees!$A$4:$A$' + (3 + day.referees.length),
    'RefereeList',
  );
  day.games.forEach((g, i) => {
    const row = ws.addRow([
      g.time,
      g.court,
      g.gender,
      g.number,
      g.teams[0],
      g.teams[1],
      ...g.pair.map(display),
      g.warning,
    ]);
    row.height = 40;
    row.eachCell((cell, c) => {
      const edit = c === 7 || c === 8;
      paint(cell, edit ? 'FFFFF2A6' : i % 2 ? 'FFF1F6FA' : 'FFFFFFFF', c === 1);
      if (edit)
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['RefereeList'],
          showErrorMessage: true,
          error: 'Select a referee from the tournament roster.',
        };
    });
  });
  ws.autoFilter = 'A3:I' + (3 + day.games.length);
  day.referees.forEach((r, i) => {
    const n = i + 4;
    const count = (col: string, index: number) => ({
      formula:
        'COUNTIF(Matches!$' +
        col +
        '$4:$' +
        col +
        '$' +
        (3 + day.games.length) +
        ',A' +
        n +
        ')',
      result: day.games.filter((g) => g.pair[index] === r.id).length,
    });
    const a = count('G', 0),
      b = count('H', 1);
    const row = totals.addRow([
      r.name,
      r.federation,
      a,
      b,
      { formula: 'SUM(C' + n + ':D' + n + ')', result: a.result + b.result },
    ]);
    row.height = 28;
    row.eachCell((c, k) => paint(c, i % 2 ? 'FFF1F6FA' : 'FFFFFFFF', k === 5));
  });
  return book;
}

export async function downloadDay(day: DailyExport) {
  // Load only the prebuilt browser version, on explicit export.
  const Excel: typeof import('exceljs') = require('exceljs/dist/exceljs.min.js');
  const book = buildDailyWorkbook(new Excel.Workbook(), day);
  const bytes = new Uint8Array(await book.xlsx.writeBuffer());
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download =
    'BeachRef_' + day.event + '_' + day.date.replace(/ /g, '_') + '_v0.1.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
