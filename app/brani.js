// Brani di pubblico dominio e tradizionali, più qualche esercizio.
import { daTesto } from './musica.js';
const rip = (s, n) => Array(n).fill(s).join(' ');
const arp = (a, b) => `[${a === 'F' ? 'F~' : a}]${b}.${{ Am5: 0, C5: 3, D4: 0, F4: 3, E6: 0 }[a + b]}:.5 3.${{ Am: 2, C: 0, D: 2, F: 2, E: 1 }[a]}:.5 2.${{ Am: 1, C: 1, D: 3, F: 1, E: 0 }[a]}:.5 1.${{ Am: 0, C: 0, D: 2, F: 1, E: 0 }[a]}:.5 2.${{ Am: 1, C: 1, D: 3, F: 1, E: 0 }[a]}:.5 3.${{ Am: 2, C: 0, D: 2, F: 2, E: 1 }[a]}:.5`;
const giro = a => `[${a}]v:1 v:.5 ^:1 ^:.5 v:.5 ^:.5`;
const bg = (c, n) => rip(`${c}.0+${c - 1}.2:.5 ${c}.0+${c - 1}.2:.5 ${c}.0+${c - 1}.4:.5 ${c}.0+${c - 1}.4:.5`, 2 * n);
const rom = (bassi, mel, i2, i3) => mel.map((m, i) => `1.${m}${i === 0 ? '+' + bassi : ''}:.3333 2.${i2}:.3333 3.${i3}:.3334`).join(' ');

const odeA = '1.0:1 1.0:1 1.1:1 1.3:1 1.3:1 1.1:1 1.0:1 2.3:1 2.1:1 2.1:1 2.3:1 1.0:1 1.0:1.5 2.3:.5 2.3:2';
const odeA2 = '1.0:1 1.0:1 1.1:1 1.3:1 1.3:1 1.1:1 1.0:1 2.3:1 2.1:1 2.1:1 2.3:1 1.0:1 2.3:1.5 2.1:.5 2.1:2';
const jb = '1.0:1 1.0:1 1.0:2 1.0:1 1.0:1 1.0:2 1.0:1 1.3:1 2.1:1.5 2.3:.5 1.0:4 1.1:1 1.1:1 1.1:1.5 1.1:.5 1.1:1 1.0:1 1.0:1';
const sn = '3.0:1.5 3.2:.5 3.0:1 4.2:3';
const gsA = '2.1:1 2.3:.5 1.0:.75 1.1:.25 1.0:.5 2.3:1 2.0:.5 3.0:.75 3.2:.25 2.0:.5';
const gs1 = `${gsA} 2.1:1 3.2:.5 3.2:.75 3.1:.25 3.2:.5 2.0:1 3.1:.5 4.2:1 3.2:.5`;
const fin = '2.1:.75 2.0:.25 3.2:.5 3.1:.75 4.4:.25 3.1:.5 3.2:1.5';
const gsB = '1.3:1.5 1.3:.75 1.2:.25 1.0:.5 2.3:1 2.0:.5 3.0:.75 3.2:.25 2.0:.5';

const DATI = [
  [{ id: 'ragno', titolo: 'Il ragno', autore: 'Esercizio per le quattro dita', livello: 'Per iniziare', bpm: 60, tempo: [4, 4] },
    [6, 5, 4, 3, 2, 1].map(c => [1, 2, 3, 4].map(f => `${c}.${f}:1`).join(' ')).join(' ') + ' ' + [1, 2, 3, 4, 5, 6].map(c => [4, 3, 2, 1].map(f => `${c}.${f}:1`).join(' ')).join(' ')],
  [{ id: 'inno', titolo: 'Inno alla gioia', autore: 'L. van Beethoven', livello: 'Per iniziare', bpm: 96, tempo: [4, 4] },
    `${odeA} ${odeA2} 2.3:1 2.3:1 1.0:1 2.1:1 2.3:1 1.0:.5 1.1:.5 1.0:1 2.1:1 2.3:1 1.0:.5 1.1:.5 1.0:1 2.3:1 2.1:1 2.3:1 3.0:2 ${odeA2}`],
  [{ id: 'jingle', titolo: 'Jingle Bells, ritornello', autore: 'J. Pierpont, 1857', livello: 'Per iniziare', bpm: 120, tempo: [4, 4] },
    `${jb + ' 1.0:.5 1.0:.5'} 1.0:1 2.3:1 2.3:1 1.0:1 2.3:2 1.3:2 ${jb + ' 1.0:.5 1.0:.5'} 1.3:1 1.3:1 1.1:1 2.3:1 2.1:4`],
  [{ id: 'silent', titolo: 'Astro del ciel', autore: 'F. X. Gruber, 1818', livello: 'Per iniziare', bpm: 84, tempo: [3, 4] },
    `${sn} ${sn} 2.3:2 2.3:1 2.0:3 2.1:2 2.1:1 3.0:3 ${rip(`3.2:2 3.2:1 2.1:1.5 2.0:.5 3.2:1 ${sn}`, 2)} 2.3:2 2.3:1 1.1:1.5 2.3:.5 2.0:1 2.1:3 1.0:3 2.1:1.5 3.0:.5 4.2:1 3.0:1.5 4.3:.5 4.0:1 5.3:3`],
  [{ id: 'girodo', titolo: 'Giro di Do', autore: 'Accordi, pennata base', livello: 'Accordi', bpm: 80, tempo: [4, 4] },
    rip(['C', 'Am', 'Dm', 'G7'].map(giro).join(' '), 3) + ' [C]v:4'],
  [{ id: 'girosol', titolo: 'Giro di Sol', autore: 'Accordi, pennata base', livello: 'Accordi', bpm: 80, tempo: [4, 4] },
    rip(['G', 'Em', 'Am7', 'D7'].map(giro).join(' '), 3) + ' [G]v:4'],
  [{ id: 'rising', titolo: 'House of the Rising Sun', autore: 'Tradizionale, arpeggio', livello: 'Accordi', bpm: 104, tempo: [6, 8] },
    rip([['Am', 5], ['C', 5], ['D', 4], ['F', 4], ['Am', 5], ['C', 5], ['E', 6], ['E', 6], ['Am', 5], ['C', 5], ['D', 4], ['F', 4], ['Am', 5], ['E', 6], ['Am', 5], ['E', 6]].map(x => arp(...x)).join(' '), 2) + ' [Am]v:3'],
  [{ id: 'blues', titolo: 'Blues in La, 12 battute', autore: 'Ritmica tradizionale', livello: 'Accordi', bpm: 100, tempo: [4, 4] },
    `${bg(5, 4)} ${bg(4, 2)} ${bg(5, 2)} ${bg(6, 1)} ${bg(4, 1)} ${bg(5, 1)} ${bg(6, 1)} 5.0+4.2+3.2:4`],
  [{ id: 'greens', titolo: 'Greensleeves', autore: 'Tradizionale inglese', livello: 'Melodie', bpm: 100, tempo: [6, 8], levare: .5 },
    `3.2:.5 ${gs1} ${gsA} ${fin} 3.2:1.5 ${gsB} 2.1:1 3.2:.5 3.2:.75 3.1:.25 3.2:.5 2.0:1 3.1:.5 4.2:1.5 ${gsB} ${fin} 3.2+5.0:1.5`],
  [{ id: 'grace', titolo: 'Amazing Grace', autore: 'Tradizionale, 1779', livello: 'Melodie', bpm: 84, tempo: [3, 4], levare: 1 },
    '4.0:1 3.0:2 2.0:.5 3.0:.5 2.0:2 3.2:1 3.0:2 4.2:1 4.0:2 4.0:1 3.0:2 2.0:.5 3.0:.5 2.0:2 3.2:1 2.3:5 2.0:1 2.3:2 2.0:.5 3.0:.5 2.0:2 3.2:1 3.0:2 4.2:1 4.0:2 4.0:1 3.0:2 2.0:.5 3.0:.5 2.0:2 3.2:1 3.0:5'],
  [{ id: 'elisa', titolo: 'Per Elisa, tema', autore: 'L. van Beethoven', livello: 'Melodie', bpm: 66, tempo: [3, 8], levare: .5 },
    (() => {
      const A = '3.2+5.0:.25 4.2:.25 3.2:.25 5.3:.25 4.2:.25 3.2:.25 2.0+6.0:.25 4.2:.25 3.1:.25', su = '1.0:.25 2.4:.25', t = '1.0:.25 2.4:.25 1.0:.25 2.0:.25 2.3:.25 2.1:.25';
      return `${su} ${t} ${A} 4.2:.25 3.1:.25 2.0:.25 2.1+5.0:.25 4.2:.25 3.2:.25 4.2:.25 ${su} ${t} ${A} 4.2:.25 2.1:.25 2.0:.25 3.2+5.0:1`;
    })()],
  [{ id: 'romanza', titolo: 'Romanza, prima parte', autore: 'Anonimo spagnolo', livello: 'Più difficile', bpm: 80, tempo: [3, 4] },
    [rom('6.0', [7, 7, 7], 0, 0), rom('6.0', [7, 5, 3], 0, 0), rom('6.0', [3, 2, 0], 0, 0), rom('6.0', [0, 3, 7], 0, 0), rom('6.0', [12, 12, 12], 0, 0), rom('6.0', [12, 10, 8], 0, 0),
      rom('5.0', [8, 7, 5], 5, 5), rom('5.0', [5, 7, 8], 5, 5), rom('6.7', [7, 8, 7], 7, 8), rom('6.7', [11, 8, 7], 7, 8), rom('6.0', [7, 5, 3], 0, 0), rom('6.0', [3, 2, 0], 0, 0),
      rom('5.2', [2, 2, 2], 0, 2), rom('5.2', [2, 3, 2], 0, 2), rom('6.0', [0, 0, 0], 0, 0)].join(' ') + ' [Em]v:3'],
];
export const BRANI = DATI.map(([m, t]) => () => daTesto(m, t));
export const ELENCO = DATI.map(([m]) => m);
