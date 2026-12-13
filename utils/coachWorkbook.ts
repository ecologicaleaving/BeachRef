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
        day.date.split('-').reverse().join('/') +
        '   •   Bozza privata BeachRef',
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
    'Gare',
    'Designazioni arbitri · Orari locali',
    [11, 11, 10, 12, 32, 32, 35, 35, 32],
    [
      'Ora',
      'Campo',
      'Cat.',
      'Gara',
      'Squadra A',
      'Squadra B',
      'R1',
      'R2',
      'Avvisi',
    ],
    [
      'Ora locale prevista',
      'Numero del campo',
      'M maschile, F femminile',
      'Numero gara nel torneo',
      'Federazione e coppia A',
      'Federazione e coppia B',
      'Primo arbitro. Scegli un nome dal menu.',
      'Secondo arbitro. Scegli un nome dal menu.',
      'Controlli al momento dello scaricamento. Non si aggiornano in Excel.',
    ],
  );
  const totals = sheet(
    'Arbitri',
    'Carichi arbitrali della giornata',
    [38, 15, 15, 15, 15],
    ['Arbitro', 'Federazione', 'R1', 'R2', 'Totale'],
    [
      'Nominativo usato nei menu delle gare',
      'Codice federazione',
      'Gare da primo arbitro',
      'Gare da secondo arbitro',
      'Totale incarichi del giorno',
    ],
  );
  const names = new Map(day.referees.map((r) => [r.id, r.name]));
  const display = (id: string) =>
    id ? names.get(id) || 'Fuori elenco ' + id : '';
  book.definedNames.add(
    'Arbitri!$A$4:$A$' + (3 + day.referees.length),
    'ElencoArbitri',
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
          formulae: ['ElencoArbitri'],
          showErrorMessage: true,
          error: 'Seleziona un arbitro del torneo.',
        };
    });
  });
  ws.autoFilter = 'A3:I' + (3 + day.games.length);
  day.referees.forEach((r, i) => {
    const n = i + 4;
    const count = (col: string, index: number) => ({
      formula:
        'COUNTIF(Gare!$' +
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
    'BeachRef_' + day.event + '_' + day.date.replace(/ /g, '_') + '_v0.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
